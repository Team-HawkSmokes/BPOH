import { Router } from 'express'
import { z } from 'zod'
import {
  applyRequestSchema,
  type ScreeningQuestion,
} from '@remotebpo/shared'
import type { AuthMiddleware } from '../auth/middleware'
import { AppError } from '../errors'
import { createRateLimiter, rateLimitPresets } from '../middleware/rate-limit'
import { validated } from '../middleware/validate'
import type { OpenApiRegistry } from '../openapi'
import type { FeatureDeps } from '../features/context'
import { notifyCompany } from '../features/notifications'
import {
  JOB_COLUMNS,
  loadApplication,
  loadCandidateMatch,
  mapPgError,
  matchFor,
  toApplication,
  toCandidateProfile,
  withActor,
  type ApplicationRow,
  type JobRow,
} from '../features/data'

const jobParam = z.object({ jobId: z.uuid() })
const idParam = z.object({ id: z.uuid() })
const withdrawSchema = z.object({ reason: z.string().trim().max(1000).optional() })

export function applicationsRouter(registry: OpenApiRegistry, auth: AuthMiddleware, deps: FeatureDeps) {
  const router = Router()
  const route = registry.for(router, '/api/v1')
  const candidate = [...auth.protect('candidate'), auth.requireVerifiedEmail]
  const applyLimiter = createRateLimiter(rateLimitPresets.apply)

  async function fullApplication(id: string) {
    const application = await loadApplication(deps.pool, id)
    if (!application) throw new AppError(404, 'not_found', 'Application not found.')
    const [history, conversation] = await Promise.all([
      deps.pool.query(
        `select id, from_status, to_status, note, created_at from public.application_status_history
         where application_id = $1 order by created_at asc`,
        [id],
      ),
      deps.pool.query<{ id: string }>(`select id from public.conversations where application_id = $1`, [id]),
    ])
    return {
      ...toApplication(application),
      history: history.rows.map((row) => ({
        id: row.id,
        fromStatus: row.from_status,
        toStatus: row.to_status,
        note: row.note,
        createdAt: row.created_at,
      })),
      conversationId: conversation.rows[0]?.id ?? null,
    }
  }

  route(
    {
      method: 'post',
      path: '/jobs/:jobId/apply',
      summary: 'Apply to a published job (snapshots profile, resume and typing score)',
      tags: ['Applications'],
      auth: true,
      rateLimited: true,
      request: { params: jobParam, body: applyRequestSchema },
      responses: { 201: { description: 'Created application' } },
    },
    ...candidate,
    applyLimiter,
    async (req, res) => {
      const { jobId } = req.valid!.params as { jobId: string }
      const input = validated(req, 'body', applyRequestSchema)
      const userId = req.auth!.userId

      const { rows: jobRows } = await deps.pool.query<JobRow>(
        `select ${JOB_COLUMNS} from public.jobs j join public.companies c on c.id = j.company_id
         where j.id = $1 and j.status = 'published' and (j.expires_at is null or j.expires_at > now())`,
        [jobId],
      )
      const job = jobRows[0]
      if (!job) throw new AppError(409, 'job_unavailable', 'This job is no longer accepting applications.')
      if (!job.company_verified) throw new AppError(409, 'job_unavailable', 'This company is not verified.')

      const profile = await loadCandidateMatch(deps.pool, userId)
      if (!profile) throw new AppError(400, 'profile_missing', 'Complete your profile before applying.')

      const questions = (job.screening_questions as ScreeningQuestion[] | null) ?? []
      const answers = new Map(input.answers.map((answer) => [answer.question.trim(), answer.answer]))
      for (const question of questions) {
        if (!question.required) continue
        const answer = answers.get(question.question)
        if (!answer?.trim()) {
          throw new AppError(400, 'validation_error', 'Answer the required screening questions.', {
            answers: [`“${question.question}” is required`],
          })
        }
      }
      const filteredAnswers = [...answers.entries()]
        .filter(([question]) => questions.some((q) => q.question === question))
        .map(([question, answer]) => ({ question, answer }))

      const match = matchFor(job, profile)
      const candidate = toCandidateProfile(profile)
      const snapshot = {
        fullName: profile.full_name,
        email: profile.email,
        headline: candidate.headline,
        locationCountry: candidate.locationCountry,
        locationCity: candidate.locationCity,
        timezone: candidate.timezone,
        languages: candidate.languages,
        skills: candidate.skills,
        tools: candidate.tools,
        processExperience: candidate.processExperience,
        education: candidate.education,
        workspace: candidate.workspace,
        availability: candidate.availability,
        preferredShift: candidate.preferredShift,
        salaryExpectationMin: candidate.salaryExpectationMin,
        phone: candidate.phone,
        completeness: candidate.completeness,
        snapshotAt: new Date().toISOString(),
      }
      const typingSnapshot =
        profile.best_typing_wpm === null
          ? null
          : { wpm: profile.best_typing_wpm, accuracy: profile.best_typing_accuracy === null ? null : Number(profile.best_typing_accuracy) }

      let applicationId: string
      try {
        const { rows } = await deps.pool.query<{ id: string }>(
          `insert into public.applications
             (job_id, candidate_id, profile_snapshot, resume_snapshot_path, typing_snapshot, answers, compatibility_score)
           values ($1,$2,$3::jsonb,$4,$5::jsonb,$6::jsonb,$7) returning id`,
          [
            job.id,
            userId,
            JSON.stringify(snapshot),
            profile.resume_path,
            typingSnapshot ? JSON.stringify(typingSnapshot) : null,
            JSON.stringify(filteredAnswers),
            match.total,
          ],
        )
        applicationId = rows[0]!.id
      } catch (err) {
        mapPgError(err)
      }

      if (input.note) {
        await deps.pool.query(
          `insert into public.employer_notes (application_id, author_id, body) values ($1,$2,$3)`,
          [applicationId, userId, `Candidate note: ${input.note}`],
        )
      }
      await notifyCompany(deps, job.company_id, ['owner', 'recruiter'], {
        type: 'new_application',
        payload: {
          applicationId,
          jobId: job.id,
          jobTitle: job.title,
          candidateName: profile.full_name || 'A candidate',
          compatibility: match.total,
        },
        email: {
          heading: `New application for ${job.title}`,
          body: `${profile.full_name || 'A candidate'} applied with a ${match.total}% compatibility score.`,
          url: `${deps.config.webUrl}/employer/applicants/${applicationId}`,
          actionLabel: 'Review application',
        },
      })
      res.status(201).json(await fullApplication(applicationId))
    },
  )

  route(
    {
      method: 'get',
      path: '/applications',
      summary: 'The candidate’s applications with progress',
      tags: ['Applications'],
      auth: true,
      request: { query: z.object({ status: z.string().max(40).optional() }) },
      responses: { 200: { description: 'Applications' } },
    },
    ...auth.protect('candidate'),
    async (req, res) => {
      const { status } = req.valid!.query as { status?: string }
      const params: unknown[] = [req.auth!.userId]
      let filter = ''
      if (status && status !== 'all' && status !== 'active') {
        params.push(status)
        filter = ` and a.status::text = $2`
      }
      if (status === 'active') filter = ` and a.status not in ('rejected','withdrawn','hired')`
      const { rows } = await deps.pool.query<ApplicationRow>(
        `select ${'a.id, a.job_id, a.candidate_id, a.status, a.compatibility_score, a.applied_at, a.withdrawn_at, a.profile_snapshot, a.resume_snapshot_path, a.typing_snapshot, a.answers, j.title as job_title, j.slug as job_slug, j.company_id, c.name as company_name, p.full_name as candidate_name, u.email as candidate_email'}
         from public.applications a
         join public.jobs j on j.id = a.job_id
         join public.companies c on c.id = j.company_id
         join public.profiles p on p.id = a.candidate_id
         join auth.users u on u.id = a.candidate_id
         where a.candidate_id = $1${filter} order by a.applied_at desc`,
        params,
      )
      res.json({ applications: rows.map(toApplication) })
    },
  )

  route(
    {
      method: 'get',
      path: '/applications/:id',
      summary: 'One application with its public status history',
      tags: ['Applications'],
      auth: true,
      request: { params: idParam },
      responses: { 200: { description: 'Application detail' } },
    },
    ...auth.protect('candidate', 'employer', 'admin'),
    async (req, res) => {
      const application = await loadApplication(deps.pool, (req.valid!.params as { id: string }).id)
      if (!application) throw new AppError(404, 'not_found', 'Application not found.')
      if (req.auth!.role === 'candidate' && application.candidate_id !== req.auth!.userId) {
        throw new AppError(404, 'not_found', 'Application not found.')
      }
      if (req.auth!.role === 'employer') {
        const { rowCount } = await deps.pool.query(
          `select 1 from public.company_members where company_id = $1 and user_id = $2`,
          [application.company_id, req.auth!.userId],
        )
        if (!rowCount) throw new AppError(404, 'not_found', 'Application not found.')
      }
      res.json(await fullApplication(application.id))
    },
  )

  route(
    {
      method: 'post',
      path: '/applications/:id/withdraw',
      summary: 'Withdraw an application (candidate only, non-terminal states)',
      tags: ['Applications'],
      auth: true,
      request: { params: idParam, body: withdrawSchema },
      responses: { 200: { description: 'Withdrawn application' } },
    },
    ...auth.protect('candidate'),
    async (req, res) => {
      const { reason } = validated(req, 'body', withdrawSchema)
      const application = await loadApplication(deps.pool, (req.valid!.params as { id: string }).id)
      if (!application || application.candidate_id !== req.auth!.userId) {
        throw new AppError(404, 'not_found', 'Application not found.')
      }
      try {
        await withActor(
          deps.pool,
          req.auth!.userId,
          async (client) => {
            await client.query(
              `update public.applications set status = 'withdrawn' where id = $1 and status <> 'withdrawn'`,
              [application.id],
            )
          },
          reason ?? 'Withdrawn by the candidate',
        )
      } catch (err) {
        mapPgError(err)
      }
      await notifyCompany(deps, application.company_id, ['owner', 'recruiter'], {
        type: 'status_change',
        payload: {
          applicationId: application.id,
          jobTitle: application.job_title,
          status: 'withdrawn',
          candidateName: application.candidate_name,
        },
      })
      res.json(await fullApplication(application.id))
    },
  )

  route(
    {
      method: 'get',
      path: '/candidate/applications/summary',
      summary: 'Counts used by the candidate dashboard tabs',
      tags: ['Applications'],
      auth: true,
      responses: { 200: { description: 'Counts' } },
    },
    ...auth.protect('candidate'),
    async (req, res) => {
      const { rows } = await deps.pool.query<{ status: string; count: string }>(
        `select status::text, count(*) from public.applications where candidate_id = $1 group by status`,
        [req.auth!.userId],
      )
      res.json({
        counts: Object.fromEntries(rows.map((r) => [r.status, Number(r.count)])),
        total: rows.reduce((sum, r) => sum + Number(r.count), 0),
      })
    },
  )

  return router
}
