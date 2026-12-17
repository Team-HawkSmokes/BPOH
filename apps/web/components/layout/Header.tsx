'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'
import { Menu, X } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { IconButton } from '@/components/ui/IconButton'
import { Logo } from '@/components/ui/Logo'
import { AUTH_LINKS, PUBLIC_NAV, isActive } from './nav-config'
import type { MeResponse } from '@remotebpo/shared'
import { api, ApiError } from '@/lib/api'
import { LogoutButton } from './LogoutButton'

/** Public site header: 72px desktop, 64px mobile with a collapsible menu (export: Header). */
export function Header() {
  const pathname = usePathname()
  const [open, setOpen] = useState(false)
  const [me, setMe] = useState<MeResponse | null | undefined>(undefined)
  const [accountError, setAccountError] = useState(false)
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    let active = true
    setAccountError(false)
    api<MeResponse>('auth/me').then((user) => { if (active) setMe(user) }).catch((error: unknown) => {
      if (!active) return
      if (error instanceof ApiError && error.status === 401) setMe(null)
      else setAccountError(true)
    })
    return () => { active = false }
  }, [pathname, retry])

  const accountLinks = accountError ? <Button variant="ghost" onClick={() => setRetry((value) => value + 1)}>Retry account</Button>
    : me === undefined ? <span className="small-text" role="status">Checking account…</span>
    : me ? <><Button href={me.homePath}>My dashboard</Button><LogoutButton /></>
    : <><Button href={AUTH_LINKS.signIn} variant="ghost">Sign in</Button><Button href={AUTH_LINKS.register}>Create account</Button></>

  // Close the mobile menu after navigation.
  useEffect(() => setOpen(false), [pathname])

  // Close on Escape while open.
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open])

  return (
    <header className="header">
      <div className="header-inner">
        <Logo />
        <nav id="main-nav" className={open ? 'nav open' : 'nav'} aria-label="Main navigation">
          {PUBLIC_NAV.map((item) => (
            <Link key={item.href} href={item.href} aria-current={isActive(pathname, item.href) ? 'page' : undefined}>
              {item.label}
            </Link>
          ))}
          <div className="nav-mobile-actions">
            {accountLinks}
          </div>
        </nav>
        <div className="header-actions">
          <div className="desktop-only row">{accountLinks}</div>
          <IconButton
            className="mobile-only"
            label={open ? 'Close menu' : 'Open menu'}
            aria-expanded={open}
            aria-controls="main-nav"
            icon={open ? <X aria-hidden="true" /> : <Menu aria-hidden="true" />}
            onClick={() => setOpen(!open)}
          />
        </div>
      </div>
    </header>
  )
}
