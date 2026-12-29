import { Router } from 'express'
import { z } from 'zod'
import {
  jobListQuerySchema,
  jobListResponseSchema,
  jobSummarySchema,
  publicStatsSchema,
  reviewsResponseSchema,
  type JobListQuery,
} from '@remotebpo/shared'
import type { AuthMiddleware } from '../auth/middleware'
import { AppError } from '../errors'
import { validated } from '../middleware/validate'
import type { OpenApiRegistry } from '../openapi'
import type { FeatureDeps } from '../features/context'
import {
  COMPANY_COLUMNS,
  JOB_COLUMNS,
  loadCandidateMatch,
  matchFor,
  rowToJob,
  toCompany,
  type CompanyRow,
  type JobRow,
} from '../features/data'

const slugParam = z.object({ slug: z.string().trim().min(1).max(160) })

const PLACEMENTS: Record<string, { start: number; end: number }> = {
  day: { start: 6, end: 16 },
  evening: { start: 14, end: 24 },
  night: { start: 22, end: 8 },
}

export function publicRouter(registry: OpenApiRegistry, auth: AuthMiddleware, deps: FeatureDeps) {
  const router = Router()
  const route = registry.for(router, '/api/v1')

  const publicJobWhere = [
    `j.status = 'published'`,
    `(j.expires_at is null or j.expires_at > now())`,
    `c.verification_status = 'verified'`,
  ]

  /**
   * Builds the WHERE clauses for a job search. Every request value goes into `params` and is
   * referenced by a `$n` placeholder; nothing from the request is ever spliced into the SQL text.
   * Returns the placeholder of the search text so ORDER BY can rank by the same parameter.
   */
  function filterClauses(query: Partial<JobListQuery>, params: unknown[]) {
    const where: string[] = []
    const add = (value: unknown) => {
      params.push(value)
      return `$${params.length}`
    }
    let searchParam: string | undefined
    if (query.q) {
      searchParam = add(query.q)
      where.push(`j.search @@ websearch_to_tsquery('english', ${searchParam})`)
    }
    if (query.process?.length) where.push(`j.process_type = any(${add(query.process)}::public.process_type[])`)
    if (query.mode?.length) where.push(`j.work_mode = any(${add(query.mode)}::public.work_mode[])`)
    if (query.experience?.length) {
      where.push(`j.experience_level = any(${add(query.experience)}::public.experience_level[])`)
    }
    if (query.tools?.length) where.push(`j.tools && ${add(query.tools)}::text[]`)
    if (query.language?.length) {
      const p = add(JSON.stringify(query.language.map((code) => code.toLowerCase())))
      where.push(
        `exists (select 1 from jsonb_array_elements(j.required_languages) lang
                 where lower(lang->>'code') = any(select lower(jsonb_array_elements_text(${p}::jsonb))))`,
      )
    }
    if (query.timezone) where.push(`j.timezone = ${add(query.timezone)}`)
    if (query.shift) {
      const placement = PLACEMENTS[query.shift]!
      // Typed placeholders: untyped parameters compared with each other would be resolved as text.
      const start = `${add(placement.start)}::int`
      const end = `${add(placement.end)}::int`
      // A shift belongs to a placement when its start hour falls in the placement window.
      where.push(
        `j.shift_start is not null and (
           case when ${end} > ${start}
             then extract(hour from j.shift_start) >= ${start} and extract(hour from j.shift_start) < ${end}
             else extract(hour from j.shift_start) >= ${start} or extract(hour from j.shift_start) < ${end}
           end
         )`,
      )
    }
    if (query.salaryMin !== undefined) where.push(`j.salary_max is not null and j.salary_max >= ${add(query.salaryMin)}`)
    if (query.salaryMax !== undefined) where.push(`j.salary_min is not null and j.salary_min <= ${add(query.salaryMax)}`)
    if (query.updatedWithin !== undefined) {
      where.push(`j.updated_at > now() - (${add(query.updatedWithin)} || ' days')::interval`)
    }
    return { where, searchParam }
  }

  function orderBy(query: Partial<JobListQuery>, searchParam: string | undefined) {
    if (query.sort === 'newest') return 'j.published_at desc nulls last, j.created_at desc'
    if (query.sort === 'salary') return 'greatest(coalesce(j.salary_max, 0), coalesce(j.salary_min, 0)) desc nulls last, j.published_at desc'
    if (query.sort === 'timezone') return 'j.timezone asc nulls last, j.published_at desc'
    if (searchParam) {
      return `ts_rank(j.search, websearch_to_tsquery('english', ${searchParam})) desc, j.published_at desc`
    }
    return 'j.published_at desc nulls last, j.created_at desc'
  }

  /** average / count / 5..1 distribution of a company's published reviews. */
  async function reviewAggregate(companyId: string) {
    const { rows } = await deps.pool.query<{ rating: string | null; count: string; distribution: Record<string, number> }>(
      // One score per published review (the mean of its three ratings), then the overall mean,
      // the review count and a 1-5 star distribution of the rounded scores.
      `with scored as (
         select (payment_reliability + training + management) / 3.0 as score
         from public.reviews where company_id = $1 and status = 'published'
       )
       select round(avg(score), 2)::text as rating,
              count(*)::text as count,
              coalesce(
                (select jsonb_object_agg(bucket, n)
                 from (select round(score)::int::text as bucket, count(*)::int as n from scored group by 1) d),
                '{}'::jsonb
              ) as distribution
       from scored`,
      [companyId],
    )
    return {
      average: rows[0]?.rating ? Number(rows[0].rating) : null,
      count: Number(rows[0]?.count ?? 0),
      distribution: rows[0]?.distribution ?? {},
    }
  }

  async function responseTimes(companyIds: string[]) {
    if (companyIds.length === 0) return new Map<string, number>()
    const { rows } = await deps.pool.query<{ company_id: string; samples: string; days: string | null }>(
      `select j.company_id, count(*) as samples,
              avg(extract(epoch from (h.first_change - a.applied_at)) / 86400) as days
       from public.applications a
       join public.jobs j on j.id = a.job_id
       join lateral (
         select min(created_at) as first_change from public.application_status_history
         where application_id = a.id
       ) h on true
       where j.company_id = any($1::uuid[]) and h.first_change is not null
       group by j.company_id`,
      [companyIds],
    )
    const map = new Map<string, number>()
    for (const row of rows) {
      // Spec §7: only show a response-time hint once there are at least five samples.
      if (Number(row.samples) >= 5 && row.days !== null) map.set(row.company_id, Math.max(0, Math.round(Number(row.days))))
    }
    return map
  }

  async function decorate(rows: JobRow[], userId?: string) {
    const times = await responseTimes([...new Set(rows.map((r) => r.company_id))])
    const candidate = userId ? await loadCandidateMatch(deps.pool, userId) : null
    const saved = new Set<string>()
    if (userId && rows.length > 0) {
      const { rows: savedRows } = await deps.pool.query<{ job_id: string }>(
        `select job_id from public.saved_jobs where user_id = $1 and job_id = any($2::uuid[])`,
        [userId, rows.map((r) => r.id)],
      )
      for (const row of savedRows) saved.add(row.job_id)
    }
    return rows.map((row) => ({
      ...rowToJob(row),
      responseDays: times.get(row.company_id) ?? null,
      saved: saved.has(row.id),
      compatibility: candidate ? matchFor(row, candidate).total : undefined,
    }))
  }

  route(
    {
      method: 'get',
      path: '/public/stats',
      summary: 'Live marketplace stats for the home page (no hard-coded numbers)',
      tags: ['Public'],
      responses: { 200: { description: 'Stats', schema: publicStatsSchema } },
    },
    async (_req, res) => {
      const [stats, trust] = await Promise.all([
        deps.pool.query<{ live_jobs: string; verified_companies: string }>(
          `select
             (select count(*) from public.jobs j join public.companies c on c.id = j.company_id
               where j.status = 'published' and (j.expires_at is null or j.expires_at > now())
                 and c.verification_status = 'verified') as live_jobs,
             (select count(*) from public.companies where verification_status = 'verified') as verified_companies`,
        ),
        deps.pool.query<{ avg: string | null }>(
          `select round(avg(rating_avg) * 20)::text as avg from public.companies where rating_count > 0`,
        ),
      ])
      res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=300')
      res.json({
        liveJobs: Number(stats.rows[0]?.live_jobs ?? 0),
        verifiedCompanies: Number(stats.rows[0]?.verified_companies ?? 0),
        candidateTrustScore: trust.rows[0]?.avg === null || trust.rows[0]?.avg === undefined ? null : Number(trust.rows[0].avg),
        updatedAt: new Date().toISOString(),
      })
    },
  )

  route(
    {
      method: 'get',
      path: '/jobs',
      summary: 'Search published jobs (Postgres full-text search, facets, sorts)',
      tags: ['Public'],
      request: { query: jobListQuerySchema },
      responses: { 200: { description: 'Jobs and facet counts', schema: jobListResponseSchema } },
    },
    auth.optionalAuth,
    async (req, res) => {
      const query = validated(req, 'query', jobListQuerySchema)
      const params: unknown[] = []
      const filters = filterClauses(query, params)
      const whereSql = [...publicJobWhere, ...filters.where].join(' and ')
      const pageParams = [...params, query.pageSize, (query.page - 1) * query.pageSize]

      const [jobs, count, facets, languageRows, toolRows] = await Promise.all([
        deps.pool.query<JobRow>(
          `select ${JOB_COLUMNS} from public.jobs j join public.companies c on c.id = j.company_id
           where ${whereSql} order by ${orderBy(query, filters.searchParam)}
           limit $${params.length + 1} offset $${params.length + 2}`,
          pageParams,
        ),
        deps.pool.query<{ count: string }>(
          `select count(*) from public.jobs j join public.companies c on c.id = j.company_id where ${whereSql}`,
          params,
        ),
        deps.pool.query<{
          process: Record<string, number>
          mode: Record<string, number>
          experience: Record<string, number>
          languages: Record<string, number>
          tools: Record<string, number>
        }>(
          `select
             coalesce(jsonb_object_agg(process_type, n) filter (where process_type is not null), '{}') as process,
             coalesce(jsonb_object_agg(work_mode, n) filter (where work_mode is not null), '{}') as mode,
             coalesce(jsonb_object_agg(experience_level, n) filter (where experience_level is not null), '{}') as experience,
             '{}'::jsonb as languages,
             '{}'::jsonb as tools
           from (
             select j.process_type::text as process_type, j.work_mode::text as work_mode,
                    j.experience_level::text as experience_level, count(*)::int as n
             from public.jobs j join public.companies c on c.id = j.company_id
             where ${whereSql} group by 1,2,3
           ) grouped`,
          params,
        ),
        deps.pool.query<{ code: string; n: string }>(
          `select lower(lang->>'code') as code, count(*)::text as n
           from public.jobs j join public.companies c on c.id = j.company_id,
                jsonb_array_elements(j.required_languages) lang
           where ${whereSql} group by 1 order by 2 desc limit 20`,
          params,
        ),
        deps.pool.query<{ tool: string; n: string }>(
          `select tool, count(*)::text as n from public.jobs j join public.companies c on c.id = j.company_id,
             unnest(j.tools) tool where ${whereSql} group by 1 order by 2 desc limit 20`,
          params,
        ),
      ])
      const languageFacets = Object.fromEntries(languageRows.rows.map((r) => [r.code, Number(r.n)]))
      const baseFacets = facets.rows[0] ?? { process: {}, mode: {}, experience: {} }
      res.json({
        jobs: await decorate(jobs.rows, req.auth?.role === 'candidate' ? req.auth.userId : undefined),
        total: Number(count.rows[0]?.count ?? 0),
        page: query.page,
        pageSize: query.pageSize,
        facets: {
          process: baseFacets.process ?? {},
          mode: baseFacets.mode ?? {},
          experience: baseFacets.experience ?? {},
          languages: languageFacets,
          tools: Object.fromEntries(toolRows.rows.map((r) => [r.tool, Number(r.n)])),
        },
      })
    },
  )

  route(
    {
      method: 'get',
      path: '/jobs/:slug',
      summary: 'Published job detail with company, compatibility and similar jobs',
      tags: ['Public'],
      request: { params: slugParam },
      responses: { 200: { description: 'Job detail' } },
    },
    auth.optionalAuth,
    async (req, res) => {
      const { slug } = req.valid!.params as { slug: string }
      const { rows } = await deps.pool.query<JobRow>(
        `select ${JOB_COLUMNS} from public.jobs j join public.companies c on c.id = j.company_id
         where j.slug = $1 and ${publicJobWhere.join(' and ')}`,
        [slug],
      )
      const job = rows[0]
      if (!job) throw new AppError(404, 'not_found', 'This job is no longer available.')
      const [decorated, application, similar, companyJobs] = await Promise.all([
        decorate([job], req.auth?.role === 'candidate' ? req.auth.userId : undefined),
        req.auth?.role === 'candidate'
          ? deps.pool.query(`select id, status from public.applications where job_id = $1 and candidate_id = $2`, [
              job.id,
              req.auth.userId,
            ])
          : Promise.resolve({ rows: [] as Array<{ id: string; status: string }> }),
        deps.pool.query<JobRow>(
          `select ${JOB_COLUMNS} from public.jobs j join public.companies c on c.id = j.company_id
           where j.id <> $1 and j.status = 'published' and c.verification_status = 'verified'
             and (j.expires_at is null or j.expires_at > now())
             and (j.process_type = $2 or j.company_id = $3)
           order by j.published_at desc limit 3`,
          [job.id, job.process_type, job.company_id],
        ),
        deps.pool.query<{ count: string }>(
          `select count(*) from public.jobs where company_id = $1 and status = 'published'`,
          [job.company_id],
        ),
      ])
      res.json({
        ...decorated[0],
        description: job.description ?? '',
        responsibilities: job.responsibilities,
        requirements: job.requirements,
        benefits: job.benefits,
        screeningQuestions: job.screening_questions ?? [],
        workspaceRequirements: job.workspace_requirements ?? {},
        company: {
          id: job.company_id,
          name: job.company_name,
          slug: job.company_slug,
          verified: Boolean(job.company_verified),
          logoPath: job.logo_path,
          openJobs: Number(companyJobs.rows[0]?.count ?? 0),
        },
        hasApplied: application.rows.length > 0,
        applicationId: application.rows[0]?.id ?? null,
        similar: similar.rows.map(rowToJob),
      })
    },
  )

  route(
    {
      method: 'get',
      path: '/companies',
      summary: 'Verified companies with open roles and ratings',
      tags: ['Public'],
      request: { query: z.object({ q: z.string().trim().max(120).optional() }) },
      responses: { 200: { description: 'Companies' } },
    },
    async (req, res) => {
      const { q } = req.valid!.query as { q?: string }
      const params: unknown[] = []
      let filter = ''
      if (q) {
        params.push(`%${q}%`)
        filter = ` and c.name ilike $${params.length}`
      }
      const { rows } = await deps.pool.query<CompanyRow & { open_jobs: string }>(
        `select ${COMPANY_COLUMNS},
                (select count(*) from public.jobs j where j.company_id = c.id and j.status = 'published'
                  and (j.expires_at is null or j.expires_at > now()))::text as open_jobs
         from public.companies c where c.verification_status = 'verified'${filter}
         order by c.rating_count desc, c.rating_avg desc, c.name asc limit 60`,
        params,
      )
      res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=300')
      res.json({
        companies: rows.map((row) => ({
          ...toCompany(row, Number(row.open_jobs ?? 0)),
          industry: row.industries?.[0] ?? null,
        })),
      })
    },
  )

  route(
    {
      method: 'get',
      path: '/companies/:slug',
      summary: 'Public company profile with open jobs and rating summary',
      tags: ['Public'],
      request: { params: slugParam },
      responses: { 200: { description: 'Company profile' } },
    },
    auth.optionalAuth,
    async (req, res) => {
      const { slug } = req.valid!.params as { slug: string }
      const { rows } = await deps.pool.query<CompanyRow>(
        `select ${COMPANY_COLUMNS} from public.companies c where c.slug = $1 and c.verification_status = 'verified'`,
        [slug],
      )
      const company = rows[0]
      if (!company) throw new AppError(404, 'not_found', 'Company not found.')
      const [jobs, reviews] = await Promise.all([
        deps.pool.query<JobRow>(
          `select ${JOB_COLUMNS} from public.jobs j join public.companies c on c.id = j.company_id
           where j.company_id = $1 and j.status = 'published' and (j.expires_at is null or j.expires_at > now())
           order by j.published_at desc limit 30`,
          [company.id],
        ),
        reviewAggregate(company.id),
      ])
      res.json({
        company: toCompany(company, jobs.rows.length),
        jobs: await decorate(jobs.rows, req.auth?.role === 'candidate' ? req.auth.userId : undefined),
        reviews,
      })
    },
  )

  route(
    {
      method: 'get',
      path: '/companies/:slug/reviews',
      summary: 'Published reviews for a company',
      tags: ['Public'],
      request: { params: slugParam, query: z.object({ page: z.coerce.number().int().min(1).default(1) }) },
      responses: { 200: { description: 'Reviews', schema: reviewsResponseSchema } },
    },
    async (req, res) => {
      const { slug } = req.valid!.params as { slug: string }
      const { page } = req.valid!.query as { page: number }
      const { rows: companyRows } = await deps.pool.query<{ id: string }>(
        `select id from public.companies where slug = $1 and verification_status = 'verified'`,
        [slug],
      )
      if (!companyRows[0]) throw new AppError(404, 'not_found', 'Company not found.')
      const pageSize = 10
      const { rows } = await deps.pool.query<{
        id: string
        company_id: string
        candidate_id: string
        candidate_name: string
        application_id: string
        payment_reliability: number
        training: number
        management: number
        rating: string
        comment: string | null
        status: string
        created_at: Date
      }>(
        `select r.id, r.company_id, r.candidate_id, p.full_name as candidate_name, r.application_id,
                r.payment_reliability, r.training, r.management,
                round((r.payment_reliability + r.training + r.management) / 3.0, 2) as rating,
                r.comment, r.status, r.created_at
         from public.reviews r join public.profiles p on p.id = r.candidate_id
         where r.company_id = $1 and r.status = 'published'
         order by r.created_at desc limit $2 offset $3`,
        [companyRows[0].id, pageSize, (page - 1) * pageSize],
      )
      const aggregate = await reviewAggregate(companyRows[0].id)
      res.json({
        reviews: rows.map((row) => ({
          id: row.id,
          companyId: row.company_id,
          candidateId: row.candidate_id,
          candidateName: row.candidate_name,
          applicationId: row.application_id,
          paymentReliability: Number(row.payment_reliability),
          training: Number(row.training),
          management: Number(row.management),
          rating: Number(row.rating),
          comment: row.comment,
          status: 'published',
          createdAt: row.created_at.toISOString(),
        })),
        average: aggregate.average,
        count: aggregate.count,
        distribution: aggregate.distribution,
      })
    },
  )

  route(
    {
      method: 'get',
      path: '/public/sitemap',
      summary: 'Published job and company slugs for the sitemap',
      tags: ['Public'],
      responses: { 200: { description: 'URLs' } },
    },
    async (_req, res) => {
      const [jobs, companies] = await Promise.all([
        deps.pool.query<{ slug: string; updated_at: Date }>(
          `select j.slug, j.updated_at from public.jobs j join public.companies c on c.id = j.company_id
           where ${publicJobWhere.join(' and ')} order by j.updated_at desc limit 5000`,
        ),
        deps.pool.query<{ slug: string; updated_at: Date }>(
          `select slug, updated_at from public.companies where verification_status = 'verified'
           order by updated_at desc limit 2000`,
        ),
      ])
      res.setHeader('Cache-Control', 'public, max-age=3600')
      res.json({
        jobs: jobs.rows.map((r) => ({ slug: r.slug, updatedAt: r.updated_at.toISOString() })),
        companies: companies.rows.map((r) => ({ slug: r.slug, updatedAt: r.updated_at.toISOString() })),
      })
    },
  )

  route(
    {
      method: 'get',
      path: '/public/logo',
      summary: 'Stream a company logo through the API (private storage buckets)',
      tags: ['Public'],
      request: { query: z.object({ path: z.string().trim().min(1).max(300) }) },
      responses: { 200: { description: 'Image bytes' }, 400: { description: 'Invalid path' } },
    },
    async (req, res) => {
      const { path } = req.valid!.query as { path: string }
      if (!path.startsWith('companies/') || path.includes('..')) {
        throw new AppError(400, 'invalid_path', 'That logo path is not valid.')
      }
      const file = await deps.storage.download('avatars_logos', path)
      res.setHeader('content-type', file.contentType)
      res.setHeader('cache-control', 'public, max-age=3600')
      res.send(Buffer.from(file.body))
    },
  )

  return router
}

export { jobSummarySchema }
