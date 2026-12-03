import type { ReactNode } from 'react'
import type { UserRole } from '@remotebpo/shared'
import { WorkspaceLayout } from '@/components/layout/WorkspaceLayout'
import type { BadgeCounts } from '@/components/layout/SideNav'
import { requireUser as loadUser } from '@/lib/server-api'
import { serverApi } from '@/lib/server-api'

type WorkspacePageProps = {
  role: Extract<UserRole, 'candidate' | 'employer' | 'admin'>
  title: string
  subtitle?: string
  actions?: ReactNode
  badges?: BadgeCounts
  children: ReactNode
}

/**
 * Server wrapper used by every workspace page: verifies the session + role, loads the unread
 * notification count, and renders the shared workspace shell.
 */
export async function WorkspacePage({ role, title, subtitle, actions, badges, children }: WorkspacePageProps) {
  const me = await loadUser(role)
  const notifications = await serverApi<{ unreadCount: number }>('notifications?limit=1')
  const unread = notifications.ok ? notifications.data.unreadCount : 0
  return (
    <WorkspaceLayout
      role={role}
      user={{ name: me.fullName || me.email, subtitle: role === 'admin' ? 'Trust & Safety Admin' : undefined }}
      badges={{ messages: badges?.messages }}
      title={title}
      subtitle={subtitle}
      actions={actions}
      unreadNotifications={unread}
    >
      {children}
    </WorkspaceLayout>
  )
}
