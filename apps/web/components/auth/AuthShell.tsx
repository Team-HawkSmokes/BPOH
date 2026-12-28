import { Logo } from '@/components/ui/Logo'
import type { ReactNode } from 'react'
import { CheckCircle2, ShieldCheck } from 'lucide-react'

type AuthShellProps = {
  title: string
  subtitle?: string
  asideTitle: ReactNode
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
        <div className="auth-aside-content">
          <Logo />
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
        </div>
      </aside>
      <main id="main" className="auth-main">
        <div className="auth-card">
          <div className="auth-mobile-brand"><Logo /></div>
          <h2>{title}</h2>
          {subtitle ? <p>{subtitle}</p> : null}
          {children}
          {footer ? <div className="auth-alt">{footer}</div> : null}
        </div>
      </main>
    </div>
  )
}
