import { Router } from 'express'
import { z } from 'zod'
import {
  adminListQuerySchema,
  auditLogQuerySchema,
  reportReasonLabels,
  resolveReportSchema,
  suspendUserSchema,
  verificationDecisionSchema,
} from '@remotebpo/shared'
import type { AuthMiddleware } from '../auth/middleware'
import { AppError } from '../errors'
import { validated } from '../middleware/validate'
import type { OpenApiRegistry } from '../openapi'
import type { FeatureDeps } from '../features/context'
import { audit, iso } from '../features/data'
import { notifyUser } from '../features/notifications'

const idParam = z.object({ id: z.uuid() })
const jobModerateSchema = z.object({
  action: z.enum(['take_down', 'restore']),
  reason: z.string().trim().min(3, 'Give a reason').max(2000),
})
const reviewModerateSchema = z.object({
  action: z.enum(['hide', 'remove', 'restore']),
  reason: z.string().trim().min(3, 'Give a reason').max(2000),
})

export function adminRouter(registry: OpenApiRegistry, auth: AuthMiddleware, deps: FeatureDeps) {
  const router = Router()
  const route = registry.for(router, '/api/v1')
  const admin = auth.protect('admin')

  route(
    {
      method: 'get',
      path: '/admin/kpis',
      summary: 'Admin overview KPIs',
      tags: ['Admin'],
      auth: true,
      responses: { 200: { description: 'KPIs' } },
    },
    ...admin,
    async (_req, res) => {
      const { rows } = await deps.pool.query<Record<string, string>>(
        `select
           (select count(*) from public.company_verifications where status = 'pending')::text as pending_review,
           (select count(*) from public.company_verifications where status = 'verified' and reviewed_at > now() - interval '7 days')::text as approved_this_week,
           (select count(*) from public.jobs where takedown_reason is not null)::text as flagged_jobs,
           (select count(*) from public.profiles)::text as users,
           (select count(*) from public.jobs where status = 'published')::text as active_jobs,
           (select count(*) from public.applications)::text as applications,
           (select count(*) from public.reports where status in ('open','in_review'))::text as open_reports,
           (select count(*) from public.reports where status in ('open','in_review') and sla_due_at < now())::text as overdue_reports,
           (select count(*) from public.reviews where status = 'published')::text as published_reviews`,
      )
      const row = rows[0] ?? {}
      res.json({
        pendingReview: Number(row.pending_review ?? 0),
        approvedThisWeek: Number(row.approved_this_week ?? 0),
        flaggedJobs: Number(row.flagged_jobs ?? 0),
        users: Number(row.users ?? 0),
        activeJobs: Number(row.active_jobs ?? 0),
        applications: Number(row.applications ?? 0),
        openReports: Number(row.open_reports ?? 0),
        overdueReports: Number(row.overdue_reports ?? 0),
        publishedReviews: Number(row.published_reviews ?? 0),
      })
    },
  )

  // Verifications --------------------------------------------------------------------------------

  route(
    {
      method: 'get',
      path: '/admin/verifications',
      summary: 'Company verification queue with risk signals',
      tags: ['Admin'],
      auth: true,
      request: { query: adminListQuerySchema },
      responses: { 200: { description: 'Queue' } },
    },
    ...admin,
    async (req, res) => {
      const query = req.valid!.query as { status?: string; q?: string; page: number; pageSize: number }
      const params: unknown[] = []
      const where: string[] = []
      if (query.status && query.status !== 'all') {
        params.push(query.status)
        where.push(`v.status::text = $${params.length}`)
      }
      if (query.q) {
        params.push(`%${query.q}%`)
        where.push(`c.name ilike $${params.length}`)
      }
      const whereSql = where.length ? `where ${where.join(' and ')}` : ''
      const [rows, count] = await Promise.all([
        deps.pool.query(
          `select v.id, v.company_id, c.name as company_name, c.slug as company_slug, c.website,
                  v.documents, v.status, v.risk_signals, v.submitted_at, v.reviewed_at, v.decision_reason,
                  p.full_name as reviewer_name
           from public.company_verifications v
           join public.companies c on c.id = v.company_id
           left join public.profiles p on p.id = v.reviewer_id
           ${whereSql} order by v.submitted_at asc limit $${params.length + 1} offset $${params.length + 2}`,
          [...params, query.pageSize, (query.page - 1) * query.pageSize],
        ),
        deps.pool.query<{ count: string }>(
          `select count(*) from public.company_verifications v join public.companies c on c.id = v.company_id ${whereSql}`,
          params,
        ),
      ])
      res.json({
        verifications: rows.rows.map((row) => ({
          id: row.id,
          companyId: row.company_id,
          companyName: row.company_name,
          companySlug: row.company_slug,
          website: row.website,
          documents: row.documents,
          status: row.status,
          riskSignals: row.risk_signals,
          submittedAt: iso(row.submitted_at),
          reviewedAt: iso(row.reviewed_at),
          decisionReason: row.decision_reason,
          reviewerName: row.reviewer_name,
        })),
        total: Number(count.rows[0]?.count ?? 0),
      })
    },
  )

  route(
    {
      method: 'get',
      path: '/admin/verifications/:id',
      summary: 'Verification detail with documents and company context',
      tags: ['Admin'],
      auth: true,
      request: { params: idParam },
      responses: { 200: { description: 'Verification' } },
    },
    ...admin,
    async (req, res) => {
      const { rows } = await deps.pool.query(
        `select v.*, c.name as company_name, c.slug as company_slug, c.website, c.description, c.industries,
                c.hq_country, c.created_at as company_created_at, p.full_name as reviewer_name
         from public.company_verifications v
         join public.companies c on c.id = v.company_id
         left join public.profiles p on p.id = v.reviewer_id
         where v.id = $1`,
        [(req.valid!.params as { id: string }).id],
      )
      if (!rows[0]) throw new AppError(404, 'not_found', 'Verification not found.')
      const row = rows[0]
      const documents = await Promise.all(
        ((row.documents as Array<{ path: string; type?: string }>) ?? []).map(async (doc) => ({
          ...doc,
          signedUrl: await deps.storage.createSignedUrl('verification_docs', doc.path, 600).catch(() => null),
        })),
      )
      res.json({
        id: row.id,
        companyId: row.company_id,
        companyName: row.company_name,
        companySlug: row.company_slug,
        website: row.website,
        description: row.description,
        industries: row.industries,
        hqCountry: row.hq_country,
        companyCreatedAt: iso(row.company_created_at),
        documents,
        status: row.status,
        riskSignals: row.risk_signals,
        submittedAt: iso(row.submitted_at),
        reviewedAt: iso(row.reviewed_at),
        decisionReason: row.decision_reason,
        reviewerName: row.reviewer_name,
      })
    },
  )

  route(
    {
      method: 'post',
      path: '/admin/verifications/:id/decide',
      summary: 'Approve or reject a company verification',
      description: 'Writes an immutable audit row with the reviewer, timestamp and evidence.',
      tags: ['Admin'],
      auth: true,
      request: { params: idParam, body: verificationDecisionSchema },
      responses: { 200: { description: 'Updated verification' } },
    },
    ...admin,
    async (req, res) => {
      const { decision, reason } = validated(req, 'body', verificationDecisionSchema)
      const { rows } = await deps.pool.query(
        `select v.id, v.company_id, v.documents, v.risk_signals, c.owner_id, c.name as company_name
         from public.company_verifications v join public.companies c on c.id = v.company_id where v.id = $1`,
        [(req.valid!.params as { id: string }).id],
      )
      const verification = rows[0]
      if (!verification) throw new AppError(404, 'not_found', 'Verification not found.')
      const status = decision === 'approve' ? 'verified' : 'rejected'
      const client = await deps.pool.connect()
      try {
        await client.query('begin')
        await client.query(
          `update public.company_verifications set status = $2::public.verification_status, reviewer_id = $3,
             decision_reason = $4, reviewed_at = now() where id = $1`,
          [verification.id, status, req.auth!.userId, reason || null],
        )
        await client.query(
          `update public.companies set verification_status = $2::public.verification_status,
             verified_at = case when $2::public.verification_status = 'verified' then now() else null end where id = $1`,
          [verification.company_id, status],
        )
        await client.query('commit')
      } catch (err) {
        await client.query('rollback').catch(() => {})
        throw err
      } finally {
        client.release()
      }
      await audit(deps.pool, {
        actorId: req.auth!.userId,
        action: `company.verification_${decision === 'approve' ? 'approved' : 'rejected'}`,
        targetType: 'company',
        targetId: verification.company_id,
        metadata: {
          verificationId: verification.id,
          reason: reason || null,
          documents: verification.documents,
          riskSignals: verification.risk_signals,
        },
        ip: req.ip,
      })
      await notifyUser(deps, {
        userId: verification.owner_id,
        type: 'verification_decision',
        payload: { companyId: verification.company_id, decision, reason: reason || null },
        email: {
          heading: decision === 'approve' ? `${verification.company_name} is verified` : 'Verification needs attention',
          body:
            decision === 'approve'
              ? 'Your company is now verified. You can publish jobs and your Verified badge is shown to candidates.'
              : `We could not verify ${verification.company_name}. ${reason || ''}`.trim(),
          url: `${deps.config.webUrl}/employer/company`,
          actionLabel: decision === 'approve' ? 'View your company' : 'Review and resubmit',
        },
      })
      res.json({ id: verification.id, status, decisionReason: reason || null, reviewedAt: new Date().toISOString() })
    },
  )

  // Jobs moderation ------------------------------------------------------------------------------

  route(
    {
      method: 'get',
      path: '/admin/jobs',
      summary: 'All jobs with moderation state',
      tags: ['Admin'],
      auth: true,
      request: { query: adminListQuerySchema },
      responses: { 200: { description: 'Jobs' } },
    },
    ...admin,
    async (req, res) => {
      const query = req.valid!.query as { status?: string; q?: string; page: number; pageSize: number }
      const params: unknown[] = []
      const where: string[] = []
      if (query.status && query.status !== 'all') {
        params.push(query.status)
        where.push(`j.status::text = $${params.length}`)
      }
      if (query.q) {
        params.push(`%${query.q}%`)
        where.push(`(j.title ilike $${params.length} or c.name ilike $${params.length})`)
      }
      const whereSql = where.length ? `where ${where.join(' and ')}` : ''
      const [rows, count] = await Promise.all([
        deps.pool.query(
          `select j.id, j.title, j.slug, j.status, j.takedown_reason, j.published_at, j.created_at,
                  c.id as company_id, c.name as company_name, c.verification_status,
                  (select count(*) from public.reports r where r.target_type = 'job' and r.target_id = j.id
                    and r.status in ('open','in_review'))::text as open_reports
           from public.jobs j join public.companies c on c.id = j.company_id
           ${whereSql} order by j.created_at desc limit $${params.length + 1} offset $${params.length + 2}`,
          [...params, query.pageSize, (query.page - 1) * query.pageSize],
        ),
        deps.pool.query<{ count: string }>(
          `select count(*) from public.jobs j join public.companies c on c.id = j.company_id ${whereSql}`,
          params,
        ),
      ])
      res.json({
        jobs: rows.rows.map((row) => ({
          id: row.id,
          title: row.title,
          slug: row.slug,
          status: row.status,
          takedownReason: row.takedown_reason,
          publishedAt: iso(row.published_at),
          createdAt: iso(row.created_at),
          companyId: row.company_id,
          companyName: row.company_name,
          verificationStatus: row.verification_status,
          openReports: Number(row.open_reports ?? 0),
        })),
        total: Number(count.rows[0]?.count ?? 0),
      })
    },
  )

  route(
    {
      method: 'post',
      path: '/admin/jobs/:id/moderate',
      summary: 'Take down or restore a job',
      tags: ['Admin'],
      auth: true,
      request: { params: idParam, body: jobModerateSchema },
      responses: { 200: { description: 'Updated job' } },
    },
    ...admin,
    async (req, res) => {
      const { action, reason } = validated(req, 'body', jobModerateSchema)
      const { rows } = await deps.pool.query<{ id: string; title: string; company_id: string; created_by: string | null }>(
        `select id, title, company_id, created_by from public.jobs where id = $1`,
        [(req.valid!.params as { id: string }).id],
      )
      const job = rows[0]
      if (!job) throw new AppError(404, 'not_found', 'Job not found.')
      if (action === 'take_down') {
        await deps.pool.query(
          `update public.jobs set status = 'archived', takedown_reason = $2, closed_at = now() where id = $1`,
          [job.id, reason],
        )
      } else {
        await deps.pool.query(
          `update public.jobs set status = 'draft', takedown_reason = null, closed_at = null where id = $1`,
          [job.id],
        )
      }
      await audit(deps.pool, {
        actorId: req.auth!.userId,
        action: action === 'take_down' ? 'job.taken_down' : 'job.restored',
        targetType: 'job',
        targetId: job.id,
        metadata: { reason },
        ip: req.ip,
      })
      if (job.created_by) {
        await notifyUser(deps, {
          userId: job.created_by,
          type: 'report_resolved',
          payload: { jobId: job.id, jobTitle: job.title, action, reason },
          email: {
            heading: action === 'take_down' ? `“${job.title}” was taken down` : `“${job.title}” was restored`,
            body: reason,
            url: `${deps.config.webUrl}/employer/jobs/${job.id}`,
            actionLabel: 'Open the job',
          },
        })
      }
      res.json({ id: job.id, action, reason })
    },
  )

  // Review moderation ----------------------------------------------------------------------------

  route(
    {
      method: 'get',
      path: '/admin/reviews',
      summary: 'Reviews with moderation state',
      tags: ['Admin'],
      auth: true,
      request: { query: adminListQuerySchema },
      responses: { 200: { description: 'Reviews' } },
    },
    ...admin,
    async (req, res) => {
      const query = req.valid!.query as { status?: string; q?: string; page: number; pageSize: number }
      const params: unknown[] = []
      const where: string[] = []
      if (query.status && query.status !== 'all') {
        params.push(query.status)
        where.push(`r.status::text = $${params.length}`)
      }
      if (query.q) {
        params.push(`%${query.q}%`)
        where.push(`(c.name ilike $${params.length} or r.comment ilike $${params.length})`)
      }
      const whereSql = where.length ? `where ${where.join(' and ')}` : ''
      const { rows } = await deps.pool.query(
        `select r.id, r.company_id, c.name as company_name, r.application_id, r.candidate_id,
                p.full_name as candidate_name, r.payment_reliability, r.training, r.management,
                r.comment, r.status, r.created_at
         from public.reviews r join public.companies c on c.id = r.company_id
         join public.profiles p on p.id = r.candidate_id
         ${whereSql} order by r.created_at desc limit $${params.length + 1} offset $${params.length + 2}`,
        [...params, query.pageSize, (query.page - 1) * query.pageSize],
      )
      res.json({
        reviews: rows.map((row) => ({
          ...row,
          companyName: row.company_name,
          candidateName: row.candidate_name,
          rating: Math.round(((row.payment_reliability + row.training + row.management) / 3) * 100) / 100,
          createdAt: iso(row.created_at),
        })),
      })
    },
  )

  route(
    {
      method: 'post',
      path: '/admin/reviews/:id/moderate',
      summary: 'Hide, remove or restore a review',
      tags: ['Admin'],
      auth: true,
      request: { params: idParam, body: reviewModerateSchema },
      responses: { 200: { description: 'Updated review' } },
    },
    ...admin,
    async (req, res) => {
      const { action, reason } = validated(req, 'body', reviewModerateSchema)
      const status = action === 'hide' ? 'hidden' : action === 'remove' ? 'removed' : 'published'
      const { rows } = await deps.pool.query<{ id: string; company_id: string }>(
        `update public.reviews set status = $2 where id = $1 returning id, company_id`,
        [(req.valid!.params as { id: string }).id, status],
      )
      if (!rows[0]) throw new AppError(404, 'not_found', 'Review not found.')
      await audit(deps.pool, {
        actorId: req.auth!.userId,
        action: `review.${action}`,
        targetType: 'review',
        targetId: rows[0]!.id,
        metadata: { reason, companyId: rows[0]!.company_id },
        ip: req.ip,
      })
      res.json({ id: rows[0]!.id, status })
    },
  )

  // Reports --------------------------------------------------------------------------------------

  route(
    {
      method: 'get',
      path: '/admin/reports',
      summary: 'Reports inbox ordered by 24-hour SLA',
      tags: ['Admin'],
      auth: true,
      request: { query: adminListQuerySchema },
      responses: { 200: { description: 'Reports' } },
    },
    ...admin,
    async (req, res) => {
      const query = req.valid!.query as { status?: string; q?: string; page: number; pageSize: number }
      const params: unknown[] = []
      const where: string[] = []
      if (query.status && query.status !== 'all') {
        params.push(query.status)
        where.push(`r.status::text = $${params.length}`)
      }
      if (query.q) {
        params.push(`%${query.q}%`)
        where.push(`(r.details ilike $${params.length} or r.reason ilike $${params.length})`)
      }
      const whereSql = where.length ? `where ${where.join(' and ')}` : ''
      const [rows, count] = await Promise.all([
        deps.pool.query(
          `select r.id, r.target_type, r.target_id, r.reason, r.details, r.status, r.sla_due_at,
                  r.resolved_by, r.resolution_note, r.created_at,
                  p.full_name as reporter_name,
                  coalesce(
                    case when r.target_type = 'job' then (select title from public.jobs where id = r.target_id)
                         when r.target_type = 'company' then (select name from public.companies where id = r.target_id)
                         when r.target_type = 'user' then (select full_name from public.profiles where id = r.target_id)
                         else null end,
                    r.target_type::text || ' ' || left(r.target_id::text, 8)
                  ) as target_label
           from public.reports r left join public.profiles p on p.id = r.reporter_id
           ${whereSql}
           order by (r.status in ('open','in_review')) desc, r.sla_due_at asc
           limit $${params.length + 1} offset $${params.length + 2}`,
          [...params, query.pageSize, (query.page - 1) * query.pageSize],
        ),
        deps.pool.query<{ count: string }>(`select count(*) from public.reports r ${whereSql}`, params),
      ])
      res.json({
        reports: rows.rows.map((row) => ({
          id: row.id,
          reporterName: row.reporter_name,
          targetType: row.target_type,
          targetId: row.target_id,
          targetLabel: row.target_label,
          reason: row.reason,
          reasonLabel: reportReasonLabels[row.reason as keyof typeof reportReasonLabels] ?? row.reason,
          details: row.details,
          status: row.status,
          resolutionNote: row.resolution_note,
          slaDueAt: iso(row.sla_due_at),
          overdue: ['open', 'in_review'].includes(row.status) && new Date(row.sla_due_at) < new Date(),
          createdAt: iso(row.created_at),
        })),
        total: Number(count.rows[0]?.count ?? 0),
      })
    },
  )

  route(
    {
      method: 'post',
      path: '/admin/reports/:id/resolve',
      summary: 'Resolve a report: take down content, suspend the account or dismiss',
      tags: ['Admin'],
      auth: true,
      request: { params: idParam, body: resolveReportSchema },
      responses: { 200: { description: 'Resolved report' } },
    },
    ...admin,
    async (req, res) => {
      const { action, note } = validated(req, 'body', resolveReportSchema)
      const { rows } = await deps.pool.query<{
        id: string
        reporter_id: string | null
        reporter_role: string | null
        target_type: string
        target_id: string
        reason: string
        status: string
      }>(
        `select r.id, r.reporter_id, p.role::text as reporter_role, r.target_type, r.target_id, r.reason, r.status
         from public.reports r left join public.profiles p on p.id = r.reporter_id
         where r.id = $1`,
        [(req.valid!.params as { id: string }).id],
      )
      const report = rows[0]
      if (!report) throw new AppError(404, 'not_found', 'Report not found.')

      let suspendedUserId: string | null = null
      if (action === 'take_down') {
        if (report.target_type === 'job') {
          await deps.pool.query(
            `update public.jobs set status = 'archived', takedown_reason = $2, closed_at = now() where id = $1`,
            [report.target_id, note || `Removed after report (${report.reason})`],
          )
        } else if (report.target_type === 'company') {
          await deps.pool.query(`update public.companies set verification_status = 'rejected' where id = $1`, [report.target_id])
          await deps.pool.query(
            `update public.jobs set status = 'archived', takedown_reason = $2, closed_at = now()
             where company_id = $1 and status = 'published'`,
            [report.target_id, note || 'Company removed after report'],
          )
        } else if (report.target_type === 'review') {
          await deps.pool.query(`update public.reviews set status = 'removed' where id = $1`, [report.target_id])
        } else if (report.target_type === 'message') {
          await deps.pool.query(`update public.messages set body = '[removed by moderator]' where id = $1`, [report.target_id])
        } else if (report.target_type === 'user') {
          suspendedUserId = report.target_id
        }
      }
      if (action === 'suspend_user') {
        if (report.target_type === 'user') {
          suspendedUserId = report.target_id
        } else if (report.target_type === 'job') {
          const { rows: ownerRows } = await deps.pool.query<{ created_by: string | null }>(
            `select created_by from public.jobs where id = $1`,
            [report.target_id],
          )
          suspendedUserId = ownerRows[0]?.created_by ?? null
        } else if (report.target_type === 'company') {
          const { rows: ownerRows } = await deps.pool.query<{ owner_id: string }>(
            `select owner_id from public.companies where id = $1`,
            [report.target_id],
          )
          suspendedUserId = ownerRows[0]?.owner_id ?? null
        } else if (report.target_type === 'review') {
          const { rows: ownerRows } = await deps.pool.query<{ candidate_id: string }>(
            `select candidate_id from public.reviews where id = $1`,
            [report.target_id],
          )
          suspendedUserId = ownerRows[0]?.candidate_id ?? null
        }
      }
      if (suspendedUserId) {
        await deps.pool.query(`update public.profiles set status = 'suspended' where id = $1`, [suspendedUserId])
        await deps.pool.query(`delete from auth.sessions where user_id = $1`, [suspendedUserId]).catch(() => {})
      }
      const status = action === 'dismiss' ? 'dismissed' : 'resolved'
      await deps.pool.query(
        `update public.reports set status = $2, resolved_by = $3, resolution_note = $4 where id = $1`,
        [report.id, status, req.auth!.userId, note || null],
      )
      await audit(deps.pool, {
        actorId: req.auth!.userId,
        action: `report.${action}`,
        targetType: report.target_type,
        targetId: report.target_id,
        metadata: { reportId: report.id, note: note || null, suspendedUserId },
        ip: req.ip,
      })
      if (report.reporter_id) {
        // Settings live under a role-based path in the web app.
        const settingsBase = report.reporter_role === 'employer' ? '/employer' : '/candidate'
        await notifyUser(deps, {
          userId: report.reporter_id,
          type: 'report_resolved',
          payload: { reportId: report.id, action, note: note || null },
          email: {
            heading: 'Your report was reviewed',
            body:
              action === 'dismiss'
                ? 'We reviewed your report and did not find a policy violation, so no action was taken.'
                : 'We reviewed your report and took action. Thank you for helping keep RemoteBPO Hub safe.',
            url: `${deps.config.webUrl}${settingsBase}/settings`,
            actionLabel: 'Open your settings',
          },
        })
      }
      res.json({ id: report.id, status, action, note: note || null })
    },
  )

  // Users ----------------------------------------------------------------------------------------

  route(
    {
      method: 'get',
      path: '/admin/users',
      summary: 'Users with role, status and activity',
      tags: ['Admin'],
      auth: true,
      request: { query: adminListQuerySchema },
      responses: { 200: { description: 'Users' } },
    },
    ...admin,
    async (req, res) => {
      const query = req.valid!.query as { status?: string; q?: string; page: number; pageSize: number }
      const params: unknown[] = []
      const where: string[] = []
      if (query.status && query.status !== 'all') {
        params.push(query.status)
        where.push(`p.status::text = $${params.length}`)
      }
      if (query.q) {
        params.push(`%${query.q}%`)
        where.push(`(p.full_name ilike $${params.length} or u.email ilike $${params.length})`)
      }
      const whereSql = where.length ? `where ${where.join(' and ')}` : ''
      const [rows, count] = await Promise.all([
        deps.pool.query(
          `select p.id, p.full_name, u.email, p.role::text, p.status::text, p.created_at, p.last_login_at,
                  (select count(*) from public.applications a where a.candidate_id = p.id)::text as applications,
                  (select count(*) from public.companies c where c.owner_id = p.id)::text as companies
           from public.profiles p join auth.users u on u.id = p.id
           ${whereSql} order by p.created_at desc limit $${params.length + 1} offset $${params.length + 2}`,
          [...params, query.pageSize, (query.page - 1) * query.pageSize],
        ),
        deps.pool.query<{ count: string }>(
          `select count(*) from public.profiles p join auth.users u on u.id = p.id ${whereSql}`,
          params,
        ),
      ])
      res.json({
        users: rows.rows.map((row) => ({
          id: row.id,
          fullName: row.full_name,
          email: row.email,
          role: row.role,
          status: row.status,
          createdAt: iso(row.created_at),
          lastLoginAt: iso(row.last_login_at),
          applications: Number(row.applications ?? 0),
          companies: Number(row.companies ?? 0),
        })),
        total: Number(count.rows[0]?.count ?? 0),
      })
    },
  )

  route(
    {
      method: 'post',
      path: '/admin/users/:id/suspend',
      summary: 'Suspend or reinstate a user',
      tags: ['Admin'],
      auth: true,
      request: { params: idParam, body: suspendUserSchema },
      responses: { 200: { description: 'Updated user' } },
    },
    ...admin,
    async (req, res) => {
      const { suspend, reason } = validated(req, 'body', suspendUserSchema)
      const userId = (req.valid!.params as { id: string }).id
      if (userId === req.auth!.userId) throw new AppError(400, 'forbidden', 'You cannot suspend your own account.')
      const { rows } = await deps.pool.query<{ id: string; role: string }>(
        `update public.profiles set status = $2 where id = $1 and role <> 'admin' returning id, role::text`,
        [userId, suspend ? 'suspended' : 'active'],
      )
      if (!rows[0]) throw new AppError(404, 'not_found', 'User not found.')
      if (suspend) {
        await deps.pool.query(`delete from auth.sessions where user_id = $1`, [userId]).catch(() => {})
      }
      await audit(deps.pool, {
        actorId: req.auth!.userId,
        action: suspend ? 'user.suspended' : 'user.reinstated',
        targetType: 'user',
        targetId: userId,
        metadata: { reason },
        ip: req.ip,
      })
      res.json({ id: userId, status: suspend ? 'suspended' : 'active' })
    },
  )

  // Audit log ------------------------------------------------------------------------------------

  route(
    {
      method: 'get',
      path: '/admin/audit-log',
      summary: 'Immutable audit log, filterable by actor, action and date',
      tags: ['Admin'],
      auth: true,
      request: { query: auditLogQuerySchema },
      responses: { 200: { description: 'Audit rows' } },
    },
    ...admin,
    async (req, res) => {
      const query = req.valid!.query as {
        actor?: string
        action?: string
        from?: string
        to?: string
        page: number
        pageSize: number
      }
      const params: unknown[] = []
      const where: string[] = []
      if (query.actor) {
        params.push(`%${query.actor}%`)
        const nameParam = params.length
        params.push(query.actor)
        where.push(`(p.full_name ilike $${nameParam} or a.actor_id::text = $${params.length})`)
      }
      if (query.action) {
        params.push(`${query.action}%`)
        where.push(`a.action like $${params.length}`)
      }
      if (query.from) {
        params.push(query.from)
        where.push(`a.created_at >= $${params.length}::date`)
      }
      if (query.to) {
        params.push(query.to)
        where.push(`a.created_at < ($${params.length}::date + interval '1 day')`)
      }
      const whereSql = where.length ? `where ${where.join(' and ')}` : ''
      const [rows, count] = await Promise.all([
        deps.pool.query(
          `select a.id, a.actor_id, p.full_name as actor_name, a.action, a.target_type, a.target_id,
                  a.metadata, a.ip::text, a.created_at
           from public.audit_log a left join public.profiles p on p.id = a.actor_id
           ${whereSql} order by a.created_at desc limit $${params.length + 1} offset $${params.length + 2}`,
          [...params, query.pageSize, (query.page - 1) * query.pageSize],
        ),
        deps.pool.query<{ count: string }>(
          `select count(*) from public.audit_log a left join public.profiles p on p.id = a.actor_id ${whereSql}`,
          params,
        ),
      ])
      res.json({
        entries: rows.rows.map((row) => ({
          id: row.id,
          actorId: row.actor_id,
          actorName: row.actor_name,
          action: row.action,
          targetType: row.target_type,
          targetId: row.target_id,
          metadata: row.metadata,
          ip: row.ip,
          createdAt: iso(row.created_at),
        })),
        total: Number(count.rows[0]?.count ?? 0),
      })
    },
  )

  return router
}
