import Link from 'next/link'
import { ArrowRight, CheckCircle2, Clock3, ShieldCheck } from 'lucide-react'

type TrustStripProps = {
  /** Omit this repeated proof when it is already visible in a page hero. */
  showNoApplicationFees?: boolean
  /**
   * Show "Reports reviewed within 24h" only when the reports SLA is actually being met
   * (BUILD_SPEC §7: the claim must be true or removed). Computed from report data from Phase 10.
   */
  reportSlaVerified?: boolean
}

/** Dark trust band under the home hero (export: TrustStrip). */
export function TrustStrip({ reportSlaVerified = false, showNoApplicationFees = true }: TrustStripProps) {
  return (
    <section className="trust-strip" aria-label="Trust and safety">
      <div>
        <ShieldCheck size={20} aria-hidden="true" />
        <b>Verified employers only</b>
      </div>
      <span>Identity, registration, and hiring domain reviewed before posting</span>
      {showNoApplicationFees ? (
        <div className="trust-strip-proof">
          <CheckCircle2 size={16} aria-hidden="true" /> No application fees
        </div>
      ) : null}
      {reportSlaVerified ? (
        <div className="trust-strip-proof">
          <Clock3 size={16} aria-hidden="true" /> Reports reviewed within 24h
        </div>
      ) : null}
      <Link href="/safety">
        How verification works <ArrowRight size={15} aria-hidden="true" />
      </Link>
    </section>
  )
}
