'use client'

import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { Menu, X } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { IconButton } from '@/components/ui/IconButton'
import { api } from '@/lib/api'
import { Logo } from '@/components/ui/Logo'
import { AUTH_LINKS, PUBLIC_NAV, isActive } from './nav-config'

/** The signed-in user, as the server rendered the page (null for guests). */
export type HeaderSession = { homePath: string } | null

type HeaderProps = { session?: HeaderSession }

/**
 * Public site header: 72px desktop, 64px mobile with a collapsible menu (export: Header). Guests see
 * "Sign in" / "Create account"; signed-in users see a link to their workspace and "Sign out".
 */
export function Header({ session = null }: HeaderProps) {
  const pathname = usePathname()
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [signingOut, setSigningOut] = useState(false)

  async function signOut() {
    setSigningOut(true)
    try {
      await api('auth/logout', { method: 'POST' })
    } catch {
      // The proxy clears the session cookies even when the API rejects the call (already signed out).
    }
    setSigningOut(false)
    router.refresh()
  }

  const actions = (className?: string) =>
    session ? (
      <>
        <Button href={session.homePath} variant="ghost" className={className}>
          Dashboard
        </Button>
        <Button variant="primary" className={className} onClick={signOut} disabled={signingOut}>
          Sign out
        </Button>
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
