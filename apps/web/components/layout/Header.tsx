'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'
import { Menu, X } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { IconButton } from '@/components/ui/IconButton'
import { Logo } from '@/components/ui/Logo'
import { AUTH_LINKS, PUBLIC_NAV, isActive } from './nav-config'

/** Public site header: 72px desktop, 64px mobile with a collapsible menu (export: Header). */
export function Header() {
  const pathname = usePathname()
  const [open, setOpen] = useState(false)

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
            <Button href={AUTH_LINKS.signIn} variant="ghost">
              Sign in
            </Button>
            <Button href={AUTH_LINKS.register} variant="primary">
              Create account
            </Button>
          </div>
        </nav>
        <div className="header-actions">
          <Button href={AUTH_LINKS.signIn} variant="ghost" className="desktop-only">
            Sign in
          </Button>
          <Button href={AUTH_LINKS.register} variant="primary" className="desktop-only">
            Create account
          </Button>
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
