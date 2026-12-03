'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import type { UserRole } from '@remotebpo/shared'
import { MOBILE_TABS, isActive } from './nav-config'
import type { BadgeCounts } from './SideNav'

/** Fixed bottom tab bar below 900px for candidate and employer workspaces (export: MobileTabs). */
export function MobileTabs({ role, badges = {} }: { role: UserRole; badges?: BadgeCounts }) {
  const pathname = usePathname()
  const tabs = MOBILE_TABS[role]
  if (!tabs) return null
  return (
    <nav className="mobile-tabs" aria-label="Workspace tabs">
      {tabs.map((tab) => {
        const Icon = tab.icon
        const count = tab.badgeKey ? badges[tab.badgeKey] : undefined
        return (
          <Link key={tab.href} href={tab.href} aria-current={isActive(pathname, tab.href) ? 'page' : undefined}>
            <Icon size={20} aria-hidden="true" />
            <span>
              {tab.label}
              {count ? <span className="sr-only"> ({count} unread)</span> : null}
            </span>
          </Link>
        )
      })}
    </nav>
  )
}
