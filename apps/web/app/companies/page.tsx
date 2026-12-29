import type { Metadata } from 'next'
import { Search } from 'lucide-react'
import { PublicLayout } from '@/components/layout/PublicLayout'
import { Button } from '@/components/ui/Button'
import { CompanyCard } from '@/components/ui/CompanyCard'
import { EmptyState } from '@/components/ui/States'
import { serverApi } from '@/lib/server-api'
import { logoUrl } from '@/lib/format'

export const metadata: Metadata = {
  title: 'Verified companies',
  description: 'Browse companies verified by RemoteBPO Hub, with candidate ratings and open remote roles.',
}

type CompanyRow = {
  id: string
  name: string
  slug: string
  logoPath: string | null
  industries: string[]
  ratingAvg: number
  ratingCount: number
  openJobs?: number
}

export default async function CompaniesPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q } = await searchParams
  const result = await serverApi<{ companies: CompanyRow[] }>(`companies${q ? `?q=${encodeURIComponent(q)}` : ''}`)
  const companies = result.ok ? result.data.companies : []

  return (
    <PublicLayout>
      <div className="page-shell">
        <div className="section-head" style={{ marginTop: 0 }}>
          <div>
            <span className="eyebrow">Employers</span>
            <h1 style={{ fontSize: 30 }}>Verified companies</h1>
            <p>Only companies that passed identity, registration and domain review are listed.</p>
          </div>
        </div>
        <form className="listing-search" role="search" action="/companies">
          <Search size={20} aria-hidden="true" />
          <label htmlFor="company-search" className="sr-only">
            Search companies
          </label>
          <input id="company-search" name="q" type="search" defaultValue={q ?? ''} placeholder="Search by company name" />
          <Button type="submit" size="small">
            Search
          </Button>
        </form>
        {companies.length === 0 ? (
          <div style={{ marginTop: 24 }}>
            <EmptyState
              title="No companies match that search"
              description="Try a different name, or browse all verified jobs."
              action={
                <Button href="/jobs" size="small" variant="secondary">
                  Browse jobs
                </Button>
              }
            />
          </div>
        ) : (
          <div className="company-grid">
            {companies.map((company) => (
              <CompanyCard
                key={company.id}
                company={{
                  href: `/companies/${company.slug}`,
                  name: company.name,
                  logoUrl: logoUrl(company.logoPath),
                  verified: true,
                  industry: company.industries?.[0] ?? 'BPO services',
                  rating: company.ratingCount > 0 ? company.ratingAvg : undefined,
                  openRoles: company.openJobs ?? 0,
                }}
              />
            ))}
          </div>
        )}
      </div>
    </PublicLayout>
  )
}
