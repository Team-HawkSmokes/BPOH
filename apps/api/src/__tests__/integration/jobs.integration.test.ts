/** Read-only Jobs API regressions against the configured local PostgreSQL database. */
import dotenv from 'dotenv'
import pg from 'pg'
import request from 'supertest'
import { afterAll, describe, expect, it, vi } from 'vitest'
import type { FeatureDeps } from '../../features/context'
import { publicRouter } from '../../routes/public'
import { buildApp } from '../helpers'

dotenv.config({ path: '.env', quiet: true })
const connectionString = process.env.DATABASE_URL
if (!connectionString || !['localhost', '127.0.0.1'].includes(new URL(connectionString).hostname)) {
  throw new Error('Jobs integration tests require a configured local DATABASE_URL')
}
const pool = new pg.Pool({ connectionString, max: 4 })
const querySpy = vi.spyOn(pool, 'query')
const app = buildApp({
  extend({ v1, registry, auth }) {
    // These public read-only routes only use the pool for anonymous requests.
    v1.use(publicRouter(registry, auth, { pool } as FeatureDeps))
  },
})
afterAll(async () => { await pool.end() })

const visible = `j.status = 'published' and (j.expires_at is null or j.expires_at > now())
  and c.verification_status = 'verified'`

describe('Jobs filters with real PostgreSQL parameter inference', () => {
  it.each([undefined, 7])('returns correct night jobs (updatedWithin=%s)', async (days) => {
    const res = await request(app).get('/api/v1/jobs').query({ shift: 'night', ...(days ? { updatedWithin: days } : {}), pageSize: 50 })
    expect(res.status).toBe(200)
    const expected = await pool.query(`select j.id from public.jobs j join public.companies c on c.id = j.company_id
      where ${visible} and j.shift_start is not null
      and (j.shift_start >= time '22:00' or j.shift_start < time '08:00')
      ${days ? "and j.updated_at > now() - interval '7 days'" : ''}
      order by j.published_at desc nulls last, j.created_at desc, j.id asc`)
    expect(res.body.total).toBe(expected.rows.length)
    expect(Object.values(res.body.facets.process).reduce((sum: number, n) => sum + Number(n), 0)).toBe(expected.rows.length)
    expect(res.body.jobs.map((job: { id: string }) => job.id)).toEqual(expected.rows.slice(0, 50).map((row) => row.id))
  })

  it.each([
    ['day', ['06:00:00', '07:59:00', '08:00:00', '14:00:00', '15:59:00']],
    ['evening', ['14:00:00', '15:59:00', '16:00:00', '21:59:00', '22:00:00', '23:59:00']],
    ['night', ['00:00:00', '05:59:00', '06:00:00', '07:59:00', '22:00:00', '23:59:00']],
  ])('preserves %s boundaries, midnight and null behavior', async (shift, expected) => {
    querySpy.mockClear()
    expect((await request(app).get('/api/v1/jobs').query({ shift })).status).toBe(200)
    const call = querySpy.mock.calls.find(([sql]) => typeof sql === 'string' && sql.startsWith('select count(*) from public.jobs'))!
    const sql = String(call[0])
    const predicate = sql.slice(sql.indexOf('j.shift_start is not null'))
    const times = [null, '00:00', '05:59', '06:00', '07:59', '08:00', '14:00', '15:59', '16:00', '21:59', '22:00', '23:59']
    const result = await pool.query(`select j.shift_start::text as start from unnest($3::time[]) j(shift_start)
      where ${predicate} order by j.shift_start`, [...(call[1] as unknown[]), times])
    expect(result.rows.map((row) => row.start)).toEqual(expected)
  })

  it.each([
    {}, { updatedWithin: 7 }, { salaryMin: 0, salaryMax: 1000000 },
    { process: 'voice', mode: 'blended', experience: 'entry', language: 'en', tools: 'Zendesk', timezone: 'UTC', shift: 'night', updatedWithin: 7, salaryMin: 0 },
    { q: 'support' }, { q: "support's" },
    { q: 'support', shift: 'night', updatedWithin: 7, salaryMin: 0, salaryMax: 1000000 },
    { sort: 'salary', salaryMin: 0 }, { sort: 'timezone' }, { sort: 'newest' },
  ])('executes other filters and combinations: %j', async (filters) => {
    expect((await request(app).get('/api/v1/jobs').query(filters)).status).toBe(200)
  })

  it.each([{ shift: 'invalid' }, { updatedWithin: 0 }, { salaryMin: -1 }])('validates filters before querying: %j', async (filters) => {
    querySpy.mockClear()
    expect((await request(app).get('/api/v1/jobs').query(filters)).status).toBe(400)
    expect(querySpy).not.toHaveBeenCalled()
  })
})


describe('stable pagination across tied job sort values', () => {
  it.each([
    ['relevance', undefined, 'j.published_at desc nulls last, j.created_at desc'],
    ['newest', undefined, 'j.published_at desc nulls last, j.created_at desc'],
    ['salary', undefined, 'greatest(coalesce(j.salary_max, 0), coalesce(j.salary_min, 0)) desc nulls last, j.published_at desc'],
    ['timezone', undefined, 'j.timezone asc nulls last, j.published_at desc'],
    ['relevance', 'support', "ts_rank(j.search, websearch_to_tsquery('english', $1)) desc, j.published_at desc"],
  ])('returns every matching job exactly once with sort=%s and q=%s', async (sort, q, order) => {
    const expected = await pool.query<{ id: string }>(
      `select j.id from public.jobs j join public.companies c on c.id = j.company_id
       where ${visible} ${q ? "and j.search @@ websearch_to_tsquery('english', $1)" : ''}
       order by ${order}, j.id asc`,
      q ? [q] : [],
    )
    const ids: string[] = []
    for (let page = 1; page <= Math.max(1, Math.ceil(expected.rows.length / 5)); page++) {
      const res = await request(app).get('/api/v1/jobs').query({ sort, ...(q ? { q } : {}), page, pageSize: 5 })
      expect(res.status).toBe(200)
      expect(res.body.total).toBe(expected.rows.length)
      ids.push(...res.body.jobs.map((job: { id: string }) => job.id))
    }
    expect(ids).toEqual(expected.rows.map((row) => row.id))
    expect(new Set(ids).size).toBe(ids.length)
  })
})
