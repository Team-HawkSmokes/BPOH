import { Router } from 'express'
import { z } from 'zod'
import {
  defaultNotificationPreferences,
  markReadSchema,
  messageSchema,
  messagesResponseSchema,
  notificationEvents,
  notificationPreferencesSchema,
  notificationsResponseSchema,
  sendMessageSchema,
  updateNotificationPreferencesSchema,
} from '@remotebpo/shared'
import type { AuthMiddleware } from '../auth/middleware'
import { AppError } from '../errors'
import { createRateLimiter, rateLimitPresets } from '../middleware/rate-limit'
import { validated } from '../middleware/validate'
import type { OpenApiRegistry } from '../openapi'
import type { FeatureDeps } from '../features/context'
import { notifyUser } from '../features/notifications'
import { iso } from '../features/data'

const idParam = z.object({ id: z.uuid() })
const readSchema = z.object({ messageIds: z.array(z.uuid()).max(200).optional() })

type ConversationAccess = {
  id: string
  application_id: string
  candidate_id: string
  company_id: string
  job_title: string
  candidate_name: string
  company_name: string
  is_candidate: boolean
}

export function messagingRouter(registry: OpenApiRegistry, auth: AuthMiddleware, deps: FeatureDeps) {
  const router = Router()
  const route = registry.for(router, '/api/v1')
  const member = auth.protect('candidate', 'employer', 'admin')
  const messageLimiter = createRateLimiter(rateLimitPresets.messaging)

  async function conversationFor(userId: string, role: string, conversationId: string): Promise<ConversationAccess> {
    const { rows } = await deps.pool.query<ConversationAccess>(
      `select cv.id, cv.application_id, cv.candidate_id, cv.company_id,
              j.title as job_title, cp.full_name as candidate_name, co.name as company_name,
              (cv.candidate_id = $2) as is_candidate
       from public.conversations cv
       join public.applications a on a.id = cv.application_id
       join public.jobs j on j.id = a.job_id
       join public.companies co on co.id = cv.company_id
       join public.profiles cp on cp.id = cv.candidate_id
       where cv.id = $1 and (
         cv.candidate_id = $2
         or ($3 in ('employer','admin') and exists (
           select 1 from public.company_members m where m.company_id = cv.company_id and m.user_id = $2
         ))
       )`,
      [conversationId, userId, role],
    )
    if (!rows[0]) throw new AppError(404, 'not_found', 'Conversation not found.')
    return rows[0]
  }

  route(
    {
      method: 'get',
      path: '/conversations',
      summary: 'Conversations for the signed-in candidate or employer',
      tags: ['Messaging'],
      auth: true,
      responses: { 200: { description: 'Conversations' } },
    },
    ...member,
    async (req, res) => {
      const userId = req.auth!.userId
      const role = req.auth!.role
      const { rows } = await deps.pool.query(
        `select cv.id, cv.application_id, cv.candidate_id, cv.company_id,
                j.id as job_id, j.title as job_title, cp.full_name as candidate_name, co.name as company_name,
                cv.last_message_at,
                (select m.body from public.messages m where m.conversation_id = cv.id
                  order by m.created_at desc limit 1) as last_message,
                (select count(*) from public.messages m where m.conversation_id = cv.id
                  and m.sender_id <> $1 and m.read_at is null) as unread_count,
                case when cv.candidate_id = $1 then co.name else cp.full_name end as other_party
         from public.conversations cv
         join public.applications a on a.id = cv.application_id
         join public.jobs j on j.id = a.job_id
         join public.companies co on co.id = cv.company_id
         join public.profiles cp on cp.id = cv.candidate_id
         where cv.candidate_id = $1
            or ($2 in ('employer','admin') and exists (
              select 1 from public.company_members m where m.company_id = cv.company_id and m.user_id = $1
            ))
         order by cv.last_message_at desc nulls last, cv.created_at desc`,
        [userId, role],
      )
      res.json({
        conversations: rows.map((row) => ({
          id: row.id,
          applicationId: row.application_id,
          candidateId: row.candidate_id,
          candidateName: row.candidate_name,
          companyId: row.company_id,
          companyName: row.company_name,
          jobId: row.job_id,
          jobTitle: row.job_title,
          lastMessageAt: iso(row.last_message_at),
          lastMessage: row.last_message,
          unreadCount: Number(row.unread_count ?? 0),
          otherPartyName: row.other_party,
        })),
      })
    },
  )

  route(
    {
      method: 'get',
      path: '/conversations/:id/messages',
      summary: 'Messages in a conversation (marks the other party’s messages as read)',
      tags: ['Messaging'],
      auth: true,
      request: { params: idParam, query: z.object({ before: z.iso.datetime().optional() }) },
      responses: { 200: { description: 'Messages', schema: messagesResponseSchema } },
    },
    ...member,
    async (req, res) => {
      const conversation = await conversationFor(req.auth!.userId, req.auth!.role, (req.valid!.params as { id: string }).id)
      const { before } = req.valid!.query as { before?: string }
      const params: unknown[] = [conversation.id]
      let beforeClause = ''
      if (before) {
        params.push(before)
        beforeClause = ` and m.created_at < $2`
      }
      const { rows } = await deps.pool.query(
        `select m.id, m.conversation_id, m.sender_id, m.body, m.attachment_path, m.read_at, m.created_at,
                p.full_name as sender_name, p.role::text as sender_role
         from public.messages m left join public.profiles p on p.id = m.sender_id
         where m.conversation_id = $1${beforeClause}
         order by m.created_at asc limit 200`,
        params,
      )
      await deps.pool.query(
        `update public.messages set read_at = now()
         where conversation_id = $1 and sender_id <> $2 and read_at is null`,
        [conversation.id, req.auth!.userId],
      )
      res.json({
        messages: rows.map((row) => ({
          id: row.id,
          conversationId: row.conversation_id,
          senderId: row.sender_id,
          senderName: row.sender_name ?? 'Removed user',
          senderRole: row.sender_role ?? 'candidate',
          body: row.body,
          attachmentPath: row.attachment_path,
          readAt: iso(row.read_at),
          createdAt: iso(row.created_at),
        })),
      })
    },
  )

  route(
    {
      method: 'post',
      path: '/conversations/:id/messages',
      summary: 'Send a message (rate limited to 60/minute)',
      tags: ['Messaging'],
      auth: true,
      rateLimited: true,
      request: { params: idParam, body: sendMessageSchema },
      responses: { 201: { description: 'Message', schema: messageSchema } },
    },
    ...member,
    messageLimiter,
    async (req, res) => {
      const { body, attachmentPath } = validated(req, 'body', sendMessageSchema)
      const conversation = await conversationFor(req.auth!.userId, req.auth!.role, (req.valid!.params as { id: string }).id)
      const { rows } = await deps.pool.query(
        `insert into public.messages (conversation_id, sender_id, body, attachment_path)
         values ($1,$2,$3,$4)
         returning id, conversation_id, sender_id, body, attachment_path, read_at, created_at`,
        [conversation.id, req.auth!.userId, body, attachmentPath ?? null],
      )
      const message = rows[0]
      const { rows: sender } = await deps.pool.query<{ full_name: string }>(
        `select full_name from public.profiles where id = $1`,
        [req.auth!.userId],
      )
      const recipients = conversation.is_candidate
        ? (
            await deps.pool.query<{ user_id: string }>(
              `select user_id from public.company_members where company_id = $1 and member_role in ('owner','recruiter')`,
              [conversation.company_id],
            )
          ).rows.map((r) => r.user_id)
        : [conversation.candidate_id]
      // `is_candidate` means the sender is the candidate, so recipients are on the other side:
      // employers when the candidate wrote, the candidate when an employer wrote.
      const recipientMessagesBase = conversation.is_candidate ? '/employer' : '/candidate'
      await Promise.all(
        recipients.map((userId) =>
          notifyUser(deps, {
            userId,
            type: 'new_message',
            payload: {
              conversationId: conversation.id,
              applicationId: conversation.application_id,
              jobTitle: conversation.job_title,
              preview: body.slice(0, 140),
              senderName: sender[0]?.full_name ?? 'Someone',
            },
            email: {
              heading: `New message from ${sender[0]?.full_name ?? 'RemoteBPO Hub'}`,
              body: body.slice(0, 400),
              url: `${deps.config.webUrl}${recipientMessagesBase}/messages?id=${conversation.id}`,
              actionLabel: 'Reply in RemoteBPO Hub',
            },
          }),
        ),
      )
      res.status(201).json({
        id: message.id,
        conversationId: message.conversation_id,
        senderId: message.sender_id,
        senderName: sender[0]?.full_name ?? 'You',
        senderRole: req.auth!.role,
        body: message.body,
        attachmentPath: message.attachment_path,
        readAt: iso(message.read_at),
        createdAt: iso(message.created_at),
      })
    },
  )

  route(
    {
      method: 'post',
      path: '/conversations/:id/read',
      summary: 'Mark messages in a conversation as read',
      tags: ['Messaging'],
      auth: true,
      request: { params: idParam, body: markReadSchema },
      responses: { 204: { description: 'Marked' } },
    },
    ...member,
    async (req, res) => {
      const conversation = await conversationFor(req.auth!.userId, req.auth!.role, (req.valid!.params as { id: string }).id)
      const { messageIds } = validated(req, 'body', markReadSchema)
      if (messageIds?.length) {
        await deps.pool.query(
          `update public.messages set read_at = now()
           where conversation_id = $1 and sender_id <> $2 and read_at is null and id = any($3::uuid[])`,
          [conversation.id, req.auth!.userId, messageIds],
        )
      } else {
        await deps.pool.query(
          `update public.messages set read_at = now()
           where conversation_id = $1 and sender_id <> $2 and read_at is null`,
          [conversation.id, req.auth!.userId],
        )
      }
      res.status(204).end()
    },
  )

  // Notifications --------------------------------------------------------------------------------

  route(
    {
      method: 'get',
      path: '/notifications',
      summary: 'In-app notifications (newest first) with unread count',
      tags: ['Notifications'],
      auth: true,
      request: { query: z.object({ limit: z.coerce.number().int().min(1).max(50).default(20) }) },
      responses: { 200: { description: 'Notifications', schema: notificationsResponseSchema } },
    },
    ...member,
    async (req, res) => {
      const { limit } = req.valid!.query as { limit: number }
      const userId = req.auth!.userId
      const [rows, unread] = await Promise.all([
        deps.pool.query(
          `select id, type, payload, read_at, created_at from public.notifications
           where user_id = $1 order by created_at desc limit $2`,
          [userId, limit],
        ),
        deps.pool.query<{ count: string }>(
          `select count(*) from public.notifications where user_id = $1 and read_at is null`,
          [userId],
        ),
      ])
      res.json({
        notifications: rows.rows.map((row) => ({
          id: row.id,
          type: row.type,
          payload: row.payload,
          readAt: iso(row.read_at),
          createdAt: iso(row.created_at),
        })),
        unreadCount: Number(unread.rows[0]?.count ?? 0),
      })
    },
  )

  route(
    {
      method: 'post',
      path: '/notifications/read',
      summary: 'Mark notifications as read (all when no ids are given)',
      tags: ['Notifications'],
      auth: true,
      request: { body: readSchema },
      responses: { 204: { description: 'Marked' } },
    },
    ...member,
    async (req, res) => {
      const { messageIds } = validated(req, 'body', readSchema)
      if (messageIds?.length) {
        await deps.pool.query(
          `update public.notifications set read_at = now() where user_id = $1 and read_at is null and id = any($2::uuid[])`,
          [req.auth!.userId, messageIds],
        )
      } else {
        await deps.pool.query(`update public.notifications set read_at = now() where user_id = $1 and read_at is null`, [
          req.auth!.userId,
        ])
      }
      res.status(204).end()
    },
  )

  route(
    {
      method: 'get',
      path: '/notifications/preferences',
      summary: 'Notification channel preferences (in-app + email per event)',
      tags: ['Notifications'],
      auth: true,
      responses: { 200: { description: 'Preferences', schema: notificationPreferencesSchema } },
    },
    ...member,
    async (req, res) => {
      const { rows } = await deps.pool.query<{ event_type: string; in_app: boolean; email: boolean }>(
        `select event_type, in_app, email from public.notification_preferences where user_id = $1`,
        [req.auth!.userId],
      )
      const stored = new Map(rows.map((row) => [row.event_type, row]))
      res.json({
        preferences: defaultNotificationPreferences().map((pref) => {
          const row = stored.get(pref.eventType)
          return row ? { eventType: row.event_type, inApp: row.in_app, email: row.email } : pref
        }),
      })
    },
  )

  route(
    {
      method: 'put',
      path: '/notifications/preferences',
      summary: 'Save notification preferences',
      tags: ['Notifications'],
      auth: true,
      request: { body: updateNotificationPreferencesSchema },
      responses: { 200: { description: 'Preferences', schema: notificationPreferencesSchema } },
    },
    ...member,
    async (req, res) => {
      const { preferences } = validated(req, 'body', updateNotificationPreferencesSchema)
      const client = await deps.pool.connect()
      try {
        await client.query('begin')
        for (const pref of preferences) {
          if (!notificationEvents.includes(pref.eventType)) continue
          await client.query(
            `insert into public.notification_preferences (user_id, event_type, in_app, email)
             values ($1,$2,$3,$4)
             on conflict (user_id, event_type) do update set in_app = excluded.in_app, email = excluded.email`,
            [req.auth!.userId, pref.eventType, pref.inApp, pref.email],
          )
        }
        await client.query('commit')
      } catch (err) {
        await client.query('rollback').catch(() => {})
        throw err
      } finally {
        client.release()
      }
      res.json({ preferences })
    },
  )

  return router
}
