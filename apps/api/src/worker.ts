import { createDbPool } from './db'
import { loadConfig } from './config'
import { createLogger } from './logger'
import { createMailer } from './email/mailer'
import { createStorage } from './storage'
import { notifyUser } from './features/notifications'
import type { FeatureDeps } from './features/context'

/**
 * Background worker (BUILD_SPEC §7, §15 phase 9/11). Runs the recurring jobs every `TICK_MS`:
 *
 *   - archive published jobs past their deadline (and stale drafts)
 *   - send saved-search job alerts (instant/daily/weekly, respecting preferences)
 *   - anonymise accounts whose 30-day deletion grace period has passed
 *
 * All work is idempotent and guarded by a Postgres advisory lock, so running more than one worker
 * (or a rolling deploy with two containers) never double-sends or double-archives.
 */

const TICK_MS = Number(process.env.WORKER_TICK_MS ?? 60_000)
const LOCK_KEY = 0x5242_5057 // "RBPW"

type Job = { name: string; run: (deps: FeatureDeps) => Promise<void> }

async function withLock<T>(deps: FeatureDeps, name: string, work: () => Promise<T>): Promise<T | null> {
  const client = await deps.pool.connect()
  try {
    const { rows } = await client.query<{ locked: boolean }>('select pg_try_advisory_lock($1) as locked', [LOCK_KEY])
    if (!rows[0]?.locked) return null
    try {
      return await work()
    } finally {
      await client.query('select pg_advisory_unlock($1)', [LOCK_KEY]).catch(() => {})
    }
  } finally {
    client.release()
  }
}

const archiveExpiredJobs: Job = {
  name: 'archive-expired-jobs',
  async run(deps) {
    const { rowCount } = await deps.pool.query(
      `update public.jobs set status = 'archived', closed_at = now()
       where status = 'published' and expires_at is not null and expires_at < now()`,
    )
    if (rowCount) deps.logger.info({ count: rowCount }, 'archived expired jobs')
    const stale = await deps.pool.query(
      `update public.jobs set status = 'archived', closed_at = now()
       where status = 'draft' and updated_at < now() - interval '30 days'`,
    )
    if (stale.rowCount) deps.logger.info({ count: stale.rowCount }, 'archived stale drafts')
  },
}

const sendJobAlerts: Job = {
  name: 'send-job-alerts',
  async run(deps) {
    const { rows: searches } = await deps.pool.query<{
      id: string
      user_id: string
      name: string
      filters: Record<string, unknown>
      alert_frequency: string
      last_sent_at: Date | null
    }>(
      `select id, user_id, name, filters, alert_frequency::text, last_sent_at
       from public.saved_searches
       where alert_frequency <> 'off' and (
         last_sent_at is null
         or (alert_frequency = 'instant' and last_sent_at < now() - interval '15 minutes')
         or (alert_frequency = 'daily' and last_sent_at < now() - interval '20 hours')
         or (alert_frequency = 'weekly' and last_sent_at < now() - interval '6 days')
       ) limit 100`,
    )
    for (const search of searches) {
      const filters = search.filters ?? {}
      const params: unknown[] = [search.user_id]
      const where = [
        `j.status = 'published'`,
        `(j.expires_at is null or j.expires_at > now())`,
        `c.verification_status = 'verified'`,
        `not exists (select 1 from public.applications a where a.job_id = j.id and a.candidate_id = $1)`,
      ]
      const since = search.last_sent_at ?? new Date(Date.now() - 24 * 3_600_000)
      params.push(since.toISOString())
      where.push(`j.published_at > $${params.length}::timestamptz`)
      if (typeof filters.q === 'string' && filters.q.trim()) {
        params.push(filters.q)
        where.push(`j.search @@ websearch_to_tsquery('english', $${params.length})`)
      }
      if (typeof filters.process === 'string' && filters.process) {
        params.push(filters.process)
        // Saved filters are stored as entered; an unknown value matches nothing instead of failing the enum cast.
        where.push(`j.process_type::text = $${params.length}`)
      }
      const { rows: jobs } = await deps.pool.query<{ id: string; title: string; company_name: string; slug: string }>(
        `select j.id, j.title, c.name as company_name, j.slug
         from public.jobs j join public.companies c on c.id = j.company_id
         where ${where.join(' and ')} order by j.published_at desc limit 5`,
        params,
      )
      if (jobs.length > 0) {
        const summary = jobs.map((job) => `${job.title} at ${job.company_name}`).join('\n')
        await notifyUser(deps, {
          userId: search.user_id,
          type: 'job_alert',
          payload: { searchId: search.id, searchName: search.name, jobs: jobs.map((job) => job.slug) },
          email: {
            heading: `${jobs.length} new match${jobs.length === 1 ? '' : 'es'} for “${search.name}”`,
            body: summary,
            url: `${deps.config.webUrl}/jobs?savedSearch=${search.id}`,
            actionLabel: 'See matching jobs',
            footnote: 'You are receiving this because you saved a search. Unsubscribe from the search page.',
          },
        })
        deps.logger.info({ searchId: search.id, count: jobs.length }, 'job alert sent')
      }
      await deps.pool.query(`update public.saved_searches set last_sent_at = now() where id = $1`, [search.id])
    }
  },
}

