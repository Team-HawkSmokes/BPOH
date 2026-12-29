import { Router } from 'express'
import { z } from 'zod'
import {
  createReportSchema,
  reportReasonLabels,
  reviewInputSchema,
} from '@remotebpo/shared'
import type { AuthMiddleware } from '../auth/middleware'
import { AppError } from '../errors'
import { createRateLimiter, rateLimitPresets } from '../middleware/rate-limit'
import { validated } from '../middleware/validate'
import type { OpenApiRegistry } from '../openapi'
import type { FeatureDeps } from '../features/context'
import { audit, iso } from '../features/data'
import { notifyCompany } from '../features/notifications'

const companyParam = z.object({ id: z.uuid() })

const REVIEWABLE_STATUSES = ['interview', 'offer', 'hired'] as const

export function trustRouter(registry: OpenApiRegistry, auth: AuthMiddleware, deps: FeatureDeps) {
  const router = Router()
  const route = registry.for(router, '/api/v1')
  const candidate = auth.protect('candidate')
  const member = auth.protect('candidate', 'employer', 'admin')
  const reportLimiter = createRateLimiter(rateLimitPresets.reports)

  // Reviews --------------------------------------------------------------------------------------

  route(
    {
      method: 'post',
      path: '/companies/:id/reviews',
      summary: 'Review a company after reaching interview, offer or hired',
      description: 'One review per application; published immediately and folded into the company rating.',
      tags: ['Trust'],
      auth: true,
      request: { params: companyParam, body: reviewInputSchema },
      responses: { 201: { description: 'Created review' } },
    },
    ...candidate,
    async (req, res) => {
      const { applicationId, paymentReliability, training, management, comment } = validated(req, 'body', reviewInputSchema)
      const companyId = (req.valid!.params as { id: string }).id
      const { rows } = await deps.pool.query<{
        id: string
        company_id: string
        candidate_id: string
        status: string
        applied_at: Date
      }>(
        `select a.id, j.company_id, a.candidate_id, a.status::text, a.applied_at
         from public.applications a join public.jobs j on j.id = a.job_id where a.id = $1`,
        [applicationId],
      )
      const application = rows[0]
      if (!application || application.candidate_id !== req.auth!.userId) {
        throw new AppError(404, 'not_found', 'Application not found.')
      }
      if (application.company_id !== companyId) throw new AppError(404, 'not_found', 'Company not found.')
      if (!(REVIEWABLE_STATUSES as readonly string[]).includes(application.status)) {
        throw new AppError(403, 'forbidden', 'You can review a company once your application reaches interview, offer or hired.')
      }
      try {
        const { rows: created } = await deps.pool.query(
          `insert into public.reviews
             (company_id, candidate_id, application_id, payment_reliability, training, management, comment)
           values ($1,$2,$3,$4,$5,$6,$7)
           returning id, company_id, candidate_id, application_id, payment_reliability, training, management,
                     comment, status, created_at`,
          [companyId, req.auth!.userId, applicationId, paymentReliability, training, management, comment || null],
        )
        const row = created[0]
        const { rows: nameRows } = await deps.pool.query<{ full_name: string }>(
          `select full_name from public.profiles where id = $1`,
          [req.auth!.userId],
        )
        await notifyCompany(deps, companyId, ['owner'], {
          type: 'new_review',
          payload: { companyId, reviewId: row.id, rating: (paymentReliability + training + management) / 3 },
        })
        return res.status(201).json({
          id: row.id,
          companyId: row.company_id,
          candidateId: row.candidate_id,
          candidateName: nameRows[0]?.full_name ?? 'Candidate',
          applicationId: row.application_id,
          paymentReliability: row.payment_reliability,
          training: row.training,
          management: row.management,
          rating: Math.round(((row.payment_reliability + row.training + row.management) / 3) * 100) / 100,
          comment: row.comment,
          status: row.status,
          createdAt: iso(row.created_at),
        })
      } catch (err) {
        if ((err as { code?: string }).code === '23505') {
          throw new AppError(409, 'already_reviewed', 'You already reviewed this company for that application.')
        }
        throw err
      }
    },
  )

  route(
    {
      method: 'get',
      path: '/reviews/mine',
      summary: 'Reviews the candidate has written, plus applications they can still review',
      tags: ['Trust'],
      auth: true,
      responses: { 200: { description: 'Reviews' } },
    },
    ...candidate,
    async (req, res) => {
      const [reviews, reviewable] = await Promise.all([
        deps.pool.query(
          `select r.id, r.company_id, c.name as company_name, r.application_id,
                  r.payment_reliability, r.training, r.management, r.comment, r.status, r.created_at
           from public.reviews r join public.companies c on c.id = r.company_id
           where r.candidate_id = $1 order by r.created_at desc`,
          [req.auth!.userId],
        ),
        deps.pool.query(
          `select a.id as application_id, a.status, j.title as job_title, c.id as company_id, c.name as company_name
           from public.applications a join public.jobs j on j.id = a.job_id join public.companies c on c.id = j.company_id
           where a.candidate_id = $1 and a.status in ('interview','offer','hired')
             and not exists (select 1 from public.reviews r where r.application_id = a.id)
           order by a.applied_at desc`,
          [req.auth!.userId],
        ),
      ])
      res.json({
        reviews: reviews.rows.map((row) => ({
          id: row.id,
          companyId: row.company_id,
          companyName: row.company_name,
          applicationId: row.application_id,
          paymentReliability: row.payment_reliability,
          training: row.training,
          management: row.management,
          comment: row.comment,
          status: row.status,
          createdAt: iso(row.created_at),
        })),
        reviewable: reviewable.rows.map((row) => ({
          applicationId: row.application_id,
          status: row.status,
          jobTitle: row.job_title,
          companyId: row.company_id,
          companyName: row.company_name,
        })),
      })
    },
  )

  // Reports --------------------------------------------------------------------------------------

  route(
    {
      method: 'post',
      path: '/reports',
      summary: 'Report a job, company, user, review or message',
      description:
        'Reports are private, audited and reviewed against a 24-hour SLA. Anyone can file one; signed-in reports are linked to the reporter.',
      tags: ['Trust'],
      // The public safety page accepts reports from visitors who are not signed in.
      auth: false,
      rateLimited: true,
      request: { body: createReportSchema },
      responses: { 201: { description: 'Report created' } },
    },
    auth.optionalAuth,
    reportLimiter,
    async (req, res) => {
      const body = validated(req, 'body', createReportSchema)
      // Validate the target exists so a report can never point at nothing.
      const table =
        body.targetType === 'job'
          ? 'public.jobs'
          : body.targetType === 'company'
            ? 'public.companies'
            : body.targetType === 'user'
              ? 'public.profiles'
              : body.targetType === 'review'
                ? 'public.reviews'
                : 'public.messages'
      const { rowCount } = await deps.pool.query(`select 1 from ${table} where id = $1`, [body.targetId])
      if (!rowCount) throw new AppError(404, 'not_found', 'That content could not be found.')
      const { rows } = await deps.pool.query(
        `insert into public.reports (reporter_id, target_type, target_id, reason, details)
         values ($1,$2,$3,$4,$5)
         returning id, status, sla_due_at, created_at`,
        [req.auth?.userId ?? null, body.targetType, body.targetId, body.reason, body.details || null],
      )
      await audit(deps.pool, {
        actorId: req.auth?.userId ?? null,
        action: 'report.created',
        targetType: body.targetType,
        targetId: body.targetId,
        metadata: { reason: body.reason, reportId: rows[0]!.id },
        ip: req.ip,
      })
      res.status(201).json({
        id: rows[0]!.id,
        status: rows[0]!.status,
        reason: body.reason,
        reasonLabel: reportReasonLabels[body.reason],
        slaDueAt: iso(rows[0]!.sla_due_at),
        message: 'Thank you. Our trust and safety team reviews reports within 24 hours.',
      })
    },
  )

  route(
    {
      method: 'get',
      path: '/reports/mine',
      summary: 'Reports the signed-in user filed',
      tags: ['Trust'],
      auth: true,
      responses: { 200: { description: 'Reports' } },
    },
    ...member,
    async (req, res) => {
      const { rows } = await deps.pool.query(
        `select id, target_type, target_id, reason, details, status, resolution_note, sla_due_at, created_at
         from public.reports where reporter_id = $1 order by created_at desc`,
        [req.auth!.userId],
      )
      res.json({
        reports: rows.map((row) => ({
          id: row.id,
          targetType: row.target_type,
          targetId: row.target_id,
          reason: row.reason,
          reasonLabel: reportReasonLabels[row.reason as keyof typeof reportReasonLabels] ?? row.reason,
          details: row.details,
          status: row.status,
          resolutionNote: row.resolution_note,
          slaDueAt: iso(row.sla_due_at),
          createdAt: iso(row.created_at),
        })),
      })
    },
  )

  return router
}
