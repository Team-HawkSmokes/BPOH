/**
 * Free-text query parameters must reach Postgres only as bound parameters. Every search/filter
 * input is sent with quotes, statement terminators, comments and SQL keywords; each request must
 * succeed (or fail validation) without a server error, and the tables must be untouched.
 *
 * Needs `pnpm db:start && pnpm db:reset`. Run with `pnpm --filter @remotebpo/api test:integration`.
 */
import request from 'supertest'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Express } from 'express'
import { buildIntegrationApp, pool, SEED_ACCOUNTS, signInSeeded } from './stack'

const HOSTILE = [
  'Zendesk"; DROP TABLE jobs; --',
  "O'Brien",
  "'; select pg_sleep(5); --",
  "' or '1'='1",
  'Zendesk" union select null --',
  '") desc; delete from public.jobs; --',
  '\\',
  '%_%',
  '$1',
  'Customer support 💬',
]

let app: Express
const tokens: Record<keyof typeof SEED_ACCOUNTS, string> = { admin: '', employer: '', candidate: '' }
let jobCount = 0
let companyCount = 0

async function counts() {
  const { rows } = await pool.query<{ jobs: string; companies: string }>(
    `select (select count(*) from public.jobs) as jobs, (select count(*) from public.companies) as companies`,
  )
  return { jobs: Number(rows[0]!.jobs), companies: Number(rows[0]!.companies) }
}

beforeAll(async () => {
  ;({ app } = buildIntegrationApp({ features: true, authRateLimit: 10_000 }))
  for (const role of Object.keys(SEED_ACCOUNTS) as Array<keyof typeof SEED_ACCOUNTS>) {
    tokens[role] = await signInSeeded(app, SEED_ACCOUNTS[role])
  }
  ;({ jobs: jobCount, companies: companyCount } = await counts())
})

afterAll(async () => {
  expect(await counts()).toEqual({ jobs: jobCount, companies: companyCount })
  await pool.end()
})

/** [description, path, query parameter, role or null for a guest] */
const TARGETS: Array<[string, string, string, keyof typeof SEED_ACCOUNTS | null]> = [
  ['public job search', '/jobs', 'q', null],
  ['public job search (signed-in candidate)', '/jobs', 'q', 'candidate'],
  ['public job timezone filter', '/jobs', 'timezone', null],
  ['public job tools filter', '/jobs', 'tools', null],
  ['public companies search', '/companies', 'q', null],
  ['employer jobs search', '/employer/jobs', 'q', 'employer'],
  ['employer applicants search', '/employer/applicants', 'q', 'employer'],
  ['admin verifications search', '/admin/verifications', 'q', 'admin'],
  ['admin jobs search', '/admin/jobs', 'q', 'admin'],
  ['admin reviews search', '/admin/reviews', 'q', 'admin'],
  ['admin reports search', '/admin/reports', 'q', 'admin'],
  ['admin users search', '/admin/users', 'q', 'admin'],
  ['admin audit actor filter', '/admin/audit-log', 'actor', 'admin'],
  ['admin audit action filter', '/admin/audit-log', 'action', 'admin'],
  // Status filters are free text compared with enum columns: unknown values match nothing.
  ['candidate applications status filter', '/applications', 'status', 'candidate'],
  ['employer jobs status filter', '/employer/jobs', 'status', 'employer'],
  ['employer applicants status filter', '/employer/applicants', 'status', 'employer'],
  ['admin verifications status filter', '/admin/verifications', 'status', 'admin'],
  ['admin jobs status filter', '/admin/jobs', 'status', 'admin'],
  ['admin reviews status filter', '/admin/reviews', 'status', 'admin'],
  ['admin reports status filter', '/admin/reports', 'status', 'admin'],
  ['admin users status filter', '/admin/users', 'status', 'admin'],
]

describe.each(TARGETS)('%s', (_name, path, param, role) => {
  it.each(HOSTILE)('treats %j as data', async (value) => {
    const r = request(app).get(`/api/v1${path}`).query({ [param]: value })
    if (role) r.set('Authorization', `Bearer ${tokens[role]}`)
    const res = await r
    expect(res.status, JSON.stringify(res.body)).toBe(200)
  })
})

describe('job search ranking', () => {
  it('ranks by the bound search text and still finds real matches', async () => {
    const res = await request(app).get('/api/v1/jobs').query({ q: 'Zendesk' })
    expect(res.status).toBe(200)
    expect(res.body.total).toBeGreaterThan(0)
    for (const job of res.body.jobs as Array<{ tools: string[]; title: string }>) {
      expect(JSON.stringify(job).toLowerCase()).toContain('zendesk')
    }
  })

  it('pages with bound limit and offset', async () => {
    const first = await request(app).get('/api/v1/jobs').query({ pageSize: 2, page: 1 })
    const second = await request(app).get('/api/v1/jobs').query({ pageSize: 2, page: 2 })
    expect(first.status).toBe(200)
    expect(first.body.jobs).toHaveLength(2)
    expect(second.body.jobs[0].id).not.toBe(first.body.jobs[0].id)
  })
})
