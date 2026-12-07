import pg from "pg";
import type { FastifyBaseLogger } from "fastify";

const { Pool } = pg;
export type DbPool = pg.Pool;
export type DbClient = pg.PoolClient;

// Return DATE columns as 'YYYY-MM-DD' strings instead of JS Dates shifted to local TZ.
pg.types.setTypeParser(1082, (v) => v);
// NUMERIC → number (values we store are small, bounded measurements).
pg.types.setTypeParser(1700, (v) => (v === null ? null : Number(v)));

export interface PoolOptions {
  connectionString: string;
  max?: number;
  ssl?: boolean;
  applicationName: string;
}

export function createPool(opts: PoolOptions): DbPool {
  const url = new URL(opts.connectionString);
  const wantsSsl = opts.ssl ?? (url.searchParams.get("sslmode") === "require" || url.hostname.endsWith(".neon.tech"));
  return new Pool({
    connectionString: opts.connectionString,
    max: opts.max ?? 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    statement_timeout: 15_000,
    application_name: opts.applicationName,
    ssl: wantsSsl ? { rejectUnauthorized: true } : undefined,
  });
}

/** Run `fn` inside a transaction; rolls back on any thrown error. */
export async function withTransaction<T>(pool: DbPool, fn: (client: DbClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}

export interface Migration {
  id: string;
  sql: string;
}

/**
 * Minimal, safe migration runner. Each service owns exactly one Postgres schema
 * (database-per-service pattern on a shared cluster). Migrations are embedded in
 * code so the bundled service is self-contained. A per-schema advisory lock makes
 * concurrent boots (multiple replicas) safe.
 */
export async function runMigrations(
  pool: DbPool,
  schema: string,
  migrations: Migration[],
  log?: Pick<FastifyBaseLogger, "info">,
): Promise<void> {
  if (!/^[a-z_]+$/.test(schema)) throw new Error(`invalid schema name ${schema}`);
  const client = await pool.connect();
  try {
    await client.query("SELECT pg_advisory_lock(hashtext($1))", [`migrations:${schema}`]);
    await client.query(`CREATE SCHEMA IF NOT EXISTS ${schema}`);
    await client.query(
      `CREATE TABLE IF NOT EXISTS ${schema}.schema_migrations (id text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`,
    );
    const { rows } = await client.query<{ id: string }>(`SELECT id FROM ${schema}.schema_migrations`);
    const applied = new Set(rows.map((r) => r.id));
    for (const m of migrations) {
      if (applied.has(m.id)) continue;
      await client.query("BEGIN");
      try {
        await client.query(m.sql);
        await client.query(`INSERT INTO ${schema}.schema_migrations (id) VALUES ($1)`, [m.id]);
        await client.query("COMMIT");
        log?.info({ schema, migration: m.id }, "migration applied");
      } catch (err) {
        await client.query("ROLLBACK");
        throw new Error(`Migration ${schema}/${m.id} failed: ${(err as Error).message}`);
      }
    }
  } finally {
    await client.query("SELECT pg_advisory_unlock(hashtext($1))", [`migrations:${schema}`]).catch(() => undefined);
    client.release();
  }
}
