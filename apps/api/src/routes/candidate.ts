import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto'
import { Router } from 'express'
import { z } from 'zod'
import {
  availabilityUpdateSchema,
  candidateDashboardSchema,
  candidateProfilePatchSchema,
  candidateProfileResponseSchema,
  candidateProfileUpdateSchema,
  computeCompleteness,
  nextOnboardingStep,
  onboardingState,
  RESUME_EXTENSIONS,
  RESUME_MIME_TYPES,
  resumeSignedUrlResponseSchema,
  resumeUploadRequestSchema,
  resumeUploadResponseSchema,
  savedSearchInputSchema,
  savedSearchPatchSchema,
  savedSearchSchema,
  workspaceUpdateSchema,
} from '@remotebpo/shared'
import type { AuthMiddleware } from '../auth/middleware'
import { AppError } from '../errors'
import { extensionForMime, detectMagicBytes } from '../storage'
import { createRateLimiter, rateLimitPresets } from '../middleware/rate-limit'
import { validated } from '../middleware/validate'
import type { OpenApiRegistry } from '../openapi'
import type { FeatureDeps } from '../features/context'
import {
  JOB_COLUMNS,
  loadCandidateMatch,
  matchFor,
  rowToJob,
  toCandidateProfile,
  type CandidateMatchRow,
  type JobRow,
} from '../features/data'

const jobIdSchema = z.object({ jobId: z.uuid() })
const jobIdParam = z.object({ jobId: z.uuid() })
const resumeVerifySchema = z.object({ path: z.string().min(1).max(300) })
const onboardingResponseSchema = z.object({
  state: z.record(z.string(), z.boolean()),
  nextStep: z.string().nullable(),
  completeness: z.number(),
  sections: z.array(z.object({ key: z.string(), label: z.string(), done: z.boolean(), points: z.number() })),
})

export function signUnsubscribeToken(searchId: string, secret: string): string {
  return createHmac('sha256', secret).update(`saved-search:${searchId}`).digest('base64url')
}

export function verifyUnsubscribeToken(searchId: string, token: string, secret: string): boolean {
  const expected = Buffer.from(signUnsubscribeToken(searchId, secret))
  const actual = Buffer.from(token)
  return expected.length === actual.length && timingSafeEqual(expected, actual)
}

