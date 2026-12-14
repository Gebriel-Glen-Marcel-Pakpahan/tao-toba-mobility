import { Client as PgClient } from "pg";
import { Client as NeonClient, neonConfig } from "@neondatabase/serverless";
import { env } from "../src/lib/env";

interface SqlClient {
  query<T extends Record<string, unknown> = Record<string, unknown>>(
    sql: string,
    params?: unknown[]
  ): Promise<{ rows: T[]; rowCount?: number | null }>;
  end(): Promise<void>;
}

async function connectClient(): Promise<SqlClient> {
  const connStr = process.env.DATABASE_URL_UNPOOLED || env.databaseUrl();
  if (connStr.includes("neon.tech")) {
    if (typeof globalThis.WebSocket !== "undefined") {
      neonConfig.webSocketConstructor = globalThis.WebSocket;
    }
    const client = new NeonClient({ connectionString: connStr });
    await client.connect();
    return {
      query: (sql, params) => client.query(sql, params),
      end: () => client.end(),
    };
  }
  const client = new PgClient({ connectionString: connStr });
  await client.connect();
  return {
    query: (sql, params) => client.query(sql, params),
    end: () => client.end(),
  };
}

async function runCompact(): Promise<void> {
  const client = await connectClient();
  try {
    const before = await client.query<{
      db_bytes: string;
      db_pretty: string;
      dead_total: string;
    }>(
      `SELECT pg_database_size(current_database())::text AS db_bytes,
              pg_size_pretty(pg_database_size(current_database())) AS db_pretty,
              COALESCE((SELECT SUM(n_dead_tup) FROM pg_stat_user_tables), 0)::text AS dead_total`
    );

    // 1. Prune expired ephemeral data first
    const d1 = await client.query(`DELETE FROM idempotency_keys WHERE expires_at < now()`);
    const d2 = await client.query(
      `DELETE FROM notification_outbox WHERE status IN ('SENT','DONE') AND created_at < now() - interval '30 days'`
    );
    const d3 = await client.query(
      `DELETE FROM webhook_events WHERE status IN ('PROCESSED','IGNORED_DUPLICATE') AND received_at < now() - interval '90 days'`
    );

    // 2. Physically rewrite & LZ4-compress every existing row across all public tables + reclaim dead tuples
    const tablesRes = await client.query<{ relname: string }>(
      `SELECT c.relname
         FROM pg_class c
         JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public' AND c.relkind = 'r'
        ORDER BY c.relname`
    );

    for (const row of tablesRes.rows) {
      const safeName = row.relname.replace(/"/g, '""');
      await client.query(`VACUUM (FULL, ANALYZE) "${safeName}"`);
    }

    const after = await client.query<{
      db_bytes: string;
      db_pretty: string;
      dead_total: string;
      lz4_cols: number;
      uncompressed_cols: number;
    }>(
      `SELECT pg_database_size(current_database())::text AS db_bytes,
              pg_size_pretty(pg_database_size(current_database())) AS db_pretty,
              COALESCE((SELECT SUM(n_dead_tup) FROM pg_stat_user_tables), 0)::text AS dead_total,
              (SELECT COUNT(*)::int FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid JOIN pg_namespace n ON n.oid=c.relnamespace
                WHERE n.nspname='public' AND c.relkind='r' AND a.attnum>0 AND NOT a.attisdropped AND a.attcompression='l') AS lz4_cols,
              (SELECT COUNT(*)::int FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid JOIN pg_namespace n ON n.oid=c.relnamespace
                WHERE n.nspname='public' AND c.relkind='r' AND a.attnum>0 AND NOT a.attisdropped AND a.attlen=-1 AND a.attstorage IN ('x','e','m') AND a.attcompression<>'l') AS uncompressed_cols`
    );

    const b = before.rows[0]!;
    const a = after.rows[0]!;
    process.stdout.write(
      JSON.stringify(
        {
          tables_compacted: tablesRes.rows.length,
          pruned: {
            idempotency_keys: d1.rowCount ?? 0,
            notification_outbox: d2.rowCount ?? 0,
            webhook_events: d3.rowCount ?? 0,
          },
          before: { size: b.db_pretty, bytes: Number(b.db_bytes), dead_tuples: Number(b.dead_total) },
          after: {
            size: a.db_pretty,
            bytes: Number(a.db_bytes),
            dead_tuples: Number(a.dead_total),
            lz4_columns: a.lz4_cols,
            uncompressed_varlena_columns: a.uncompressed_cols,
          },
        },
        null,
        2
      ) + "\n"
    );
  } finally {
    await client.end();
  }
}

runCompact().catch((err) => {
  process.stderr.write(`Compact failed: ${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
});
