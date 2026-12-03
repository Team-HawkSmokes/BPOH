import type { ReactNode } from 'react'
import { Footer } from './Footer'
import { Header } from './Header'
import { TrustStrip } from './TrustStrip'

type PublicLayoutProps = {
  children: ReactNode
  /** Renders the trust strip directly under the header (most pages place it inside content instead). */
  trustStrip?: boolean
  reportSlaVerified?: boolean
  footer?: boolean
}

/** Public page shell: skip link, Header, main, optional TrustStrip and Footer. */
export function PublicLayout({ children, trustStrip = false, reportSlaVerified, footer = true }: PublicLayoutProps) {
  return (
    <>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <Header />
      {trustStrip ? <TrustStrip reportSlaVerified={reportSlaVerified} /> : null}
      <main id="main" tabIndex={-1}>
        {children}
      </main>
      {footer ? <Footer /> : null}
    </>
  )
}
