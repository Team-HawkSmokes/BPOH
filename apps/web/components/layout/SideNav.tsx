'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import type { UserRole } from '@remotebpo/shared'
import { Avatar } from '@/components/ui/Avatar'
import { Logo } from '@/components/ui/Logo'
import { cn } from '@/lib/cn'
import { SETTINGS_LINK, SIDE_NAV, isActive } from './nav-config'

export type WorkspaceUser = {
  name: string
  /** Subtitle under the name, e.g. "Trust & Safety Admin"; defaults to the role. */
  subtitle?: string
  avatarUrl?: string | null
}

export type BadgeCounts = { messages?: number }

type SideNavProps = {
  role: UserRole
  user: WorkspaceUser
  badges?: BadgeCounts
}

/** 240px workspace side navigation; admin variant uses the ink background (export: SideNav). */
export function SideNav({ role, user, badges = {} }: SideNavProps) {
  const pathname = usePathname()
  const settings = SETTINGS_LINK[role]
  return (
    <aside className={cn('side-nav', role === 'admin' && 'admin-nav')} aria-label={`${role} workspace`}>
      <Logo />
      <small>{role} workspace</small>
      <nav aria-label="Workspace">
        <ul>
          {SIDE_NAV[role].map((item) => {
            const Icon = item.icon
            const count = item.badgeKey ? badges[item.badgeKey] : undefined
            return (
              <li key={item.href}>
                <Link href={item.href} aria-current={isActive(pathname, item.href) ? 'page' : undefined}>
                  <Icon size={19} aria-hidden="true" />
                  {item.label}
                  {count ? (
                    <i>
                      {count}
                      <span className="sr-only"> unread</span>
                    </i>
                  ) : null}
                </Link>
              </li>
            )
          })}
        </ul>
      </nav>
      <div className="side-bottom">
        {settings ? (
          <Link href={settings.href} aria-current={isActive(pathname, settings.href) ? 'page' : undefined}>
            <settings.icon aria-hidden="true" /> {settings.label}
          </Link>
        ) : null}
        <div className="user-row">
          <Avatar name={user.name} src={user.avatarUrl} />
          <span>
            <b>{user.name}</b>
            <small>{user.subtitle ?? role}</small>
          </span>
        </div>
      </div>
    </aside>
  )
}
