import type { ReactNode } from 'react'
import { Bell } from 'lucide-react'
import type { UserRole } from '@remotebpo/shared'
import { IconLink } from '@/components/ui/IconButton'
import { NOTIFICATIONS_HREF } from './nav-config'

type WorkspaceHeaderProps = {
  role: UserRole
  title: string
  subtitle?: string
  /** Primary page action(s), e.g. "Post a job". */
  actions?: ReactNode
  unreadNotifications?: number
  /** Rendered before the title (admin mobile menu button). */
  leading?: ReactNode
}

/** Page title row inside a workspace with the notifications bell (export: WorkspaceHeader). */
export function WorkspaceHeader({ role, title, subtitle, actions, unreadNotifications, leading }: WorkspaceHeaderProps) {
  const notificationsHref = NOTIFICATIONS_HREF[role]
  return (
    <div className="workspace-head">
      <div>
        {leading}
        <div>
          <h1>{title}</h1>
          {subtitle ? <p>{subtitle}</p> : null}
        </div>
      </div>
      <div className="workspace-actions">
        {notificationsHref ? (
          <IconLink
            href={notificationsHref}
            label="Notifications"
            count={unreadNotifications}
            appearance="outlined"
            icon={<Bell aria-hidden="true" />}
          />
        ) : null}
        {actions}
      </div>
    </div>
  )
}
