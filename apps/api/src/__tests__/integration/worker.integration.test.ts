/**
 * The background worker's queries (job expiry, saved-search alerts, deletion anonymisation) run
 * against the seeded local database. runWorkerOnce() logs a failing job instead of throwing, so the
 * test fails on any error the worker logs.
 *
 * Needs `pnpm db:start && pnpm db:reset`. Run with `pnpm --filter @remotebpo/api test:integration`.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { loadConfig } from '../../config'
import { createMailer } from '../../email/mailer'
import type { FeatureDeps } from '../../features/context'
import { createLogger } from '../../logger'
import { createStorage } from '../../storage'
import { runWorkerOnce } from '../../worker'
import { createConfirmedUser, deleteTestUsers, pool, stack } from './stack'

let deps: FeatureDeps
const errors: unknown[][] = []
const fixtures: Record<string, string> = {}

beforeAll(async () => {
  const config = loadConfig({
    NODE_ENV: 'test',
    LOG_LEVEL: 'silent',
    DATABASE_URL: stack.dbUrl,
    SUPABASE_URL: stack.apiUrl,
    SUPABASE_ANON_KEY: stack.anonKey,
    SUPABASE_SERVICE_ROLE_KEY: stack.serviceKey,
    COOKIE_SECRET: 'worker-integration-cookie-secret-0123456789',
    WEB_URL: 'http://localhost:3000',
    EMAIL_PROVIDER: 'smtp',
    SMTP_HOST: '127.0.0.1',
    SMTP_PORT: '54325',
  })
  const logger = createLogger(config)
  vi.spyOn(logger, 'error').mockImplementation(((...args: unknown[]) => void errors.push(args)) as never)
  deps = { pool, config, logger, mailer: createMailer(config.email, logger), storage: createStorage(config) }

  // An expired published job.
  const expired = await pool.query<{ id: string }>(
    `update public.jobs set expires_at = now() - interval '1 minute'
     where id = (select id from public.jobs where status = 'published' order by slug limit 1) returning id`,
  )
  fixtures.expiredJob = expired.rows[0]!.id

  // A candidate with an alert that matches a job published an hour ago.
  const alertUser = await createConfirmedUser('candidate')
  fixtures.alertUser = alertUser.id
  const recent = await pool.query<{ id: string; process_type: string }>(
    `update public.jobs set published_at = now() - interval '1 hour'
     where id = (select id from public.jobs where status = 'published' and id <> $1 order by slug limit 1)
     returning id, process_type::text`,
    [fixtures.expiredJob],
  )
  const search = await pool.query<{ id: string }>(
    `insert into public.saved_searches (user_id, name, filters, alert_frequency)
     values ($1, 'Worker alert', $2::jsonb, 'instant') returning id`,
    [alertUser.id, JSON.stringify({ process: recent.rows[0]!.process_type })],
  )
  fixtures.search = search.rows[0]!.id
  // A saved search whose stored filter is not a valid process type must not break the loop.
  await pool.query(
    `insert into public.saved_searches (user_id, name, filters, alert_frequency)
     values ($1, 'Odd filter', '{"process": "not-a-process", "q": "O''Brien\\"; --"}'::jsonb, 'instant')`,
    [alertUser.id],
  )

  // A deletion whose grace period has ended.
  const leaving = await createConfirmedUser('candidate')
  fixtures.leaving = leaving.id
  await pool.query(`update public.profiles set status = 'pending_deletion' where id = $1`, [leaving.id])
  const request = await pool.query<{ id: string }>(
    `insert into public.data_requests (user_id, type, status, completed_at)
     values ($1, 'delete', 'pending', now() - interval '1 minute') returning id`,
    [leaving.id],
  )
  fixtures.deletion = request.rows[0]!.id

  await runWorkerOnce(deps)
})

afterAll(async () => {
  await deleteTestUsers(['candidate'])
  await pool.end()
})

describe('runWorkerOnce', () => {
  it('logs no errors', () => {
    expect(errors).toEqual([])
  })

  it('archives expired published jobs', async () => {
    const { rows } = await pool.query(`select status from public.jobs where id = $1`, [fixtures.expiredJob])
    expect(rows[0]).toEqual({ status: 'archived' })
  })

  it('sends a job alert for a matching saved search and records it', async () => {
    const sent = await pool.query(`select last_sent_at from public.saved_searches where id = $1`, [fixtures.search])
    expect(sent.rows[0].last_sent_at).not.toBeNull()
    const notes = await pool.query(`select payload from public.notifications where user_id = $1 and type = 'job_alert'`, [
      fixtures.alertUser,
    ])
    expect(notes.rows.length).toBeGreaterThan(0)
  })

  it('anonymises an account whose deletion grace period ended', async () => {
    const request = await pool.query(`select status from public.data_requests where id = $1`, [fixtures.deletion])
    expect(request.rows[0]).toEqual({ status: 'completed' })
    const profile = await pool.query(`select full_name from public.profiles where id = $1`, [fixtures.leaving])
    expect(profile.rows[0]).toEqual({ full_name: 'Deleted user' })
  })
})
