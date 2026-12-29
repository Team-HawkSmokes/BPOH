import { randomUUID } from 'node:crypto'
import { Router } from 'express'
import { z } from 'zod'
import {
  adminListQuerySchema,
  checkCompanyWebsite,
  companyInputSchema,
  companyProfileResponseSchema,
  EMPLOYER_TRANSITIONS,
  companySlug,
  companyVerificationStatusSchema,
  employerNoteSchema,
  jobInputSchema,
  jobModerationSignals,
  jobPatchSchema,
  jobSlug,
  logoUploadRequestSchema,
  publishMissingFields,
  staticRiskSignals,
  statusUpdateSchema,
  verificationDocumentUploadSchema,
  verificationSubmitSchema,
} from '@remotebpo/shared'
import type { AuthMiddleware } from '../auth/middleware'
import { AppError } from '../errors'
import { validated } from '../middleware/validate'
import { createRateLimiter, rateLimitPresets } from '../middleware/rate-limit'
import type { OpenApiRegistry } from '../openapi'
import { detectMagicBytes, extensionForMime } from '../storage'
import type { FeatureDeps } from '../features/context'
import {
  APPLICATION_COLUMNS,
  COMPANY_COLUMNS,
  JOB_COLUMNS,
  audit,
  iso,
  loadApplication,
  mapPgError,
  notify,
  requireCompany,
  rowToJob,
  toApplication,
  toCompany,
  withActor,
  type ApplicationRow,
  type CompanyRow,
  type JobRow,
} from '../features/data'

const idParam = z.object({ id: z.uuid() })
const jobIdParam = z.object({ id: z.uuid() })
const uploadVerifySchema = z.object({ path: z.string().min(1).max(300) })
const lifecycleSchema = z.object({
  action: z.enum(['publish', 'pause', 'close', 'reopen']),
  expiresAt: z.iso.datetime({ offset: true }).optional(),
  reason: z.string().trim().max(2000).optional(),
})

async function loadOwnJob(deps: FeatureDeps, companyId: string, jobId: string): Promise<JobRow> {
  const { rows } = await deps.pool.query<JobRow>(
    `select ${JOB_COLUMNS} from public.jobs j join public.companies c on c.id = j.company_id
     where j.id = $1 and j.company_id = $2`,
    [jobId, companyId],
  )
  if (!rows[0]) throw new AppError(404, 'not_found', 'Job not found.')
  return rows[0]
}

function uniqueSlug(base: string) {
  return `${base.slice(0, 66)}-${randomUUID().slice(0, 6)}`
}

