import type { NotificationEvent } from '@remotebpo/shared'
import { notificationTemplate } from '../email/templates'
import { sendInBackground } from '../email/mailer'
import type { FeatureDeps } from './context'

export type NotificationEmail = {
  heading: string
  body: string
  url: string
  actionLabel: string
  footnote?: string
}

/**
 * Delivers an in-app notification (respecting the user's preferences) and, when an email body is
 * supplied, a transactional email. Email failures never affect the triggering request.
 */
export async function notifyUser(
  deps: FeatureDeps,
  input: {
    userId: string
    type: NotificationEvent
    payload: Record<string, unknown>
    email?: NotificationEmail
  },
): Promise<void> {
  const { rows } = await deps.pool.query<{ in_app: boolean; email: boolean }>(
    `select in_app, email from public.notification_preferences where user_id = $1 and event_type = $2`,
    [input.userId, input.type],
  )
  const pref = rows[0] ?? { in_app: true, email: true }
  if (pref.in_app) {
    await deps.pool.query(
      `insert into public.notifications (user_id, type, payload) values ($1,$2,$3::jsonb)`,
      [input.userId, input.type, JSON.stringify(input.payload)],
    )
  }
  if (pref.email && input.email) {
    const { rows: account } = await deps.pool.query<{ email: string; full_name: string }>(
      `select u.email, p.full_name from public.profiles p join auth.users u on u.id = p.id where p.id = $1`,
      [input.userId],
    )
    const recipient = account[0]
    if (recipient?.email) {
      sendInBackground(
        deps.mailer,
        deps.logger,
        recipient.email,
        notificationTemplate({
          fullName: recipient.full_name || 'there',
          heading: input.email.heading,
          body: input.email.body,
          url: input.email.url,
          actionLabel: input.email.actionLabel,
          footnote: input.email.footnote,
        }),
      )
    }
  }
}

/** Notifies every hiring-team member of a company (optionally limited to some member roles). */
export async function notifyCompany(
  deps: FeatureDeps,
  companyId: string,
  roles: string[],
  input: { type: NotificationEvent; payload: Record<string, unknown>; email?: NotificationEmail },
): Promise<void> {
  const { rows } = await deps.pool.query<{ user_id: string }>(
    `select user_id from public.company_members where company_id = $1 and member_role = any($2::public.member_role[])`,
    [companyId, roles],
  )
  await Promise.all(rows.map((row) => notifyUser(deps, { userId: row.user_id, ...input })))
}
