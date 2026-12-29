'use client'

import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { Menu, X } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { IconButton } from '@/components/ui/IconButton'
import { api, ApiError, messageOf } from '@/lib/api'
import { Logo } from '@/components/ui/Logo'
import { AUTH_LINKS, PUBLIC_NAV, isActive } from './nav-config'

/** The signed-in user, as the server rendered the page (null for guests). */
export type HeaderSession = { homePath: string } | null

type HeaderProps = {
  session?: HeaderSession
  /** The account check failed (API busy or down), so it is unknown whether the visitor is signed in. */
  accountUnavailable?: boolean
}

/**
 * Public site header: 72px desktop, 64px mobile with a collapsible menu (export: Header). Guests see
 * "Sign in" / "Create account"; signed-in users see a link to their workspace and "Sign out". When the
 * account could not be checked, it offers a retry instead of presenting the visitor as a guest.
 */
export function Header({ session = null, accountUnavailable = false }: HeaderProps) {
  const pathname = usePathname()
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const [signOutError, setSignOutError] = useState('')

  async function signOut() {
    setSigningOut(true)
    setSignOutError('')
    try {
      await api('auth/logout', { method: 'POST' })
    } catch (error) {
      // 401: already signed out, and the proxy has cleared the cookies. Anything else: still signed in.
      if (!(error instanceof ApiError && error.status === 401)) setSignOutError(messageOf(error))
    }
    setSigningOut(false)
    router.refresh()
  }

  const actions = (className?: string) =>
    accountUnavailable ? (
      <Button variant="ghost" className={className} onClick={() => router.refresh()}>
        Retry account
      </Button>
    ) : session ? (
      <>
        <Button href={session.homePath} variant="ghost" className={className}>
          Dashboard
        </Button>
        <Button variant="primary" className={className} onClick={signOut} disabled={signingOut}>
          Sign out
        </Button>
        {signOutError ? (
          <small role="alert" className={className}>
            {signOutError}
          </small>
        ) : null}
      </>
    ) : (
      <>
        <Button href={AUTH_LINKS.signIn} variant="ghost" className={className}>
          Sign in
        </Button>
        <Button href={AUTH_LINKS.register} variant="primary" className={className}>
          Create account
        </Button>
      </>
    )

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
          <div className="nav-mobile-actions">{actions()}</div>
        </nav>
        <div className="header-actions">
          {actions('desktop-only')}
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