export function employerRouter(registry: OpenApiRegistry, auth: AuthMiddleware, deps: FeatureDeps) {
  const router = Router()
  const route = registry.for(router, '/api/v1')
  const employer = auth.protect('employer')
  const verifiedEmployer = [...employer, auth.requireVerifiedEmail]
  const uploadLimiter = createRateLimiter(rateLimitPresets.uploads)

  async function companyFor(userId: string): Promise<CompanyRow | null> {
    const { rows } = await deps.pool.query<CompanyRow>(
      `select ${COMPANY_COLUMNS} from public.company_members m
       join public.companies c on c.id = m.company_id
       where m.user_id = $1 order by c.created_at asc limit 1`,
      [userId],
    )
    return rows[0] ?? null
  }

  async function openJobCount(companyId: string) {
    const { rows } = await deps.pool.query<{ count: string }>(
      `select count(*) from public.jobs where company_id = $1 and status = 'published'`,
      [companyId],
    )
    return Number(rows[0]?.count ?? 0)
  }

  // Company --------------------------------------------------------------------------------------

  route(
    {
      method: 'get',
      path: '/employer/company',
      summary: 'The signed-in employer’s company',
      tags: ['Employer'],
      auth: true,
      responses: { 200: { description: 'Company profile', schema: companyProfileResponseSchema } },
    },
    ...employer,
    async (req, res) => {
      const company = await companyFor(req.auth!.userId)
      if (!company) throw new AppError(404, 'not_found', 'Create your company profile to continue.')
      res.json(toCompany(company, await openJobCount(company.id)))
    },
  )

  route(
    {
      method: 'put',
      path: '/employer/company',
      summary: 'Create or update the company profile',
      tags: ['Employer'],
      auth: true,
      rateLimited: true,
      request: { body: companyInputSchema },
      responses: { 200: { description: 'Company profile', schema: companyProfileResponseSchema } },
    },
    ...employer,
    async (req, res) => {
      const body = validated(req, 'body', companyInputSchema)
      const userId = req.auth!.userId
      const existing = await companyFor(userId)
      if (existing) {
        if (existing.owner_id !== userId) {
          throw new AppError(403, 'forbidden', 'Only the company owner can edit the company profile.')
        }
        const { rows } = await deps.pool.query<CompanyRow>(
          `update public.companies as c set name = $2, description = $3, website = $4, industries = $5,
             size = $6, hq_country = $7 where id = $1 returning ${COMPANY_COLUMNS}`,
          [
            existing.id,
            body.name,
            body.description || null,
            body.website ?? null,
            body.industries,
            body.size ?? null,
            body.hqCountry ?? null,
          ],
        )
        return res.json(toCompany(rows[0]!, await openJobCount(rows[0]!.id)))
      }
      for (let attempt = 0; attempt < 5; attempt += 1) {
        try {
          const { rows } = await deps.pool.query<CompanyRow>(
            `insert into public.companies as c (owner_id, name, slug, description, website, industries, size, hq_country)
             values ($1,$2,$3,$4,$5,$6,$7,$8) returning ${COMPANY_COLUMNS}`,
            [
              userId,
              body.name,
              attempt === 0 ? companySlug(body.name) : uniqueSlug(companySlug(body.name)),
              body.description || null,
              body.website ?? null,
              body.industries,
              body.size ?? null,
              body.hqCountry ?? null,
            ],
          )
          // The companies_add_owner_membership trigger already inserted the owner membership.
          await audit(deps.pool, {
            actorId: userId,
            action: 'company.created',
            targetType: 'company',
            targetId: rows[0]!.id,
            ip: req.ip,
          })
          return res.status(201).json(toCompany(rows[0]!, 0))
        } catch (err) {
          if ((err as { code?: string }).code !== '23505' || attempt === 4) {
            mapPgError(err)
          }
        }
      }
      throw new AppError(409, 'conflict', 'Could not create the company. Try a different name.')
    },
  )

  route(
    {
      method: 'post',
      path: '/employer/company/logo/upload-url',
      summary: 'Signed upload URL for the company logo (PNG/JPG/WebP, 2 MB)',
      tags: ['Employer'],
      auth: true,
      request: { body: logoUploadRequestSchema },
      responses: { 200: { description: 'Signed upload URL', schema: z.object({ path: z.string(), uploadUrl: z.string(), token: z.string() }) } },
    },
    ...employer,
    uploadLimiter,
    async (req, res) => {
      const body = validated(req, 'body', logoUploadRequestSchema)
      const company = await requireCompany(deps.pool, req.auth!.userId, ['owner', 'recruiter'])
      const path = `companies/${company.id}/${randomUUID()}.${extensionForMime(body.contentType)}`
      res.json({ path, ...(await deps.storage.createSignedUploadUrl('avatars_logos', path)) })
    },
  )

  route(
    {
      method: 'post',
      path: '/employer/company/logo/verify',
      summary: 'Verify logo bytes and attach it to the company',
      tags: ['Employer'],
      auth: true,
      request: { body: uploadVerifySchema },
      responses: { 200: { description: 'Company profile', schema: companyProfileResponseSchema } },
    },
    ...employer,
    async (req, res) => {
      const { path } = validated(req, 'body', uploadVerifySchema)
      const company = await requireCompany(deps.pool, req.auth!.userId, ['owner'])
      if (!path.startsWith(`companies/${company.id}/`) || path.includes('..')) {
        throw new AppError(403, 'forbidden', 'You can only upload your own company logo.')
      }
      const head = await deps.storage.downloadHead('avatars_logos', path, 16).catch(() => null)
      const detected = head ? detectMagicBytes(head) : null
      if (!detected || !['image/png', 'image/jpeg', 'image/webp'].includes(detected)) {
        await deps.storage.remove('avatars_logos', [path]).catch(() => {})
        throw new AppError(400, 'invalid_file', 'Upload a PNG, JPG or WebP image.')
      }
      const { rows } = await deps.pool.query<CompanyRow>(
        `update public.companies as c set logo_path = $2 where id = $1 returning ${COMPANY_COLUMNS}`,
        [company.id, path],
      )
      res.json(toCompany(rows[0]!, await openJobCount(company.id)))
    },
  )

  route(
    {
      method: 'get',
      path: '/employer/company/verification',
      summary: 'Verification status, risk signals and documents',
      tags: ['Employer'],
      auth: true,
      responses: { 200: { description: 'Verification status', schema: companyVerificationStatusSchema } },
    },
    ...employer,
    async (req, res) => {
      const company = await companyFor(req.auth!.userId)
      if (!company) throw new AppError(404, 'not_found', 'Create your company profile first.')
      const { rows } = await deps.pool.query(
        `select documents, submitted_at, status, reviewed_at, decision_reason, risk_signals
         from public.company_verifications where company_id = $1 order by submitted_at desc limit 1`,
        [company.id],
      )
      const latest = rows[0]
      res.json({
        status: company.verification_status,
        submittedAt: latest ? iso(latest.submitted_at) : null,
        reviewedAt: latest ? iso(latest.reviewed_at) : null,
        decisionReason: latest?.decision_reason ?? null,
        riskSignals: latest?.risk_signals ?? [],
        documents: latest?.documents ?? [],
        canResubmit: company.verification_status !== 'verified' && company.verification_status !== 'pending',
      })
    },
  )

  route(
    {
      method: 'post',
      path: '/employer/company/verification/documents/upload-url',
      summary: 'Signed upload URL for a business registration document (5 MB)',
      tags: ['Employer'],
      auth: true,
      request: { body: verificationDocumentUploadSchema },
      responses: { 200: { description: 'Signed upload URL', schema: z.object({ path: z.string(), uploadUrl: z.string(), token: z.string() }) } },
    },
    ...employer,
    uploadLimiter,
    async (req, res) => {
      const body = validated(req, 'body', verificationDocumentUploadSchema)
      const company = await requireCompany(deps.pool, req.auth!.userId, ['owner'])
      const path = `${company.id}/${randomUUID()}.${extensionForMime(body.contentType)}`
      res.json({ path, ...(await deps.storage.createSignedUploadUrl('verification_docs', path)) })
    },
  )

  route(
    {
      method: 'post',
      path: '/employer/company/verification',
      summary: 'Submit the company for verification',
      description: 'Risk signals (free email, domain mismatch, duplicates, reports) are shown to admins.',
      tags: ['Employer'],
      auth: true,
      rateLimited: true,
      request: { body: verificationSubmitSchema },
      responses: { 201: { description: 'Submitted', schema: companyVerificationStatusSchema } },
    },
    ...verifiedEmployer,
    async (req, res) => {
      const body = validated(req, 'body', verificationSubmitSchema)
      const company = await requireCompany(deps.pool, req.auth!.userId, ['owner'])
      if (company.verification_status === 'pending') {
        throw new AppError(409, 'conflict', 'Your verification is already under review.')
      }
      if (company.verification_status === 'verified') {
        throw new AppError(409, 'conflict', 'Your company is already verified.')
      }
      const websiteCheck = company.website ? checkCompanyWebsite(company.website) : null
      const signals = staticRiskSignals({
        businessEmail: body.businessEmail,
        website: company.website,
        businessDomain: body.businessDomain,
      })
      const { rows: duplicates } = await deps.pool.query<{ id: string }>(
        `select id from public.companies where id <> $1 and (lower(name) = lower($2) or lower(website) = lower($3))`,
        [company.id, company.name, company.website ?? ''],
      )
      if (duplicates.length > 0) {
        signals.push({ code: 'duplicate_company', label: 'A similar company already exists', severity: 'warning' })
      }
      const { rows: reports } = await deps.pool.query<{ count: string }>(
        `select count(*) from public.reports where target_type = 'company' and target_id = $1 and status <> 'dismissed'`,
        [company.id],
      )
      if (Number(reports[0]?.count ?? 0) > 0) {
        signals.push({ code: 'prior_reports', label: 'This company has open or upheld reports', severity: 'high' })
      }
      const { rows: age } = await deps.pool.query<{ days: string }>(
        `select extract(day from now() - created_at)::text as days from public.companies where id = $1`,
        [company.id],
      )
      if (Number(age[0]?.days ?? 0) < 1) {
        signals.push({ code: 'new_account', label: 'Company account is less than a day old', severity: 'info' })
      }

      const client = await deps.pool.connect()
      try {
        await client.query('begin')
        await client.query(`update public.companies set verification_status = 'pending' where id = $1`, [company.id])
        const { rows } = await client.query(
          `insert into public.company_verifications
             (company_id, documents, status, risk_signals, submitted_at)
           values ($1, $2::jsonb, 'pending', $3::jsonb, now())
           returning documents, submitted_at, status, reviewed_at, decision_reason, risk_signals`,
          [company.id, JSON.stringify(body.documentPaths.map((path) => ({ path, type: 'registration' }))), JSON.stringify(signals)],
        )
        await client.query('commit')
        await audit(deps.pool, {
          actorId: req.auth!.userId,
          action: 'company.verification_submitted',
          targetType: 'company',
          targetId: company.id,
          metadata: { signals: signals.map((s) => s.code), websiteVerified: websiteCheck?.ok ?? false },
          ip: req.ip,
        })
        const row = rows[0]
        res.status(201).json({
          status: 'pending',
          submittedAt: iso(row.submitted_at),
          reviewedAt: null,
          decisionReason: null,
          riskSignals: row.risk_signals,
          documents: row.documents,
          canResubmit: false,
        })
      } catch (err) {
        await client.query('rollback').catch(() => {})
        throw err
      } finally {
        client.release()
      }
    },
  )

  // Jobs -----------------------------------------------------------------------------------------

  route(
    {
      method: 'get',
      path: '/employer/jobs',
      summary: 'All jobs for the employer’s company (every status)',
      tags: ['Employer'],
      auth: true,
      request: { query: adminListQuerySchema },
      responses: { 200: { description: 'Jobs', schema: z.object({ jobs: z.array(z.unknown()), total: z.number() }) } },
    },
    ...employer,
    async (req, res) => {
      const company = await companyFor(req.auth!.userId)
      if (!company) return res.json({ jobs: [], total: 0 })
      const query = req.valid!.query as { status?: string; q?: string; page: number; pageSize: number }
      const params: unknown[] = [company.id]
      const where = ['j.company_id = $1']
      if (query.status && query.status !== 'all') {
        params.push(query.status)
        where.push(`j.status::text = $${params.length}`)
      }
      if (query.q) {
        params.push(`%${query.q}%`)
        where.push(`j.title ilike $${params.length}`)
      }
      const { rows } = await deps.pool.query<JobRow>(
        `select ${JOB_COLUMNS} from public.jobs j join public.companies c on c.id = j.company_id
         where ${where.join(' and ')} order by j.updated_at desc
         limit $${params.length + 1} offset $${params.length + 2}`,
        [...params, query.pageSize, (query.page - 1) * query.pageSize],
      )
      const { rows: count } = await deps.pool.query<{ count: string }>(
        `select count(*) from public.jobs j where ${where.join(' and ')}`,
        params,
      )
      res.json({ jobs: rows.map(rowToJob), total: Number(count[0]?.count ?? 0) })
    },
  )

  route(
    {
      method: 'post',
      path: '/employer/jobs',
      summary: 'Create a job draft',
      tags: ['Employer'],
      auth: true,
      rateLimited: true,
      request: { body: jobInputSchema },
      responses: { 201: { description: 'Created job' } },
    },
    ...verifiedEmployer,
    async (req, res) => {
      const body = validated(req, 'body', jobInputSchema)
      const company = await requireCompany(deps.pool, req.auth!.userId, ['owner', 'recruiter'])
      const signals = jobModerationSignals(body)
      for (let attempt = 0; attempt < 5; attempt += 1) {
        try {
          const { rows } = await deps.pool.query<{ id: string }>(
            `insert into public.jobs
               (company_id, created_by, title, slug, process_type, work_mode, required_languages, tools,
                min_typing_wpm, experience_level, shift_start, shift_end, shift_label, timezone, schedule_type,
                salary_min, salary_max, currency, workspace_requirements, description, responsibilities,
                requirements, benefits, screening_questions)
             values ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19::jsonb,
                $20,$21,$22,$23,$24::jsonb)
             returning id`,
            [
              company.id,
              req.auth!.userId,
              body.title,
              attempt === 0 ? jobSlug(body.title, company.name) : uniqueSlug(jobSlug(body.title, company.name)),
              body.processType,
              body.workMode,
              JSON.stringify(body.requiredLanguages),
              body.tools,
              body.minTypingWpm ?? null,
              body.experienceLevel,
              body.shiftStart ?? null,
              body.shiftEnd ?? null,
              body.shiftLabel ?? null,
              body.timezone ?? null,
              body.scheduleType ?? null,
              body.salaryMin ?? null,
              body.salaryMax ?? null,
              body.currency,
              JSON.stringify(body.workspaceRequirements),
              body.description || null,
              body.responsibilities,
              body.requirements,
              body.benefits,
              JSON.stringify(body.screeningQuestions),
            ],
          )
          if (signals.length > 0) {
            await audit(deps.pool, {
              actorId: req.auth!.userId,
              action: 'job.flagged_for_moderation',
              targetType: 'job',
              targetId: rows[0]!.id,
              metadata: { signals },
              ip: req.ip,
            })
          }
          const job = await loadOwnJob(deps, company.id, rows[0]!.id)
          return res.status(201).json({ ...rowToJob(job), moderationSignals: signals })
        } catch (err) {
          if ((err as { code?: string }).code !== '23505' || attempt === 4) mapPgError(err)
        }
      }
      throw new AppError(409, 'conflict', 'Could not create the job.')
    },
  )

  route(
    {
      method: 'get',
      path: '/employer/jobs/:id',
      summary: 'One job with screening questions',
      tags: ['Employer'],
      auth: true,
      request: { params: jobIdParam },
      responses: { 200: { description: 'Job' } },
    },
    ...employer,
    async (req, res) => {
      const company = await requireCompany(deps.pool, req.auth!.userId)
      const job = await loadOwnJob(deps, company.id, (req.valid!.params as { id: string }).id)
      res.json({
        ...rowToJob(job),
        description: job.description,
        responsibilities: job.responsibilities,
        requirements: job.requirements,
        benefits: job.benefits,
        screeningQuestions: job.screening_questions,
        workspaceRequirements: job.workspace_requirements,
        moderationSignals: jobModerationSignals({
          title: job.title,
          description: job.description ?? '',
          responsibilities: job.responsibilities,
          requirements: job.requirements,
          benefits: job.benefits,
        }),
        missingForPublish: publishMissingFields({
          title: job.title,
          description: job.description ?? '',
          processType: job.process_type,
          workMode: job.work_mode,
          requiredLanguages: (job.required_languages as never[]) ?? [],
          experienceLevel: job.experience_level,
          timezone: job.timezone ?? undefined,
          shiftStart: job.shift_start ?? undefined,
          shiftEnd: job.shift_end ?? undefined,
          scheduleType: job.schedule_type ?? undefined,
          salaryMin: job.salary_min ?? undefined,
          salaryMax: job.salary_max ?? undefined,
          responsibilities: job.responsibilities,
          requirements: job.requirements,
        }),
      })
    },
  )

  route(
    {
      method: 'patch',
      path: '/employer/jobs/:id',
      summary: 'Autosave part of a draft job',
      tags: ['Employer'],
      auth: true,
      request: { params: jobIdParam, body: jobPatchSchema },
      responses: { 200: { description: 'Updated job' } },
    },
    ...verifiedEmployer,
    async (req, res) => {
      const body = req.valid!.body as Record<string, unknown>
      const company = await requireCompany(deps.pool, req.auth!.userId, ['owner', 'recruiter'])
      const job = await loadOwnJob(deps, company.id, (req.valid!.params as { id: string }).id)
      if (job.status !== 'draft') throw new AppError(409, 'conflict', 'Only drafts can be edited. Reopen the job first.')
      const mapping: Record<string, { column: string; json?: boolean }> = {
        title: { column: 'title' },
        processType: { column: 'process_type' },
        workMode: { column: 'work_mode' },
        requiredLanguages: { column: 'required_languages', json: true },
        tools: { column: 'tools' },
        minTypingWpm: { column: 'min_typing_wpm' },
        experienceLevel: { column: 'experience_level' },
        shiftStart: { column: 'shift_start' },
        shiftEnd: { column: 'shift_end' },
        shiftLabel: { column: 'shift_label' },
        timezone: { column: 'timezone' },
        scheduleType: { column: 'schedule_type' },
        salaryMin: { column: 'salary_min' },
        salaryMax: { column: 'salary_max' },
        currency: { column: 'currency' },
        workspaceRequirements: { column: 'workspace_requirements', json: true },
        description: { column: 'description' },
        responsibilities: { column: 'responsibilities' },
        requirements: { column: 'requirements' },
        benefits: { column: 'benefits' },
        screeningQuestions: { column: 'screening_questions', json: true },
      }
      const sets: string[] = []
      const params: unknown[] = [job.id]
      for (const [key, value] of Object.entries(body)) {
        if (value === undefined) continue
        const map = mapping[key]
        if (!map) continue
        params.push(map.json ? JSON.stringify(value) : value === '' ? null : value)
        sets.push(`${map.column} = $${params.length}${map.json ? '::jsonb' : ''}`)
      }
      if (sets.length > 0) {
        await deps.pool.query(`update public.jobs set ${sets.join(', ')} where id = $1`, params)
      }
      res.json(rowToJob(await loadOwnJob(deps, company.id, job.id)))
    },
  )

  route(
    {
      method: 'post',
      path: '/employer/jobs/:id/lifecycle',
      summary: 'Publish, pause, close or reopen a job',
      description: 'Publishing requires a verified company and a complete job; the database sets expires_at (+30 days).',
      tags: ['Employer'],
      auth: true,
      request: { params: jobIdParam, body: lifecycleSchema },
      responses: { 200: { description: 'Updated job' } },
    },
    ...verifiedEmployer,
    async (req, res) => {
      const { action, expiresAt } = validated(req, 'body', lifecycleSchema)
      const company = await requireCompany(deps.pool, req.auth!.userId, ['owner', 'recruiter'])
      const job = await loadOwnJob(deps, company.id, (req.valid!.params as { id: string }).id)

      if (action === 'publish') {
        if (!['draft', 'paused', 'closed'].includes(job.status)) {
          throw new AppError(409, 'invalid_transition', 'This job cannot be published from its current state.')
        }
        const missing = publishMissingFields({
          title: job.title,
          description: job.description ?? '',
          processType: job.process_type,
          workMode: job.work_mode,
          requiredLanguages: (job.required_languages as never[]) ?? [],
          experienceLevel: job.experience_level,
          timezone: job.timezone ?? undefined,
          shiftStart: job.shift_start ?? undefined,
          shiftEnd: job.shift_end ?? undefined,
          scheduleType: job.schedule_type ?? undefined,
          salaryMin: job.salary_min ?? undefined,
          salaryMax: job.salary_max ?? undefined,
          responsibilities: job.responsibilities,
          requirements: job.requirements,
        })
        if (missing.length > 0) {
          throw new AppError(400, 'validation_error', 'Complete the job before publishing.', { missing })
        }
      }

      const nextStatus =
        action === 'publish' ? 'published' : action === 'pause' ? 'paused' : action === 'close' ? 'closed' : 'draft'
      try {
        await withActor(deps.pool, req.auth!.userId, async (client) => {
          await client.query(
            `update public.jobs set status = $2::public.job_status,
               published_at = case when $2::public.job_status = 'published' then coalesce(published_at, now()) else published_at end,
               expires_at = case when $2::public.job_status = 'published'
                 then coalesce($3::timestamptz, now() + interval '30 days') else expires_at end,
               closed_at = case when $2::public.job_status = 'closed' then now() else null end
             where id = $1`,
            [job.id, nextStatus, action === 'publish' ? (expiresAt ?? null) : null],
          )
        })
      } catch (err) {
        mapPgError(err)
      }
      await audit(deps.pool, {
        actorId: req.auth!.userId,
        action: `job.${action}`,
        targetType: 'job',
        targetId: job.id,
        ip: req.ip,
      })
      res.json(rowToJob(await loadOwnJob(deps, company.id, job.id)))
    },
  )

  route(
    {
      method: 'post',
      path: '/employer/jobs/:id/duplicate',
      summary: 'Duplicate a job as a new draft',
      tags: ['Employer'],
      auth: true,
      request: { params: jobIdParam },
      responses: { 201: { description: 'New draft' } },
    },
    ...employer,
    async (req, res) => {
      const company = await requireCompany(deps.pool, req.auth!.userId, ['owner', 'recruiter'])
      const job = await loadOwnJob(deps, company.id, (req.valid!.params as { id: string }).id)
      const { rows } = await deps.pool.query<{ id: string }>(
        `insert into public.jobs
           (company_id, created_by, title, slug, process_type, work_mode, required_languages, tools,
            min_typing_wpm, experience_level, shift_start, shift_end, shift_label, timezone, schedule_type,
            salary_min, salary_max, currency, workspace_requirements, description, responsibilities,
            requirements, benefits, screening_questions)
         select company_id, $2, title || ' (copy)', $3, process_type, work_mode, required_languages, tools,
            min_typing_wpm, experience_level, shift_start, shift_end, shift_label, timezone, schedule_type,
            salary_min, salary_max, currency, workspace_requirements, description, responsibilities,
            requirements, benefits, screening_questions
         from public.jobs where id = $1 returning id`,
        [job.id, req.auth!.userId, uniqueSlug(jobSlug(`${job.title} copy`, company.name))],
      )
      res.status(201).json(rowToJob(await loadOwnJob(deps, company.id, rows[0]!.id)))
    },
  )

  // Applicants -----------------------------------------------------------------------------------

  route(
    {
      method: 'get',
      path: '/employer/applicants',
      summary: 'Applicants across the company, filterable by job and status',
      tags: ['Employer'],
      auth: true,
      request: { query: adminListQuerySchema.extend({ jobId: z.uuid().optional() }) },
      responses: { 200: { description: 'Applicants', schema: z.object({ applications: z.array(z.unknown()), total: z.number() }) } },
    },
    ...employer,
    async (req, res) => {
      const company = await requireCompany(deps.pool, req.auth!.userId)
      const query = req.valid!.query as { status?: string; jobId?: string; q?: string; page: number; pageSize: number }
      const params: unknown[] = [company.id]
      const where = ['j.company_id = $1']
      if (query.jobId) {
        params.push(query.jobId)
        where.push(`a.job_id = $${params.length}`)
      }
      if (query.status && query.status !== 'all' && !query.status.startsWith('group:')) {
        params.push(query.status)
        where.push(`a.status::text = $${params.length}`)
      }
      if (query.status === 'group:active') where.push(`a.status not in ('rejected','withdrawn','hired')`)
      if (query.q) {
        params.push(`%${query.q}%`)
        where.push(`(p.full_name ilike $${params.length} or u.email ilike $${params.length})`)
      }
      const { rows } = await deps.pool.query<ApplicationRow>(
        `select ${APPLICATION_COLUMNS}
         from public.applications a
         join public.jobs j on j.id = a.job_id
         join public.companies c on c.id = j.company_id
         join public.profiles p on p.id = a.candidate_id
         join auth.users u on u.id = a.candidate_id
         where ${where.join(' and ')} order by a.applied_at desc
         limit $${params.length + 1} offset $${params.length + 2}`,
        [...params, query.pageSize, (query.page - 1) * query.pageSize],
      )
      const { rows: count } = await deps.pool.query<{ count: string }>(
        `select count(*) from public.applications a join public.jobs j on j.id = a.job_id
         join public.profiles p on p.id = a.candidate_id join auth.users u on u.id = a.candidate_id
         where ${where.join(' and ')}`,
        params,
      )
      res.json({ applications: rows.map(toApplication), total: Number(count[0]?.count ?? 0) })
    },
  )

  route(
    {
      method: 'get',
      path: '/employer/applicants/:id',
      summary: 'Applicant detail: snapshot, answers, history and private notes',
      tags: ['Employer'],
      auth: true,
      request: { params: idParam },
      responses: { 200: { description: 'Applicant detail' } },
    },
    ...employer,
    async (req, res) => {
      const company = await requireCompany(deps.pool, req.auth!.userId)
      const application = await loadApplication(deps.pool, (req.valid!.params as { id: string }).id)
      if (!application || application.company_id !== company.id) {
        throw new AppError(404, 'not_found', 'Application not found.')
      }
      const [history, notes, conversation] = await Promise.all([
        deps.pool.query(
          `select id, from_status, to_status, changed_by, note, created_at
           from public.application_status_history where application_id = $1 order by created_at asc`,
          [application.id],
        ),
        deps.pool.query(
          `select n.id, n.body, n.author_id, p.full_name as author_name, n.created_at
           from public.employer_notes n left join public.profiles p on p.id = n.author_id
           where n.application_id = $1 and n.author_id is not null
             and exists (select 1 from public.company_members m where m.company_id = $2 and m.user_id = n.author_id)
           order by n.created_at desc`,
          [application.id, company.id],
        ),
        deps.pool.query<{ id: string }>(
          `select id from public.conversations where application_id = $1 order by created_at asc limit 1`,
          [application.id],
        ),
      ])
      res.json({
        ...toApplication(application),
        history: history.rows.map((row) => ({
          id: row.id,
          fromStatus: row.from_status,
          toStatus: row.to_status,
          changedBy: row.changed_by,
          note: row.note,
          createdAt: iso(row.created_at),
        })),
        notes: notes.rows.map((row) => ({
          id: row.id,
          body: row.body,
          authorId: row.author_id,
          authorName: row.author_name,
          createdAt: iso(row.created_at),
        })),
        conversationId: conversation.rows[0]?.id ?? null,
      })
    },
  )

  route(
    {
      method: 'get',
      path: '/employer/applicants/:id/resume',
      summary: 'Download the resume exactly as it was attached to the application',
      tags: ['Employer'],
      auth: true,
      request: { params: idParam },
      responses: { 200: { description: 'Document bytes' }, 404: { description: 'No resume attached' } },
    },
    ...employer,
    async (req, res) => {
      const company = await requireCompany(deps.pool, req.auth!.userId)
      const application = await loadApplication(deps.pool, (req.valid!.params as { id: string }).id)
      if (!application || application.company_id !== company.id) {
        throw new AppError(404, 'not_found', 'Application not found.')
      }
      const path = application.resume_snapshot_path
      if (!path) throw new AppError(404, 'not_found', 'No resume is attached to this application.')
      const file = await deps.storage.download('resumes', path)
      res.setHeader('content-type', file.contentType)
      res.setHeader('content-disposition', 'inline; filename="candidate-resume"')
      res.setHeader('cache-control', 'private, no-store')
      res.send(Buffer.from(file.body))
    },
  )

  route(
    {
      method: 'patch',
      path: '/employer/applicants/:id/status',
      summary: 'Move an application through the hiring pipeline',
      description: 'The database state machine rejects skipped or backwards moves with 409.',
      tags: ['Employer'],
      auth: true,
      request: { params: idParam, body: statusUpdateSchema },
      responses: { 200: { description: 'Updated application' } },
    },
    ...employer,
    async (req, res) => {
      const { status, note } = validated(req, 'body', statusUpdateSchema)
      const company = await requireCompany(deps.pool, req.auth!.userId, ['owner', 'recruiter'])
      const application = await loadApplication(deps.pool, (req.valid!.params as { id: string }).id)
      if (!application || application.company_id !== company.id) {
        throw new AppError(404, 'not_found', 'Application not found.')
      }
      // The API uses the service role, so the database trigger's actor check does not run.
      // Enforce the employer transition rules here: `withdrawn` is candidate-only.
      if (!EMPLOYER_TRANSITIONS[application.status].includes(status)) {
        throw new AppError(409, 'conflict', 'This status is not a valid transition from the current status.')
      }
      try {
        await withActor(deps.pool, req.auth!.userId, async (client) => {
          await client.query(
            `select set_config('app.status_note', $1, true)`,
            [(note ?? '').slice(0, 2000)],
          )
          const { rowCount } = await client.query(
            `update public.applications set status = $2 where id = $1 and status <> $2`,
            [application.id, status],
          )
          if (!rowCount) throw new AppError(409, 'same_status', 'The application is already in that status.')
        })
      } catch (err) {
        if (err instanceof AppError) throw err
        mapPgError(err)
      }
      await notify(deps.pool, application.candidate_id, 'status_change', {
        applicationId: application.id,
        jobTitle: application.job_title,
        companyName: application.company_name,
        status,
      })
      res.json(toApplication((await loadApplication(deps.pool, application.id))!))
    },
  )

  route(
    {
      method: 'post',
      path: '/employer/applicants/:id/notes',
      summary: 'Add a private note (never visible to the candidate)',
      tags: ['Employer'],
      auth: true,
      request: { params: idParam, body: employerNoteSchema },
      responses: { 201: { description: 'Created note' } },
    },
    ...employer,
    async (req, res) => {
      const { body } = validated(req, 'body', employerNoteSchema)
      const company = await requireCompany(deps.pool, req.auth!.userId, ['owner', 'recruiter'])
      const application = await loadApplication(deps.pool, (req.valid!.params as { id: string }).id)
      if (!application || application.company_id !== company.id) {
        throw new AppError(404, 'not_found', 'Application not found.')
      }
      const { rows } = await deps.pool.query(
        `insert into public.employer_notes (application_id, author_id, body) values ($1,$2,$3)
         returning id, body, author_id, created_at`,
        [application.id, req.auth!.userId, body],
      )
      res.status(201).json({
        id: rows[0]!.id,
        body: rows[0]!.body,
        authorId: rows[0]!.author_id,
        createdAt: iso(rows[0]!.created_at),
      })
    },
  )

  route(
    {
      method: 'get',
      path: '/employer/dashboard',
      summary: 'Hiring dashboard metrics',
      tags: ['Employer'],
      auth: true,
      responses: { 200: { description: 'Dashboard' } },
    },
    ...employer,
    async (req, res) => {
      const company = await companyFor(req.auth!.userId)
      if (!company) {
        return res.json({
          company: null,
          counts: { openJobs: 0, activeApplicants: 0, newThisWeek: 0, hired: 0, unreadMessages: 0 },
          jobs: [],
          pipeline: [],
          activity: [],
        })
      }
      const [jobs, pipeline, activity, unread] = await Promise.all([
        deps.pool.query<JobRow>(
          `select ${JOB_COLUMNS} from public.jobs j join public.companies c on c.id = j.company_id
           where j.company_id = $1 order by j.updated_at desc limit 6`,
          [company.id],
        ),
        deps.pool.query<{ status: string; count: string }>(
          `select a.status::text, count(*) from public.applications a join public.jobs j on j.id = a.job_id
           where j.company_id = $1 group by a.status`,
          [company.id],
        ),
        deps.pool.query(
          `select a.id, a.status, a.applied_at, j.title as job_title, p.full_name as candidate_name
           from public.applications a join public.jobs j on j.id = a.job_id
           join public.profiles p on p.id = a.candidate_id
           where j.company_id = $1 order by a.applied_at desc limit 8`,
          [company.id],
        ),
        deps.pool.query<{ count: string }>(
          `select count(*) from public.messages m join public.conversations c on c.id = m.conversation_id
           where c.company_id = $1 and m.sender_id <> $2 and m.read_at is null`,
          [company.id, req.auth!.userId],
        ),
      ])
      const counts: Record<string, number> = { unreadMessages: Number(unread.rows[0]?.count ?? 0) }
      for (const row of pipeline.rows) counts[row.status] = Number(row.count)
      counts.openJobs = jobs.rows.filter((j) => j.status === 'published').length
      counts.activeApplicants = pipeline.rows
        .filter((r) => !['rejected', 'withdrawn', 'hired'].includes(r.status))
        .reduce((sum, r) => sum + Number(r.count), 0)
      const { rows: week } = await deps.pool.query<{ count: string }>(
        `select count(*) from public.applications a join public.jobs j on j.id = a.job_id
         where j.company_id = $1 and a.applied_at > now() - interval '7 days'`,
        [company.id],
      )
      counts.newThisWeek = Number(week[0]?.count ?? 0)
      counts.hired = Number(pipeline.rows.find((r) => r.status === 'hired')?.count ?? 0)
      res.json({
        company: toCompany(company, counts.openJobs),
        counts,
        jobs: jobs.rows.map(rowToJob),
        pipeline: pipeline.rows.map((r) => ({ status: r.status, count: Number(r.count) })),
        activity: activity.rows.map((row) => ({
          applicationId: row.id,
          status: row.status,
          appliedAt: iso(row.applied_at),
          jobTitle: row.job_title,
          candidateName: row.candidate_name,
        })),
      })
    },
  )

  return router
}
