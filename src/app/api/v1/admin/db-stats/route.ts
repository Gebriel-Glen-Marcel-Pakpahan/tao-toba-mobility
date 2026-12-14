import { NextRequest } from "next/server";
import { query } from "@/lib/db";
import { requireStaff } from "@/lib/auth";
import { okJson, withApiHandler } from "@/lib/http";

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export const GET = withApiHandler(async (req: NextRequest, _ctx, requestId) => {
  await requireStaff(req, ["ADMIN_OPS", "FINANCE"], requestId);

  const quotaMb = Math.max(64, Number(process.env.DB_STORAGE_QUOTA_MB || 512));
  const quotaBytes = quotaMb * 1024 * 1024;

  const [dbRes, lz4Res, breakdownRes, tablesRes, filesRes] = await Promise.all([
    query<{
      db_size_bytes: string;
      db_size_pretty: string;
      toast_compression: string;
      cache_hit_ratio: string | null;
    }>(
      `SELECT pg_database_size(current_database())::text AS db_size_bytes,
              pg_size_pretty(pg_database_size(current_database())) AS db_size_pretty,
              current_setting('default_toast_compression') AS toast_compression,
              ROUND(
                100.0 * blks_hit / NULLIF(blks_hit + blks_read, 0),
                2
              )::text AS cache_hit_ratio
         FROM pg_stat_database
        WHERE datname = current_database()`
    ),
    query<{ lz4_columns: number }>(
      `SELECT COUNT(*)::int AS lz4_columns
         FROM pg_attribute a
         JOIN pg_class c ON c.oid = a.attrelid
         JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public' AND c.relkind = 'r' AND a.attcompression = 'l'`
    ),
    query<{
      heap_bytes: string;
      index_bytes: string;
      toast_bytes: string;
      live_rows: string;
      dead_rows: string;
      table_count: number;
    }>(
      `SELECT COALESCE(SUM(pg_relation_size(c.oid)), 0)::text AS heap_bytes,
              COALESCE(SUM(pg_indexes_size(c.oid)), 0)::text AS index_bytes,
              COALESCE(SUM(CASE WHEN c.reltoastrelid <> 0 THEN pg_total_relation_size(c.reltoastrelid) ELSE 0 END), 0)::text AS toast_bytes,
              COALESCE(SUM(s.n_live_tup), 0)::text AS live_rows,
              COALESCE(SUM(s.n_dead_tup), 0)::text AS dead_rows,
              COUNT(*)::int AS table_count
         FROM pg_class c
         JOIN pg_namespace n ON n.oid = c.relnamespace
         LEFT JOIN pg_stat_user_tables s ON s.relid = c.oid
        WHERE n.nspname = 'public' AND c.relkind = 'r'`
    ),
    query<{
      table_name: string;
      total_bytes: string;
      heap_bytes: string;
      index_bytes: string;
      toast_bytes: string;
      total_pretty: string;
      toast_pretty: string;
      live_rows: string;
      dead_rows: string;
    }>(
      `SELECT c.relname AS table_name,
              pg_total_relation_size(c.oid)::text AS total_bytes,
              pg_relation_size(c.oid)::text AS heap_bytes,
              pg_indexes_size(c.oid)::text AS index_bytes,
              COALESCE(CASE WHEN c.reltoastrelid <> 0 THEN pg_total_relation_size(c.reltoastrelid) ELSE 0 END, 0)::text AS toast_bytes,
              pg_size_pretty(pg_total_relation_size(c.oid)) AS total_pretty,
              pg_size_pretty(COALESCE(pg_total_relation_size(c.reltoastrelid), 0)) AS toast_pretty,
              COALESCE(s.n_live_tup, 0)::text AS live_rows,
              COALESCE(s.n_dead_tup, 0)::text AS dead_rows
         FROM pg_class c
         JOIN pg_namespace n ON n.oid = c.relnamespace
         LEFT JOIN pg_stat_user_tables s ON s.relid = c.oid
        WHERE n.nspname = 'public' AND c.relkind = 'r'
        ORDER BY pg_total_relation_size(c.oid) DESC
        LIMIT 12`
    ),
    query<{ file_count: number; raw_bytes: string }>(
      `SELECT COUNT(*)::int AS file_count,
              COALESCE(SUM(octet_length(data)), 0)::text AS raw_bytes
         FROM private_files`
    ).catch(() => ({ rows: [{ file_count: 0, raw_bytes: "0" }] })),
  ]);

  const db = dbRes.rows[0]!;
  const br = breakdownRes.rows[0]!;
  const pf = filesRes.rows[0] ?? { file_count: 0, raw_bytes: "0" };

  const dbBytes = Number(db.db_size_bytes);
  const heapBytes = Number(br.heap_bytes);
  const indexBytes = Number(br.index_bytes);
  const toastBytes = Number(br.toast_bytes);
  const userTotalBytes = heapBytes + indexBytes + toastBytes;
  const systemBytes = Math.max(0, dbBytes - userTotalBytes);
  const remainingBytes = Math.max(0, quotaBytes - dbBytes);
  const usedPct = Math.min(100, Number(((dbBytes / quotaBytes) * 100).toFixed(2)));
  const remainingPct = Math.max(0, Number((100 - usedPct).toFixed(2)));

  return okJson(
    {
      database_size_bytes: dbBytes,
      database_size_pretty: db.db_size_pretty,
      storage_quota_bytes: quotaBytes,
      storage_quota_pretty: `${quotaMb} MB`,
      remaining_bytes: remainingBytes,
      remaining_pretty: formatBytes(remainingBytes),
      used_percent: usedPct,
      remaining_percent: remainingPct,
      toast_compression: db.toast_compression,
      lz4_columns_count: lz4Res.rows[0]?.lz4_columns ?? 0,
      cache_hit_ratio: db.cache_hit_ratio ? Number(db.cache_hit_ratio) : 100,
      table_count: br.table_count,
      total_live_rows: Number(br.live_rows),
      total_dead_rows: Number(br.dead_rows),
      private_files_count: pf.file_count,
      private_files_bytes: Number(pf.raw_bytes),
      private_files_pretty: formatBytes(Number(pf.raw_bytes)),
      breakdown: {
        heap_bytes: heapBytes,
        heap_pretty: formatBytes(heapBytes),
        index_bytes: indexBytes,
        index_pretty: formatBytes(indexBytes),
        toast_bytes: toastBytes,
        toast_pretty: formatBytes(toastBytes),
        system_bytes: systemBytes,
        system_pretty: formatBytes(systemBytes),
      },
      tables: tablesRes.rows.map((t) => {
        const total = Number(t.total_bytes);
        return {
          table_name: t.table_name,
          total_bytes: total,
          heap_bytes: Number(t.heap_bytes),
          index_bytes: Number(t.index_bytes),
          toast_bytes: Number(t.toast_bytes),
          total_pretty: t.total_pretty,
          toast_pretty: t.toast_pretty,
          live_rows: Number(t.live_rows),
          dead_rows: Number(t.dead_rows),
          share_pct: userTotalBytes > 0 ? Number(((total / userTotalBytes) * 100).toFixed(1)) : 0,
        };
      }),
    },
    requestId
  );
});

export const POST = withApiHandler(async (req: NextRequest, _ctx, requestId) => {
  await requireStaff(req, ["ADMIN_OPS"], requestId);

  const delIdem = await query(`DELETE FROM idempotency_keys WHERE expires_at < now()`);
  const delOutbox = await query(
    `DELETE FROM notification_outbox WHERE status IN ('SENT','DONE') AND created_at < now() - interval '30 days'`
  );
  const delWebhooks = await query(
    `DELETE FROM webhook_events WHERE status IN ('PROCESSED','IGNORED_DUPLICATE') AND received_at < now() - interval '90 days'`
  );

  for (const tbl of [
    "bookings",
    "identity_documents",
    "availability_blocks",
    "payments",
    "notification_outbox",
    "idempotency_keys",
    "audit_logs",
    "private_files",
  ]) {
    await query(`VACUUM ANALYZE ${tbl}`);
  }

  return okJson(
    {
      pruned_idempotency_keys: delIdem.rowCount ?? 0,
      pruned_notifications: delOutbox.rowCount ?? 0,
      pruned_webhooks: delWebhooks.rowCount ?? 0,
      vacuumed_tables: 8,
    },
    requestId
  );
});
