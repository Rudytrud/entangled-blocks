import { Pool, type PoolClient, type QueryResultRow } from "pg";
import { attachDatabasePool } from "@vercel/functions";
import { config } from "./config";

// One pool per process. On Vercel this is per function instance; the Supabase
// transaction pooler (port 6543) handles fan-out, so keep the pool small.
declare global {
  var __ebPool: Pool | undefined;
}

export function pool(): Pool {
  if (!globalThis.__ebPool) {
    const url = config.databaseUrl;
    globalThis.__ebPool = new Pool({
      connectionString: url,
      max: process.env.EB_WORKER ? 4 : 1,
      idleTimeoutMillis: 2_000,
      allowExitOnIdle: true,
      connectionTimeoutMillis: 8_000,
      ssl: /localhost|127\.0\.0\.1/.test(url) ? undefined : { rejectUnauthorized: false },
    });
    // On Vercel, close idle connections before the instance is suspended so the pooler
    // doesn't keep counting connections from frozen instances (EMAXCONN).
    if (process.env.VERCEL) attachDatabasePool(globalThis.__ebPool);
  }
  return globalThis.__ebPool;
}

export async function q<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params: unknown[] = [],
): Promise<T[]> {
  const res = await pool().query<T>(text, params);
  return res.rows;
}

export async function q1<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params: unknown[] = [],
): Promise<T | null> {
  const rows = await q<T>(text, params);
  return rows[0] ?? null;
}

export async function tx<T>(fn: (c: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool().connect();
  try {
    await client.query("begin");
    // Never wait forever on the advisory lock or a slow statement.
    await client.query("set local lock_timeout = '5s'; set local statement_timeout = '20s'");
    const out = await fn(client);
    await client.query("commit");
    return out;
  } catch (e) {
    await client.query("rollback").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}
