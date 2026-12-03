import type pg from 'pg'
import type { Config } from '../config'
import type { Mailer } from '../email/mailer'
import type { Logger } from '../logger'
import type { StorageClient } from '../storage'

/** Dependencies for every product route (all server-side; the service-role connection bypasses RLS). */
export type FeatureDeps = {
  pool: pg.Pool
  config: Config
  storage: StorageClient
  mailer: Mailer
  logger: Logger
}
