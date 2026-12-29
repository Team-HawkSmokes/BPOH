import pg from 'pg'
import type { Config } from './config'

/** Postgres pool for server-side queries. DATABASE_URL is server-only and never sent to clients. */
export function createDbPool(config: Config) {
  return new pg.Pool({
    connectionString: config.databaseUrl,
    max: 10,
    connectionTimeoutMillis: config.databaseConnectTimeoutMs,
    idleTimeoutMillis: 30_000,
  })
}

/** Readiness probe: resolves when the database answers a trivial query within the timeout. */
export function databaseReadyCheck(pool: pg.Pool, timeoutMs = 2_000) {
  return async () => {
    await pool.query({ text: 'select 1', query_timeout: timeoutMs } as pg.QueryConfig)
  }
}