export function candidateRouter(registry: OpenApiRegistry, auth: AuthMiddleware, deps: FeatureDeps) {
  const router = Router()
  const route = registry.for(router, '/api/v1')
  const candidate = auth.protect('candidate')
  const uploadLimiter = createRateLimiter(rateLimitPresets.uploads)

  async function profile(userId: string) {
    const row = await loadCandidateMatch(deps.pool, userId)
    if (!row) throw new AppError(404, 'not_found', 'Candidate profile not found.')
    return row
  }

  function withCompleteness(row: CandidateMatchRow) {
    const profile = toCandidateProfile(row)
    const score = computeCompleteness({
      headline: profile.headline,
      locationCountry: profile.locationCountry,
      timezone: profile.timezone,
      languages: profile.languages,
      skills: profile.skills,
      tools: profile.tools,
      processExperience: profile.processExperience,
      education: profile.education,
      resumePath: profile.resumePath,
      workspace: profile.workspace,
      availability: profile.availability,
      bestTypingWpm: profile.bestTypingWpm,
    })
    return { ...profile, completeness: score.score, sections: score.sections }
  }

  route(
    {
      method: 'get',
      path: '/candidate/profile',
      summary: 'Get the signed-in candidate’s profile',
      tags: ['Candidate'],
      auth: true,
      responses: { 200: { description: 'The profile', schema: candidateProfileResponseSchema } },
    },
    ...candidate,
    async (req, res) => {
      res.json(withCompleteness(await profile(req.auth!.userId)))
    },
  )

  route(
    {
      method: 'put',
      path: '/candidate/profile',
      summary: 'Replace the editable candidate profile',
      description: 'The database recalculates completeness (ten sections, 10 points each).',
      tags: ['Candidate'],
      auth: true,
      rateLimited: true,
      request: { body: candidateProfileUpdateSchema },
      responses: { 200: { description: 'Updated profile', schema: candidateProfileResponseSchema } },
    },
    ...candidate,
    async (req, res) => {
      const body = validated(req, 'body', candidateProfileUpdateSchema)
      const userId = req.auth!.userId
      await deps.pool.query(
        `update public.candidate_profiles set
           headline = $2, location_country = $3, location_city = $4, timezone = $5, phone = $6,
           languages = $7::jsonb, skills = $8, tools = $9, process_experience = $10::jsonb,
           education = $11::jsonb, preferred_shift = $12, salary_expectation_min = $13, open_to_work = $14
         where user_id = $1`,
        [
          userId,
          body.headline || null,
          body.locationCountry ?? null,
          body.locationCity ?? null,
          body.timezone ?? null,
          body.phone ?? null,
          JSON.stringify(body.languages),
          body.skills,
          body.tools,
          JSON.stringify(body.processExperience),
          JSON.stringify(body.education),
          body.preferredShift ?? null,
          body.salaryExpectationMin ?? null,
          body.openToWork,
        ],
      )
      res.json(withCompleteness(await profile(userId)))
    },
  )

  route(
    {
      method: 'patch',
      path: '/candidate/profile',
      summary: 'Autosave part of the profile (onboarding)',
      tags: ['Candidate'],
      auth: true,
      rateLimited: true,
      request: { body: candidateProfilePatchSchema },
      responses: { 200: { description: 'Updated profile', schema: candidateProfileResponseSchema } },
    },
    ...candidate,
    async (req, res) => {
      const body = validated(req, 'body', candidateProfilePatchSchema)
      const mapping: Record<string, { column: string; json?: boolean }> = {
        headline: { column: 'headline' },
        locationCountry: { column: 'location_country' },
        locationCity: { column: 'location_city' },
        timezone: { column: 'timezone' },
        phone: { column: 'phone' },
        languages: { column: 'languages', json: true },
        skills: { column: 'skills' },
        tools: { column: 'tools' },
        processExperience: { column: 'process_experience', json: true },
        education: { column: 'education', json: true },
        preferredShift: { column: 'preferred_shift' },
        salaryExpectationMin: { column: 'salary_expectation_min' },
        openToWork: { column: 'open_to_work' },
      }
      const sets: string[] = []
      const params: unknown[] = [req.auth!.userId]
      for (const [key, value] of Object.entries(body)) {
        if (value === undefined) continue
        const map = mapping[key]
        if (!map) continue
        params.push(map.json ? JSON.stringify(value) : value)
        sets.push(`${map.column} = $${params.length}${map.json ? '::jsonb' : ''}`)
      }
      if (sets.length > 0) {
        await deps.pool.query(`update public.candidate_profiles set ${sets.join(', ')} where user_id = $1`, params)
      }
      res.json(withCompleteness(await profile(req.auth!.userId)))
    },
  )

  route(
    {
      method: 'get',
      path: '/candidate/onboarding',
      summary: 'Onboarding progress (drives the resume-where-you-left-off wizard)',
      tags: ['Candidate'],
      auth: true,
      responses: { 200: { description: 'Step state and next step', schema: onboardingResponseSchema } },
    },
    ...candidate,
    async (req, res) => {
      const data = withCompleteness(await profile(req.auth!.userId))
      const state = onboardingState(data)
      res.json({ state, nextStep: nextOnboardingStep(state), completeness: data.completeness, sections: data.sections })
    },
  )

  // Resume --------------------------------------------------------------------------------------

  route(
    {
      method: 'post',
      path: '/candidate/resume/upload-url',
      summary: 'Get a signed upload URL for a resume',
      description: 'Validates extension, MIME and size (5 MB). The file name is random; verify the bytes after upload.',
      tags: ['Candidate'],
      auth: true,
      rateLimited: true,
      request: { body: resumeUploadRequestSchema },
      responses: { 200: { description: 'Signed upload URL', schema: resumeUploadResponseSchema } },
    },
    ...candidate,
    uploadLimiter,
    async (req, res) => {
      const body = validated(req, 'body', resumeUploadRequestSchema)
      const extension = body.fileName.toLowerCase().slice(body.fileName.lastIndexOf('.'))
      if (!(RESUME_EXTENSIONS as readonly string[]).includes(extension)) {
        throw new AppError(400, 'validation_error', 'Invalid request', { fileName: ['Upload a PDF, DOC or DOCX file'] })
      }
      if (!(RESUME_MIME_TYPES as readonly string[]).includes(body.contentType)) {
        throw new AppError(400, 'validation_error', 'Invalid request', { contentType: ['Upload a PDF, DOC or DOCX file'] })
      }
      const expectedExtension = extensionForMime(body.contentType)
      if (extension.slice(1) !== expectedExtension && !(expectedExtension === 'jpg' && extension === '.jpeg')) {
        throw new AppError(400, 'validation_error', 'Invalid request', { fileName: ['The file extension does not match its type'] })
      }
      const path = `${req.auth!.userId}/${randomUUID()}.${expectedExtension}`
      const upload = await deps.storage.createSignedUploadUrl('resumes', path)
      res.json({ path, ...upload })
    },
  )

  route(
    {
      method: 'post',
      path: '/candidate/resume/verify',
      summary: 'Verify uploaded resume bytes and save it to the profile',
      description: 'Rejects renamed executables and any file whose magic bytes do not match an allowed resume type.',
      tags: ['Candidate'],
      auth: true,
      request: { body: resumeVerifySchema },
      responses: { 200: { description: 'Resume saved', schema: candidateProfileResponseSchema } },
    },
    ...candidate,
    async (req, res) => {
      const { path } = validated(req, 'body', resumeVerifySchema)
      if (!path.startsWith(`${req.auth!.userId}/`) || path.includes('..')) {
        throw new AppError(403, 'forbidden', 'You can only upload your own resume.')
      }
      const head = await deps.storage.downloadHead('resumes', path, 32).catch(() => null)
      if (!head) throw new AppError(400, 'validation_error', 'Invalid request', { path: ['The upload could not be found'] })
      const detected = detectMagicBytes(head)
      if (!detected || !(RESUME_MIME_TYPES as readonly string[]).includes(detected)) {
        await deps.storage.remove('resumes', [path]).catch(() => {})
        throw new AppError(400, 'invalid_file', 'That file is not a valid PDF, DOC or DOCX document.')
      }
      const previous = (await profile(req.auth!.userId)).resume_path
      await deps.pool.query(`update public.candidate_profiles set resume_path = $2 where user_id = $1`, [req.auth!.userId, path])
      if (previous && previous !== path) await deps.storage.remove('resumes', [previous]).catch(() => {})
      res.json(withCompleteness(await profile(req.auth!.userId)))
    },
  )

  route(
    {
      method: 'get',
      path: '/candidate/resume/url',
      summary: 'Signed URL for the candidate’s own resume',
      tags: ['Candidate'],
      auth: true,
      responses: { 200: { description: 'Short-lived signed URL', schema: resumeSignedUrlResponseSchema } },
    },
    ...candidate,
    async (req, res) => {
      const row = await profile(req.auth!.userId)
      if (!row.resume_path) throw new AppError(404, 'not_found', 'Upload a resume first.')
      res.setHeader('Cache-Control', 'no-store')
      res.json({ signedUrl: await deps.storage.createSignedUrl('resumes', row.resume_path, 600), expiresIn: 600 })
    },
  )

  // Workspace + availability --------------------------------------------------------------------

  route(
    {
      method: 'put',
      path: '/candidate/workspace',
      summary: 'Save the remote workspace checklist',
      tags: ['Candidate'],
      auth: true,
      request: { body: workspaceUpdateSchema },
      responses: { 200: { description: 'Updated profile', schema: candidateProfileResponseSchema } },
    },
    ...candidate,
    async (req, res) => {
      const { workspace } = validated(req, 'body', workspaceUpdateSchema)
      await deps.pool.query(`update public.candidate_profiles set workspace = $2::jsonb where user_id = $1`, [
        req.auth!.userId,
        JSON.stringify(workspace),
      ])
      res.json(withCompleteness(await profile(req.auth!.userId)))
    },
  )

  route(
    {
      method: 'put',
      path: '/candidate/availability',
      summary: 'Save weekly availability (candidate timezone)',
      tags: ['Candidate'],
      auth: true,
      request: { body: availabilityUpdateSchema },
      responses: { 200: { description: 'Updated profile', schema: candidateProfileResponseSchema } },
    },
    ...candidate,
    async (req, res) => {
      const { availability } = validated(req, 'body', availabilityUpdateSchema)
      await deps.pool.query(`update public.candidate_profiles set availability = $2::jsonb where user_id = $1`, [
        req.auth!.userId,
        JSON.stringify(availability),
      ])
      res.json(withCompleteness(await profile(req.auth!.userId)))
    },
  )

  // Dashboard -----------------------------------------------------------------------------------

  route(
    {
      method: 'get',
      path: '/candidate/dashboard',
      summary: 'Candidate dashboard: next action, counts, next interview, recommendations',
      tags: ['Candidate'],
      auth: true,
      responses: { 200: { description: 'Dashboard data', schema: candidateDashboardSchema } },
    },
    ...candidate,
    async (req, res) => {
      const userId = req.auth!.userId
      const data = withCompleteness(await profile(userId))
      const state = onboardingState(data)

      const [countsResult, interview, recommended, savedCount] = await Promise.all([
        deps.pool.query<{ status: string; count: string }>(
          `select status::text, count(*) from public.applications where candidate_id = $1 group by status`,
          [userId],
        ),
        deps.pool.query(
          `select a.id, a.status, j.title, c.name as company_name, a.applied_at
           from public.applications a join public.jobs j on j.id = a.job_id join public.companies c on c.id = j.company_id
           where a.candidate_id = $1 and a.status in ('interview','offer')
           order by a.updated_at desc limit 1`,
          [userId],
        ),
        deps.pool.query<JobRow>(
          `select ${JOB_COLUMNS} from public.jobs j join public.companies c on c.id = j.company_id
           where j.status = 'published' and (j.expires_at is null or j.expires_at > now())
             and c.verification_status = 'verified'
             and not exists (select 1 from public.applications a where a.job_id = j.id and a.candidate_id = $1)
           order by j.published_at desc limit 12`,
          [userId],
        ),
        deps.pool.query<{ count: string }>(`select count(*) from public.saved_jobs where user_id = $1`, [userId]),
      ])

      const counts: Record<string, number> = { savedJobs: Number(savedCount.rows[0]?.count ?? 0) }
      for (const row of countsResult.rows) counts[row.status] = Number(row.count)
      counts.active = countsResult.rows
        .filter((r) => !['rejected', 'withdrawn', 'hired'].includes(r.status))
        .reduce((sum, r) => sum + Number(r.count), 0)

      const jobs = recommended.rows
        .map((row) => ({ row, score: matchFor(row, data as unknown as CandidateMatchRow) }))
        .sort((a, b) => b.score.total - a.score.total)
        .slice(0, 3)
        .map(({ row, score }) => ({ ...rowToJob(row), compatibility: score.total }))

      const bestNextAction = state.typing
        ? data.completeness < 80
          ? { key: 'profile', title: 'Finish your profile', description: 'A complete profile is shown to more employers and improves your match scores.', href: '/candidate/profile' }
          : { key: 'apply', title: 'Apply to your best matches', description: 'Your profile is ready. Apply to roles where you match at least 80%.', href: '/jobs' }
        : { key: 'typing', title: 'Start the 2-minute typing test', description: 'Unlock compatibility scores for every role that lists a typing requirement.', href: '/candidate/typing-test' }

      res.json({
        profile: data,
        onboarding: state,
        nextStep: nextOnboardingStep(state),
        counts,
        nextInterview: interview.rows[0] ?? null,
        recommended: jobs,
        bestNextAction,
      })
    },
  )

  route(
    {
      method: 'get',
      path: '/candidate/recommended-jobs',
      summary: 'Top published jobs by compatibility, excluding jobs already applied to',
      tags: ['Candidate'],
      auth: true,
      responses: { 200: { description: 'Recommended jobs', schema: z.object({ jobs: z.array(z.unknown()) }) } },
    },
    ...candidate,
    async (req, res) => {
      const data = await profile(req.auth!.userId)
      const { rows } = await deps.pool.query<JobRow>(
        `select ${JOB_COLUMNS} from public.jobs j join public.companies c on c.id = j.company_id
         where j.status = 'published' and (j.expires_at is null or j.expires_at > now())
           and c.verification_status = 'verified'
           and not exists (select 1 from public.applications a where a.job_id = j.id and a.candidate_id = $1)
         order by j.published_at desc limit 40`,
        [req.auth!.userId],
      )
      const jobs = rows
        .map((row) => ({ ...rowToJob(row), compatibility: matchFor(row, data).total }))
        .sort((a, b) => (b.compatibility ?? 0) - (a.compatibility ?? 0))
        .slice(0, 12)
      res.json({ jobs })
    },
  )

  // Saved jobs ----------------------------------------------------------------------------------

  route(
    {
      method: 'get',
      path: '/saved-jobs',
      summary: 'Jobs saved by the candidate',
      tags: ['Candidate'],
      auth: true,
      responses: { 200: { description: 'Saved jobs', schema: z.object({ jobs: z.array(z.unknown()) }) } },
    },
    ...candidate,
    async (req, res) => {
      const { rows } = await deps.pool.query<JobRow>(
        `select ${JOB_COLUMNS} from public.saved_jobs s
         join public.jobs j on j.id = s.job_id join public.companies c on c.id = j.company_id
         where s.user_id = $1 order by s.created_at desc`,
        [req.auth!.userId],
      )
      const data = await loadCandidateMatch(deps.pool, req.auth!.userId)
      res.json({
        jobs: rows.map((row) => ({ ...rowToJob(row), saved: true, compatibility: data ? matchFor(row, data).total : undefined })),
      })
    },
  )

  route(
    {
      method: 'post',
      path: '/saved-jobs',
      summary: 'Save a job',
      tags: ['Candidate'],
      auth: true,
      request: { body: jobIdSchema },
      responses: { 200: { description: 'Saved' } },
    },
    ...candidate,
    async (req, res) => {
      const { jobId } = validated(req, 'body', jobIdSchema)
      await deps.pool.query(
        `insert into public.saved_jobs (user_id, job_id) values ($1,$2) on conflict (user_id, job_id) do nothing`,
        [req.auth!.userId, jobId],
      )
      res.json({ saved: true })
    },
  )

  route(
    {
      method: 'delete',
      path: '/saved-jobs/:jobId',
      summary: 'Remove a saved job',
      tags: ['Candidate'],
      auth: true,
      request: { params: jobIdParam },
      responses: { 204: { description: 'Removed' } },
    },
    ...candidate,
    async (req, res) => {
      const { jobId } = req.valid!.params as { jobId: string }
      await deps.pool.query(`delete from public.saved_jobs where user_id = $1 and job_id = $2`, [req.auth!.userId, jobId])
      res.status(204).end()
    },
  )

  // Saved searches ------------------------------------------------------------------------------

  const savedSearchRow = (row: {
    id: string
    name: string
    filters: Record<string, unknown>
    alert_frequency: 'instant' | 'daily' | 'weekly' | 'off'
    last_sent_at: Date | null
    created_at: Date
  }) => ({
    id: row.id,
    name: row.name,
    filters: row.filters,
    alertFrequency: row.alert_frequency,
    lastSentAt: row.last_sent_at ? row.last_sent_at.toISOString() : null,
    createdAt: row.created_at.toISOString(),
    unsubscribeToken: signUnsubscribeToken(row.id, deps.config.cookieSecret),
  })

  route(
    {
      method: 'get',
      path: '/saved-searches',
      summary: 'List saved searches and their alert frequency',
      tags: ['Candidate'],
      auth: true,
      responses: { 200: { description: 'Saved searches', schema: z.object({ searches: z.array(savedSearchSchema) }) } },
    },
    ...candidate,
    async (req, res) => {
      const { rows } = await deps.pool.query(
        `select id, name, filters, alert_frequency, last_sent_at, created_at from public.saved_searches
         where user_id = $1 order by created_at desc`,
        [req.auth!.userId],
      )
      res.json({ searches: rows.map(savedSearchRow) })
    },
  )

  route(
    {
      method: 'post',
      path: '/saved-searches',
      summary: 'Save the current search as an alert',
      tags: ['Candidate'],
      auth: true,
      request: { body: savedSearchInputSchema },
      responses: { 201: { description: 'Created', schema: savedSearchSchema } },
    },
    ...candidate,
    async (req, res) => {
      const body = validated(req, 'body', savedSearchInputSchema)
      const { rows } = await deps.pool.query(
        `insert into public.saved_searches (user_id, name, filters, alert_frequency)
         values ($1,$2,$3::jsonb,$4) returning id, name, filters, alert_frequency, last_sent_at, created_at`,
        [req.auth!.userId, body.name, JSON.stringify(body.filters), body.alertFrequency],
      )
      res.status(201).json(savedSearchRow(rows[0]))
    },
  )

  route(
    {
      method: 'put',
      path: '/saved-searches/:id',
      summary: 'Update a saved search',
      tags: ['Candidate'],
      auth: true,
      request: { params: z.object({ id: z.uuid() }), body: savedSearchPatchSchema },
      responses: { 200: { description: 'Updated', schema: savedSearchSchema } },
    },
    ...candidate,
    async (req, res) => {
      const { id } = req.valid!.params as { id: string }
      const body = req.valid!.body as z.infer<typeof savedSearchPatchSchema>
      const { rows } = await deps.pool.query(
        `update public.saved_searches set
           name = coalesce($3, name), filters = coalesce($4::jsonb, filters),
           alert_frequency = coalesce($5, alert_frequency)
         where id = $1 and user_id = $2
         returning id, name, filters, alert_frequency, last_sent_at, created_at`,
        [id, req.auth!.userId, body.name ?? null, body.filters ? JSON.stringify(body.filters) : null, body.alertFrequency ?? null],
      )
      if (!rows[0]) throw new AppError(404, 'not_found', 'Saved search not found.')
      res.json(savedSearchRow(rows[0]))
    },
  )

  route(
    {
      method: 'delete',
      path: '/saved-searches/:id',
      summary: 'Delete a saved search',
      tags: ['Candidate'],
      auth: true,
      request: { params: z.object({ id: z.uuid() }) },
      responses: { 204: { description: 'Deleted' } },
    },
    ...candidate,
    async (req, res) => {
      const { id } = req.valid!.params as { id: string }
      await deps.pool.query(`delete from public.saved_searches where id = $1 and user_id = $2`, [id, req.auth!.userId])
      res.status(204).end()
    },
  )

  // One-click unsubscribe works without login (signed token). Mounted before the candidate guard.
  route(
    {
      method: 'get',
      path: '/saved-searches/:id/unsubscribe',
      summary: 'One-click unsubscribe from a job alert (no login required)',
      tags: ['Candidate'],
      request: { params: z.object({ id: z.uuid() }), query: z.object({ token: z.string().min(10).max(200) }) },
      responses: { 200: { description: 'Unsubscribed' } },
    },
    async (req, res) => {
      const { id } = req.valid!.params as { id: string }
      const { token } = req.valid!.query as { token: string }
      if (!verifyUnsubscribeToken(id, token, deps.config.cookieSecret)) {
        throw new AppError(400, 'invalid_link', 'This unsubscribe link is invalid.')
      }
      await deps.pool.query(`update public.saved_searches set alert_frequency = 'off' where id = $1`, [id])
      res.json({ message: 'You will no longer receive alerts for this search.' })
    },
  )

  return router
}
