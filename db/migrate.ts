import fs from "node:fs";
import path from "node:path";
import { Client as PgClient } from "pg";
import { Client as NeonClient, neonConfig } from "@neondatabase/serverless";
import { env } from "../src/lib/env";

interface SqlClient {
  query<T extends Record<string, unknown> = Record<string, unknown>>(
    sql: string,
    params?: unknown[]
  ): Promise<{ rows: T[] }>;
  end(): Promise<void>;
}

async function createMigrationClient(connStr: string): Promise<SqlClient> {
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

async function ensureDatabaseExists(): Promise<void> {
  const connStr = process.env.DATABASE_URL_UNPOOLED || env.databaseUrl();
  const url = new URL(connStr);
  const dbName = url.pathname.replace(/^\//, "");
  if (url.hostname.includes("neon.tech") || dbName === "neondb") {
    return;
  }
  if (!/^[a-zA-Z0-9_]+$/.test(dbName)) {
    throw new Error(`Invalid database name: ${dbName}`);
  }
  url.pathname = "/postgres";
  const admin = new PgClient({ connectionString: url.toString() });
  await admin.connect();
  try {
    const exists = await admin.query(`SELECT 1 FROM pg_database WHERE datname = $1`, [dbName]);
    if (exists.rowCount === 0) {
      await admin.query(`CREATE DATABASE "${dbName}"`);
      process.stdout.write(`created database ${dbName}\n`);
    }
  } finally {
    await admin.end();
  }
}

async function runMigrations(): Promise<void> {
  await ensureDatabaseExists();
  const connStr = process.env.DATABASE_URL_UNPOOLED || env.databaseUrl();
  const client = await createMigrationClient(connStr);
  const migrationsDir = path.resolve(process.cwd(), "db/migrations");
  const files = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith(".sql"))
    .sort();

  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version    text PRIMARY KEY,
        applied_at timestamptz NOT NULL DEFAULT now()
      )
    `);

    const applied = await client.query<{ version: string }>(
      `SELECT version FROM schema_migrations`
    );
    const done = new Set(applied.rows.map((r) => r.version));

    for (const file of files) {
      if (done.has(file)) {
        process.stdout.write(`skip ${file} (already applied)\n`);
        continue;
      }
      const sql = fs.readFileSync(path.join(migrationsDir, file), "utf8");
      await client.query("BEGIN");
      try {
        await client.query(sql);
        await client.query(`INSERT INTO schema_migrations (version) VALUES ($1)`, [file]);
        await client.query("COMMIT");
        process.stdout.write(`applied ${file}\n`);
      } catch (err) {
        await client.query("ROLLBACK");
        throw err;
      }
    }
  } finally {
    await client.end();
  }
}

runMigrations().catch((err) => {
  process.stderr.write(`Migration failed: ${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
});
