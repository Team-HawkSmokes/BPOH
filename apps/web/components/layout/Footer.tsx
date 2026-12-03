import Link from 'next/link'
import { Logo } from '@/components/ui/Logo'
import { FOOTER_COLUMNS } from './nav-config'

/** Site footer (export: Footer). */
export function Footer() {
  const year = new Date().getFullYear()
  return (
    <footer className="site-footer">
      <div className="footer-grid">
        <div>
          <Logo />
          <p>Verified remote BPO opportunities for a global workforce.</p>
        </div>
        {FOOTER_COLUMNS.map((col) => (
          <nav key={col.title} aria-label={col.title}>
            <h2>{col.title}</h2>
            <ul>
              {col.links.map((link) => (
                <li key={link.href}>
                  <Link href={link.href}>{link.label}</Link>
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </div>
      <div className="footer-bottom">
        <span>© {year} RemoteBPO Hub</span>
        <span>
          <Link href="/terms">Terms</Link> · <Link href="/privacy">Privacy</Link>
        </span>
      </div>
    </footer>
  )
}
