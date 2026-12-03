import Link from 'next/link'
import type { ReactNode } from 'react'
import { CheckCircle2, ShieldCheck } from 'lucide-react'

type AuthShellProps = {
  title: string
  subtitle?: string
  asideTitle: string
  asideCopy: string
  points?: string[]
  children: ReactNode
  footer?: ReactNode
}

/** Two-column auth layout: dark trust panel + form card. Collapses to a single column on mobile. */
export function AuthShell({ title, subtitle, asideTitle, asideCopy, points = [], children, footer }: AuthShellProps) {
  return (
    <div className="auth-shell">
      <aside className="auth-aside">
        <Link href="/" aria-label="RemoteBPO Hub home" style={{ display: 'inline-flex' }}>
          <span className="logo" style={{ color: '#fff' }}>
            <span className="logo-mark" aria-hidden="true">
              RB
            </span>
            RemoteBPO <b>Hub</b>
          </span>
        </Link>
        <h1>{asideTitle}</h1>
        <p>{asideCopy}</p>
        <ul>
          <li>
            <ShieldCheck size={17} aria-hidden="true" /> Every employer is identity and business verified before posting.
          </li>
          <li>
            <CheckCircle2 size={17} aria-hidden="true" /> No application fees, ever. Report anything that asks for money.
          </li>
          {points.map((point) => (
            <li key={point}>
              <CheckCircle2 size={17} aria-hidden="true" /> {point}
            </li>
          ))}
        </ul>
      </aside>
      <main id="main" className="auth-main">
        <div className="auth-card">
          <h2>{title}</h2>
          {subtitle ? <p>{subtitle}</p> : null}
          {children}
          {footer ? <div className="auth-alt">{footer}</div> : null}
        </div>
      </main>
    </div>
  )
}
