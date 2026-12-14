import { Pool as PgPool, type PoolClient, type QueryResult, type QueryResultRow } from "pg";
import { Pool as NeonPool, neonConfig } from "@neondatabase/serverless";
import { env } from "./env";

type AnyPool = PgPool | NeonPool;

declare global {
  var __ttmPool: AnyPool | undefined;
}

export function getPool(): AnyPool {
  if (!globalThis.__ttmPool) {
    const connectionString = env.databaseUrl();
    const isNeon = connectionString.includes("neon.tech");

    if (isNeon) {
      if (typeof globalThis.WebSocket !== "undefined") {
        neonConfig.webSocketConstructor = globalThis.WebSocket;
      }
      const pool = new NeonPool({
        connectionString,
        max: 20,
        idleTimeoutMillis: 30_000,
        connectionTimeoutMillis: 30_000,
      });
      pool.on("error", () => {
        // Drop dead idle Neon WebSocket clients cleanly
      });
      globalThis.__ttmPool = pool;
    } else {
      const pool = new PgPool({
        connectionString,
        max: 20,
        idleTimeoutMillis: 20_000,
        connectionTimeoutMillis: 15_000,
        statement_timeout: 10_000,
        keepAlive: true,
      });
      pool.on("error", () => {
        // Drop dead idle sockets cleanly
      });
      globalThis.__ttmPool = pool;
    }
  }
  return globalThis.__ttmPool;
}

export async function query<T extends QueryResultRow = QueryResultRow>(
  sql: string,
  params?: readonly unknown[]
): Promise<QueryResult<T>> {
  return (getPool() as PgPool).query<T>(sql, params ? [...params] : undefined);
}

export async function withTransaction<T>(
  fn: (client: PoolClient) => Promise<T>
): Promise<T> {
  const client = (await getPool().connect()) as PoolClient;
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function closePool(): Promise<void> {
  if (globalThis.__ttmPool) {
    await globalThis.__ttmPool.end();
    globalThis.__ttmPool = undefined;
  }
}
