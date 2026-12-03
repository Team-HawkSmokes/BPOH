import Link from 'next/link'
import { ChevronRight, ShieldCheck } from 'lucide-react'
import { CompanyLogo } from './CompanyLogo'
import { RatingStars } from './RatingStars'

export type CompanyCardData = {
  href: string
  name: string
  logoUrl?: string | null
  verified: boolean
  /** e.g. "Customer support" */
  industry: string
  /** Average rating; omitted when the company has no reviews yet. */
  rating?: number
  openRoles: number
}

/** Company card; the whole card is one link (export: .company-card). */
export function CompanyCard({ company }: { company: CompanyCardData }) {
  return (
    <Link className="company-card" href={company.href}>
      <CompanyLogo name={company.name} src={company.logoUrl} size="large" />
      <div>
        <h3>
          {company.name}
          {company.verified ? (
            <>
              <ShieldCheck size={16} aria-hidden="true" />
              <span className="sr-only">(verified employer)</span>
            </>
          ) : null}
        </h3>
        <p>{company.industry}</p>
        <span className="company-meta">
          {company.rating !== undefined ? (
            <>
              <RatingStars value={company.rating} /> ·{' '}
            </>
          ) : null}
          {company.openRoles} open {company.openRoles === 1 ? 'role' : 'roles'}
        </span>
      </div>
      <ChevronRight aria-hidden="true" />
    </Link>
  )
}
