import { randomUUID } from 'node:crypto'
import { Router } from 'express'
import { z } from 'zod'
import type { AuthMiddleware } from '../auth/middleware'
import { AppError } from '../errors'
import { validated } from '../middleware/validate'
import type { OpenApiRegistry } from '../openapi'
import type { FeatureDeps } from '../features/context'
import { audit, iso } from '../features/data'

const deleteSchema = z.object({
  confirm: z.literal('DELETE MY ACCOUNT', 'Type DELETE MY ACCOUNT to confirm'),
  reason: z.string().trim().max(1000).optional(),
})

const DELETION_GRACE_DAYS = 30
const EXPORT_TTL_SECONDS = 900

export function privacyRouter(registry: OpenApiRegistry, auth: AuthMiddleware, deps: FeatureDeps) {
  const router = Router()
  const route = registry.for(router, '/api/v1')
  const member = auth.protect()
  // The deletion-cancel and request-listing routes must stay callable while the profile
  // is pending_deletion, so the account can still cancel its deletion during the grace period.
  const memberOrPendingDeletion = [auth.requireAuth, auth.requireActiveAllowPendingDeletion, auth.requireMfa]

  async function requestRows(userId: string) {
    const { rows } = await deps.pool.query(
      `select id, type::text, status::text, requested_at, completed_at, file_path
       from public.data_requests where user_id = $1 order by requested_at desc`,
      [userId],
    )
    return rows.map((row) => ({
      id: row.id,
      type: row.type,
      status: row.status,
      requestedAt: iso(row.requested_at),
      completedAt: iso(row.completed_at),
      hasFile: Boolean(row.file_path),
    }))
  }

  async function exportPayload(userId: string) {
    const [profile, candidate, applications, messages, reviews, notifications, reports, savedJobs, savedSearches, companies] =
      await Promise.all([
        deps.pool.query(
          `select p.id, p.role::text, p.full_name, p.avatar_path, p.status::text, p.created_at,
                  p.privacy_consented_at, u.email
           from public.profiles p join auth.users u on u.id = p.id where p.id = $1`,
          [userId],
        ),
        deps.pool.query(
          `select headline, location_country, location_city, timezone, phone, languages, skills, tools,
                  process_experience, education, workspace, availability, preferred_shift,
                  salary_expectation_min, completeness, best_typing_wpm, best_typing_accuracy, open_to_work
           from public.candidate_profiles where user_id = $1`,
          [userId],
        ),
        deps.pool.query(
          `select a.id, a.status::text, a.applied_at, a.answers, a.profile_snapshot, a.compatibility_score,
                  j.title as job_title, c.name as company_name
           from public.applications a join public.jobs j on j.id = a.job_id join public.companies c on c.id = j.company_id
           where a.candidate_id = $1 order by a.applied_at desc`,
          [userId],
        ),
        deps.pool.query(
          `select m.id, m.body, m.created_at, m.conversation_id
           from public.messages m where m.sender_id = $1 order by m.created_at desc`,
          [userId],
        ),
        deps.pool.query(
          `select id, company_id, application_id, payment_reliability, training, management, comment, status::text, created_at
           from public.reviews where candidate_id = $1`,
          [userId],
        ),
        deps.pool.query(
          `select id, type, payload, read_at, created_at from public.notifications where user_id = $1`,
          [userId],
        ),
        deps.pool.query(
          `select id, target_type::text, target_id, reason, details, status::text, resolution_note, created_at
           from public.reports where reporter_id = $1`,
          [userId],
        ),
        deps.pool.query(`select job_id, created_at from public.saved_jobs where user_id = $1`, [userId]),
        deps.pool.query(`select id, name, filters, alert_frequency::text, created_at from public.saved_searches where user_id = $1`, [
          userId,
        ]),
        deps.pool.query(`select id, name, slug, verification_status::text, created_at from public.companies where owner_id = $1`, [
          userId,
        ]),
      ])
    return {
      exportedAt: new Date().toISOString(),
      notice:
        'This export contains the personal data RemoteBPO Hub holds about you. Passwords and authentication secrets are never included.',
      account: profile.rows[0] ?? null,
      candidateProfile: candidate.rows[0] ?? null,
      applications: applications.rows,
      messagesSent: messages.rows,
      reviews: reviews.rows,
      notifications: notifications.rows,
      reports: reports.rows,
      savedJobs: savedJobs.rows,
      savedSearches: savedSearches.rows,
      companiesOwned: companies.rows,
    }
  }

  route(
    {
      method: 'post',
      path: '/me/export',
      summary: 'Export all personal data as JSON (signed download, 15 minutes)',
      tags: ['Privacy'],
      auth: true,
      responses: { 202: { description: 'Export ready' } },
    },
    ...member,
    async (req, res) => {
      const userId = req.auth!.userId
      const { rows } = await deps.pool.query<{ id: string }>(
        `insert into public.data_requests (user_id, type, status) values ($1,'export','pending') returning id`,
        [userId],
      )
      const requestId = rows[0]!.id
      try {
        const payload = await exportPayload(userId)
        const body = JSON.stringify(payload, null, 2)
        const path = `${userId}/${randomUUID()}.json`
        await deps.storage.upload('exports', path, body, 'application/json')
        await deps.pool.query(
          `update public.data_requests set status = 'completed', file_path = $2, completed_at = now() where id = $1`,
          [requestId, path],
        )
        const signedUrl = await deps.storage.createSignedUrl('exports', path, EXPORT_TTL_SECONDS)
        await audit(deps.pool, {
          actorId: userId,
          action: 'data.exported',
          targetType: 'user',
          targetId: userId,
          metadata: { requestId },
          ip: req.ip,
        })
        return res.status(202).json({
          requestId,
          status: 'completed',
          downloadUrl: signedUrl,
          expiresIn: EXPORT_TTL_SECONDS,
        })
      } catch (err) {
        await deps.pool.query(
          `update public.data_requests set status = 'failed' where id = $1`,
          [requestId],
        ).catch(() => {})
        throw err
      }
    },
  )

  route(
    {
      method: 'post',
      path: '/me/delete',
      summary: 'Request account deletion (30-day grace period)',
      description: 'The account can only view and cancel the deletion during the grace period; the worker then anonymises it.',
      tags: ['Privacy'],
      auth: true,
      request: { body: deleteSchema },
      responses: { 202: { description: 'Scheduled for deletion' } },
    },
    ...member,
    async (req, res) => {
      const { reason } = validated(req, 'body', deleteSchema)
      const userId = req.auth!.userId
      const client = await deps.pool.connect()
      let requestId: string
      let scheduledFor: Date
      try {
        await client.query('begin')
        await client.query(`update public.profiles set status = 'pending_deletion' where id = $1`, [userId])
        const { rows } = await client.query<{ id: string; completed_at: Date; file_path: string | null }>(
          `insert into public.data_requests (user_id, type, status, completed_at, file_path)
           values ($1,'delete','pending', now() + ($2 || ' days')::interval,
                   (select resume_path from public.candidate_profiles where user_id = $1))
           returning id, completed_at, file_path`,
          [userId, DELETION_GRACE_DAYS],
        )
        requestId = rows[0]!.id
        scheduledFor = rows[0]!.completed_at
        await client.query('commit')
      } catch (err) {
        await client.query('rollback').catch(() => {})
        throw err
      } finally {
        client.release()
      }
      // The sessions stay alive during the grace period so the user can cancel from their account.
      // The worker deletes the sessions once the request is completed.
      await audit(deps.pool, {
        actorId: userId,
        action: 'data.deletion_requested',
        targetType: 'user',
        targetId: userId,
        metadata: { requestId, reason: reason || null, scheduledFor },
        ip: req.ip,
      })
      res.status(202).json({
        requestId,
        status: 'pending',
        scheduledFor: scheduledFor.toISOString(),
        message: `Your account is scheduled for deletion on ${scheduledFor.toISOString().slice(0, 10)}. You can cancel it from the privacy requests before then.`,
      })
    },
  )

  route(
    {
      method: 'post',
      path: '/me/delete/cancel',
      summary: 'Cancel a pending account deletion during the grace period',
      tags: ['Privacy'],
      auth: true,
      responses: { 200: { description: 'Cancelled' } },
    },
    ...memberOrPendingDeletion,
    async (req, res) => {
      const userId = req.auth!.userId
      const client = await deps.pool.connect()
      let requestId: string
      try {
        await client.query('begin')
        const { rows } = await client.query<{ id: string }>(
          `select id from public.data_requests where user_id = $1 and type = 'delete' and status = 'pending'
           order by requested_at desc limit 1 for update`,
          [userId],
        )
        if (!rows[0]) throw new AppError(404, 'not_found', 'No pending deletion request.')
        requestId = rows[0].id
        await client.query(`update public.data_requests set status = 'cancelled', completed_at = now() where id = $1`, [
          requestId,
        ])
        await client.query(`update public.profiles set status = 'active' where id = $1 and status = 'pending_deletion'`, [userId])
        await client.query('commit')
      } catch (err) {
        await client.query('rollback').catch(() => {})
        throw err
      } finally {
        client.release()
      }
      await audit(deps.pool, {
        actorId: userId,
        action: 'data.deletion_cancelled',
        targetType: 'user',
        targetId: userId,
        metadata: { requestId },
        ip: req.ip,
      })
      res.json({ status: 'active', message: 'Your account deletion was cancelled.' })
    },
  )

  route(
    {
      method: 'get',
      path: '/me/requests',
      summary: 'Data export and deletion requests',
      tags: ['Privacy'],
      auth: true,
      responses: { 200: { description: 'Requests' } },
    },
    ...memberOrPendingDeletion,
    async (req, res) => {
      res.json({ requests: await requestRows(req.auth!.userId) })
    },
  )

  route(
    {
      method: 'post',
      path: '/me/consent',
      summary: 'Record privacy notice consent',
      tags: ['Privacy'],
      auth: true,
      responses: { 200: { description: 'Consent recorded' } },
    },
    ...member,
    async (req, res) => {
      await deps.pool.query(
        `update public.profiles set privacy_consented_at = coalesce(privacy_consented_at, now()) where id = $1`,
        [req.auth!.userId],
      )
      res.json({ consented: true })
    },
  )

  return router
}
