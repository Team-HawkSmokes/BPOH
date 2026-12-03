'use client'

import { usePathname } from 'next/navigation'
import { useEffect, useState, type ReactNode } from 'react'
import { Menu } from 'lucide-react'
import type { UserRole } from '@remotebpo/shared'
import { IconButton } from '@/components/ui/IconButton'
import { Drawer } from '@/components/ui/Modal'
import { MobileTabs } from './MobileTabs'
import { SideNav, type BadgeCounts, type WorkspaceUser } from './SideNav'
import { WorkspaceHeader } from './WorkspaceHeader'

type WorkspaceLayoutProps = {
  role: UserRole
  user: WorkspaceUser
  badges?: BadgeCounts
  title: string
  subtitle?: string
  actions?: ReactNode
  unreadNotifications?: number
  children: ReactNode
}

/**
 * Workspace shell: fixed 240px SideNav + main with WorkspaceHeader.
 * Below 900px the side nav hides; candidate/employer get bottom MobileTabs, admin gets a drawer menu.
 */
export function WorkspaceLayout({
  role,
  user,
  badges,
  title,
  subtitle,
  actions,
  unreadNotifications,
  children,
}: WorkspaceLayoutProps) {
  const [menuOpen, setMenuOpen] = useState(false)
  const pathname = usePathname()
  useEffect(() => setMenuOpen(false), [pathname])

  const menuButton =
    role === 'admin' ? (
      <IconButton
        className="workspace-menu-button"
        appearance="outlined"
        label="Open navigation menu"
        aria-expanded={menuOpen}
        icon={<Menu aria-hidden="true" />}
        onClick={() => setMenuOpen(true)}
      />
    ) : undefined

  return (
    <div className="workspace">
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <SideNav role={role} user={user} badges={badges} />
      <main id="main" className="workspace-main" tabIndex={-1}>
        <WorkspaceHeader
          role={role}
          title={title}
          subtitle={subtitle}
          actions={actions}
          unreadNotifications={unreadNotifications}
          leading={menuButton}
        />
        {children}
      </main>
      <MobileTabs role={role} badges={badges} />
      {role === 'admin' ? (
        <Drawer open={menuOpen} onClose={() => setMenuOpen(false)} label="Admin navigation" side="left">
          <SideNav role={role} user={user} badges={badges} />
        </Drawer>
      ) : null}
    </div>
  )
}
