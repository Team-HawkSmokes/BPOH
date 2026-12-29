import Link from 'next/link'
import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { ArrowLeft, ExternalLink, Globe2, MapPin, ShieldCheck, Star, Users } from 'lucide-react'
import type { JobSummary } from '@remotebpo/shared'
import { PublicLayout } from '@/components/layout/PublicLayout'
import { Badge, VerifiedBadge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { CompanyLogo } from '@/components/ui/CompanyLogo'
import { EmptyState } from '@/components/ui/States'
import { JobCard } from '@/components/ui/JobCard'
import { RatingStars } from '@/components/ui/RatingStars'
import { serverApi } from '@/lib/server-api'
import { toJobCard } from '@/lib/job-view'
import { logoUrl } from '@/lib/format'

type CompanyDetail = {
  company: {
    id: string
    name: string
    slug: string
    logoPath: string | null
    description: string | null
    website: string | null
    industries: string[]
    size: string | null
    hqCountry: string | null
    verificationStatus: string
    ratingAvg: number
    ratingCount: number
    openJobs?: number
  }
  jobs: JobSummary[]
  reviews: { average: number | null; count: number; distribution: Record<string, number> }
}

type Review = {
  id: string
  candidateName: string
  rating: number
  comment: string | null
  paymentReliability: number
  training: number
  management: number
  createdAt: string
}

type Params = { params: Promise<{ slug: string }> }

async function loadCompany(slug: string) {
  const result = await serverApi<CompanyDetail>(`companies/${encodeURIComponent(slug)}`)
  return result.ok ? result.data : null
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params
  const data = await loadCompany(slug)
  if (!data) return { title: 'Company not found' }
  return {
    title: `${data.company.name} jobs and reviews`,
    description: data.company.description?.slice(0, 155) ?? `Verified remote BPO roles at ${data.company.name}.`,
  }
}

export default async function CompanyPage({ params }: Params) {
  const { slug } = await params
  const data = await loadCompany(slug)
  if (!data) notFound()
  const reviewsResult = await serverApi<{ reviews: Review[] }>(`companies/${encodeURIComponent(slug)}/reviews?page=1`)
  const reviews = reviewsResult.ok ? reviewsResult.data.reviews : []
  const { company } = data

  return (
    <PublicLayout>
      <div className="page-shell">
        <Link href="/companies" className="small-text" style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
          <ArrowLeft size={15} aria-hidden="true" /> All companies
        </Link>

        <div className="company-hero" style={{ marginTop: 16 }}>
          <CompanyLogo name={company.name} src={logoUrl(company.logoPath)} size="xlarge" />
          <div style={{ flex: 1 }}>
            <h1>
              {company.name} <VerifiedBadge label="Verified employer" />
            </h1>
            <p>{company.description || 'This company has not added a description yet.'}</p>
            <div className="company-facts">
              {company.industries?.length ? (
                <span>
                  <Users size={14} aria-hidden="true" /> {company.industries.join(', ')}
                </span>
              ) : null}
              {company.hqCountry ? (
                <span>
                  <MapPin size={14} aria-hidden="true" /> {company.hqCountry}
                </span>
              ) : null}
              {company.size ? (
                <span>
                  <Users size={14} aria-hidden="true" /> {company.size} employees
                </span>
              ) : null}
              {company.website ? (
                <a href={company.website} target="_blank" rel="noreferrer nofollow" style={{ display: 'inline-flex', gap: 5, alignItems: 'center' }}>
                  <Globe2 size={14} aria-hidden="true" /> Website <ExternalLink size={12} aria-hidden="true" />
                </a>
              ) : null}
            </div>
            <div className="badge-row" style={{ marginTop: 14 }}>
              <Badge tone="verified">
                <ShieldCheck size={12} aria-hidden="true" /> Identity and registration checked
              </Badge>
              <Badge tone="process">{company.openJobs ?? data.jobs.length} open roles</Badge>
            </div>
          </div>
          <div style={{ textAlign: 'right', minWidth: 130 }}>
            <div style={{ fontSize: 34, fontWeight: 700 }}>{data.reviews.average ? data.reviews.average.toFixed(1) : '-'}</div>
            <RatingStars value={data.reviews.average ?? 0} />
            <p className="small-text">
              {data.reviews.count} candidate review{data.reviews.count === 1 ? '' : 's'}
            </p>
          </div>
        </div>

        <section aria-label="Open roles" style={{ marginTop: 32 }}>
          <div className="section-head" style={{ marginTop: 0 }}>
            <div>
              <h2>Open roles</h2>
              <p>Every role below is published by this verified company.</p>
            </div>
            <Button href="/jobs" variant="secondary" size="small">
              All verified jobs
            </Button>
          </div>
          {data.jobs.length === 0 ? (
            <EmptyState
              title="No open roles right now"
              description="Follow this company by creating a profile and saving jobs in this process area."
              action={
                <Button href="/jobs" size="small">
                  Browse jobs
                </Button>
              }
            />
          ) : (
            <div className="job-grid">
              {data.jobs.map((job) => (
                <JobCard key={job.id} job={toJobCard(job)} />
              ))}
            </div>
          )}
        </section>

        <section aria-label="Candidate reviews" style={{ marginTop: 40 }}>
          <div className="section-head" style={{ marginTop: 0 }}>
            <div>
              <h2>Candidate reviews</h2>
              <p>Only candidates hired through RemoteBPO Hub can review a company. Scores are for payment reliability, training and management.</p>
            </div>
          </div>
          {reviews.length === 0 ? (
            <EmptyState
              icon={Star}
              title="No reviews yet"
              description="Reviews appear after candidates complete a role. We never invent ratings."
            />
          ) : (
            <div className="stack">
              {reviews.map((review) => (
                <article key={review.id} className="detail-card">
                  <div className="spread">
                    <div>
                      <b>{review.candidateName}</b>
                      <div className="row" style={{ gap: 10, marginTop: 4 }}>
                        <RatingStars value={review.rating} />
                        <span className="small-text">{review.rating.toFixed(1)} / 5</span>
                      </div>
                    </div>
                    <small className="muted">{new Date(review.createdAt).toLocaleDateString('en-US', { month: 'short', year: 'numeric' })}</small>
                  </div>
                  {review.comment ? <p style={{ marginTop: 12 }}>{review.comment}</p> : null}
                  <div className="badge-row" style={{ marginTop: 12 }}>
                    <Badge>Pay {review.paymentReliability}/5</Badge>
                    <Badge>Training {review.training}/5</Badge>
                    <Badge>Management {review.management}/5</Badge>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </PublicLayout>
  )
}