const processDeletions: Job = {
  name: 'process-deletions',
  async run(deps) {
    const { rows } = await deps.pool.query<{ id: string; user_id: string; file_path: string | null }>(
      `select id, user_id, file_path from public.data_requests
       where type = 'delete' and status = 'pending' and completed_at is not null and completed_at <= now()
       limit 25`,
    )
    for (const request of rows) {
      const client = await deps.pool.connect()
      try {
        await client.query('begin')
        await client.query(
          `update public.candidate_profiles set
             headline = null, phone = null, location_city = null, resume_path = null,
             education = '[]'::jsonb, process_experience = '[]'::jsonb, skills = '{}', tools = '{}',
             languages = '[]'::jsonb, availability = '{}'::jsonb, workspace = '{}'::jsonb
           where user_id = $1`,
          [request.user_id],
        )
        await client.query(`update public.profiles set full_name = 'Deleted user' where id = $1`, [request.user_id])
        await client.query(`update public.reviews set comment = null where candidate_id = $1`, [request.user_id])
        await client.query(`update public.messages set body = '[deleted]' where sender_id = $1`, [request.user_id])
        await client.query(
          `update public.data_requests set status = 'completed', completed_at = now() where id = $1`,
          [request.id],
        )
        await client.query('commit')
      } catch (err) {
        await client.query('rollback').catch(() => {})
        deps.logger.error({ err, requestId: request.id }, 'deletion failed')
        continue
      } finally {
        client.release()
      }
      if (request.file_path) {
        await deps.storage.remove('resumes', [request.file_path]).catch(() => {})
      }
      await deps.pool
        .query(`delete from auth.sessions where user_id = $1`, [request.user_id])
        .catch(() => {})
      deps.logger.info({ requestId: request.id }, 'account anonymised after grace period')
    }
  },
}

const JOBS: Job[] = [archiveExpiredJobs, sendJobAlerts, processDeletions]

export async function runWorkerOnce(deps: FeatureDeps) {
  for (const job of JOBS) {
    try {
      await withLock(deps, job.name, () => job.run(deps))
    } catch (err) {
      deps.logger.error({ err, job: job.name }, 'background job failed')
    }
  }
}

async function main() {
  const config = loadConfig()
  const logger = createLogger(config)
  const pool = createDbPool(config)
  pool.on('error', (err) => logger.error({ err }, 'idle database client error'))
  const deps: FeatureDeps = {
    pool,
    config,
    logger,
    mailer: createMailer(config.email, logger),
    storage: createStorage(config),
  }
  logger.info({ tickMs: TICK_MS }, 'worker started')
  let running = false
  const tick = async () => {
    if (running) return
    running = true
    try {
      await runWorkerOnce(deps)
    } finally {
      running = false
    }
  }
  await tick()
  const timer = setInterval(tick, TICK_MS)
  const shutdown = async (signal: string) => {
    logger.info({ signal }, 'worker shutting down')
    clearInterval(timer)
    await pool.end().catch(() => {})
    process.exit(0)
  }
  process.on('SIGTERM', () => void shutdown('SIGTERM'))
  process.on('SIGINT', () => void shutdown('SIGINT'))
}

if (process.argv[1]?.endsWith('worker.ts') || process.argv[1]?.endsWith('worker.js')) {
  void main()
}
