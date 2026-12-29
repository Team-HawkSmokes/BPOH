'use client'

import Link from 'next/link'
import { ArrowRight, Bell, CheckCheck, MessageSquare, ShieldCheck, Sparkles, Star } from 'lucide-react'
import type { UserRole } from '@remotebpo/shared'
import { api, messageOf } from '@/lib/api'
import { useState } from 'react'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { EmptyState, ErrorState } from '@/components/ui/States'
import { useApi } from '@/lib/use-api'
import { formatDate } from '@/lib/date-format'

type Notification = {
  id: string
  type: string
  payload: Record<string, unknown>
  readAt: string | null
  createdAt: string
}

const ICONS: Record<string, typeof Bell> = {
  new_message: MessageSquare,
  new_application: Sparkles,
  status_change: ArrowRight,
  verification_decision: ShieldCheck,
  report_resolved: ShieldCheck,
  new_review: Star,
}

export function NotificationCentre({ role }: { role: Extract<UserRole, 'candidate' | 'employer'> }) {
  const { data, loading, error, reload } = useApi<{ notifications: Notification[]; unreadCount: number }>('notifications?limit=50')
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const base = role === 'candidate' ? '/candidate' : '/employer'

  async function markAll() {
    setBusy(true)
    setActionError(null)
    try {
      await api('notifications/read', { method: 'POST', body: {} })
      reload()
    } catch (err) {
      setActionError(messageOf(err))
    } finally {
      setBusy(false)
    }
  }

  async function markOne(id: string) {
    try {
      await api('notifications/read', { method: 'POST', body: { messageIds: [id] } })
      reload()
    } catch (err) {
      setActionError(messageOf(err))
    }
  }

  if (loading && !data) return <p className="small-text">Loading notifications...</p>
  if (error) {
    return (
      <ErrorState
        title="We could not load notifications"
        description={error}
        action={
          <Button size="small" variant="secondary" onClick={reload}>
            Try again
          </Button>
        }
      />
    )
  }

  const notifications = data?.notifications ?? []
  const unread = data?.unreadCount ?? 0

  return (
    <div className="stack">
      {actionError ? <Alert tone="error" title="Could not update notifications" description={actionError} iconSize={18} /> : null}
      <div className="spread">
        <p className="small-text">
          {unread === 0 ? 'You are all caught up.' : `${unread} unread notification${unread === 1 ? '' : 's'}.`}
        </p>
        <Button variant="secondary" size="small" onClick={markAll} disabled={busy || unread === 0}>
          <CheckCheck size={15} aria-hidden="true" /> Mark all read
        </Button>
      </div>

      {notifications.length === 0 ? (
        <EmptyState
          icon={Bell}
          title="No notifications yet"
          description="Application updates, messages and verification decisions appear here."
        />
      ) : (
        <div className="panel">
          <ul className="notification-list">
            {notifications.map((notification) => {
              const Icon = ICONS[notification.type] ?? Bell
              const view = notificationView(notification, base)
              return (
                <li key={notification.id} className={notification.readAt ? undefined : 'unread'}>
                  <span className="notification-icon" aria-hidden="true">
                    <Icon size={17} />
                  </span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <b>{view.title}</b>
                    <p className="small-text">{view.body}</p>
                    <small className="muted">{formatDate(notification.createdAt)}</small>
                  </div>
                  {view.href ? (
                    <Link href={view.href} className="btn secondary small" onClick={() => void markOne(notification.id)}>
                      Open
                    </Link>
                  ) : (
                    <Button variant="ghost" size="small" onClick={() => void markOne(notification.id)}>
                      Mark read
                    </Button>
                  )}
                </li>
              )
            })}
          </ul>
        </div>
      )}

      <p className="small-text">
        Email channels are separate. Manage them in{' '}
        <Link href={`${base}/settings`}>notification settings</Link>.
      </p>
    </div>
  )
}

function notificationView(notification: Notification, base: string): { title: string; body: string; href?: string } {
  const p = notification.payload ?? {}
  const text = (key: string, fallback = '') => (typeof p[key] === 'string' ? (p[key] as string) : fallback)
  const id = (key: string) => (typeof p[key] === 'string' ? (p[key] as string) : undefined)

  switch (notification.type) {
    case 'new_application':
      return {
        title: `New application for ${text('jobTitle', 'your role')}`,
        body: `${text('candidateName', 'A candidate')} applied${p.compatibility !== undefined ? ` with a ${p.compatibility}% match` : ''}.`,
        href: id('applicationId') ? `${base}/applicants/${id('applicationId')}` : undefined,
      }
    case 'status_change': {
      const applicationId = id('applicationId')
      const status = text('status', 'updated')
      return {
        title: `Application ${status.replace(/_/g, ' ')}`,
        body: `${text('jobTitle', 'Your application')}${text('companyName') ? ` at ${text('companyName')}` : ''}.`,
        href: applicationId ? `${base}/applications/${applicationId}` : undefined,
      }
    }
    case 'new_message':
      return {
        title: `Message from ${text('senderName', 'someone')}`,
        body: text('preview', text('jobTitle', 'Open the conversation to reply.')),
        href: id('conversationId') ? `${base}/messages?id=${id('conversationId')}` : undefined,
      }
    case 'verification_decision':
      return {
        title: text('decision') === 'approve' ? 'Your company is verified' : 'Verification needs attention',
        body: text('reason', 'Open your company profile to review the decision.'),
        href: `${base}/company`,
      }
    case 'report_resolved':
      return {
        title: `Report update${text('jobTitle') ? `: ${text('jobTitle')}` : ''}`,
        body: text('reason', `Moderation action: ${text('action', 'reviewed')}.`),
        href: id('jobId') ? `${base}/jobs/${id('jobId')}` : undefined,
      }
    case 'new_review':
      return {
        title: 'New review',
        body: `A candidate left a ${text('rating', 'review')} on your company.`,
        href: `${base}/company`,
      }
    default:
      return {
        title: notification.type.replace(/_/g, ' '),
        body: text('message', 'Open the app for the latest update.'),
      }
  }
}
