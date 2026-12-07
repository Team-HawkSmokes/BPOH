import Link from 'next/link'
import type { Metadata } from 'next'
import {
  ArrowRight,
  BadgeCheck,
  BriefcaseBusiness,
  CheckCircle2,
  ShieldCheck,
  Sparkles,
  UserRoundCheck,
} from 'lucide-react'
import type { JobSummary, PublicStats } from '@remotebpo/shared'
import { PublicLayout } from '@/components/layout/PublicLayout'
import { TrustStrip } from '@/components/layout/TrustStrip'
import { Button } from '@/components/ui/Button'
import { JobCard } from '@/components/ui/JobCard'
import { CompanyCard } from '@/components/ui/CompanyCard'
import { serverApi } from '@/lib/server-api'
import { toJobCard } from '@/lib/job-view'

export const metadata: Metadata = {
  // The root layout's title template does not apply to its own segment, so the home title is absolute.
  title: { absolute: 'Verified remote BPO jobs | RemoteBPO Hub' },
  description:
    'Find verified remote BPO roles and see the language, shift, tools and workspace requirements before you apply. No fees, ever.',
}

type CompanyRow = {
  id: string
  name: string
  slug: string
  industries: string[]
  ratingAvg: number
  ratingCount: number
  openJobs?: number
}

export default async function HomePage() {
  const [statsResult, jobsResult, companiesResult] = await Promise.all([
    serverApi<PublicStats>('public/stats'),
    serverApi<{ jobs: JobSummary[] }>('jobs?pageSize=6&sort=newest'),
    serverApi<{ companies: CompanyRow[] }>('companies'),
  ])
  const stats = statsResult.ok ? statsResult.data : null
  const jobs = jobsResult.ok ? jobsResult.data.jobs : []
  const companies = companiesResult.ok ? companiesResult.data.companies.slice(0, 3) : []

  return (
    <PublicLayout>
      <section className="hero">
        <div className="hero-inner">
          <div className="hero-copy">
            <span className="eyebrow" style={{ color: 'var(--color-lime)' }}>
              <BadgeCheck size={14} aria-hidden="true" /> Verified employers only
            </span>
            <h1>
              Remote BPO work you can <em>actually trust</em>.
            </h1>
            <p>
              Every company is identity and registration checked before a role goes live. See the real language, shift,
              tools and workspace requirements, then apply with a profile that proves what you can do.
            </p>
            <div className="hero-actions">
              <Button href="/jobs">
                Browse verified jobs <ArrowRight size={17} aria-hidden="true" />
              </Button>
              <Button href="/register" variant="secondary">
                Create a free profile
              </Button>
            </div>
            <div className="hero-proof">
              <span>
                <CheckCircle2 size={15} aria-hidden="true" /> No application fees
              </span>
              <span>
                <ShieldCheck size={15} aria-hidden="true" /> Human-reviewed employers
              </span>
              <span>
                <Sparkles size={15} aria-hidden="true" /> Language, shift and tools match
              </span>
            </div>
          </div>
          <aside className="hero-panel" aria-label="Marketplace activity">
            <h2>Marketplace right now</h2>
            <div className="hero-stat">
              <b>{stats ? stats.liveJobs.toLocaleString('en-US') : '-'}</b>
              <span>live verified roles</span>
            </div>
            <div className="hero-stat">
              <b>{stats ? stats.verifiedCompanies.toLocaleString('en-US') : '-'}</b>
              <span>verified companies</span>
            </div>
            <div className="hero-stat">
              <b>{stats?.candidateTrustScore != null ? `${stats.candidateTrustScore}%` : '-'}</b>
              <span>average employer rating from candidates</span>
            </div>
            <Link
              href="/safety"
              style={{ color: 'var(--color-lime)', fontWeight: 700, fontSize: 13, display: 'inline-flex', gap: 6, alignItems: 'center' }}
            >
              How verification works <ArrowRight size={14} aria-hidden="true" />
            </Link>
          </aside>
        </div>
      </section>
      <TrustStrip reportSlaVerified={false} />

      <div className="home-section">
        <div className="section-head">
          <div>
            <span className="eyebrow">Fresh roles</span>
            <h2>Latest verified jobs</h2>
            <p>Requirements are listed up front, so you only apply where you genuinely fit.</p>
          </div>
          <Button href="/jobs" variant="secondary" size="small">
            View all jobs <ArrowRight size={15} aria-hidden="true" />
          </Button>
        </div>
        {jobs.length > 0 ? (
          <div className="job-grid">
            {jobs.map((job) => (
              <JobCard key={job.id} job={toJobCard(job)} />
            ))}
          </div>
        ) : (
          <div className="state-card empty">
            <BriefcaseBusiness aria-hidden="true" />
            <b>New verified roles are on the way</b>
            <p>Create a profile and we will alert you as soon as a company is approved.</p>
            <Button href="/register" size="small">
              Create a profile
            </Button>
          </div>
        )}
      </div>

      <div className="home-section">
        <div className="section-head">
          <div>
            <span className="eyebrow">Why it works</span>
            <h2>Built around the things that decide whether a remote job is real</h2>
          </div>
        </div>
        <div className="steps-grid">
          <article className="step-card">
            <div className="step-number">1</div>
            <h3>Employers prove who they are</h3>
            <p>
              Business registration, hiring domain and identity are reviewed by a human. Risk signals such as free email
              domains or duplicate companies are shown to reviewers.
            </p>
          </article>
          <article className="step-card">
            <div className="step-number">2</div>
            <h3>Requirements are concrete</h3>
            <p>
              Every listing states the language level, shift and timezone, tools, typing speed and remote workspace
              requirements before you spend time applying.
            </p>
          </article>
          <article className="step-card">
            <div className="step-number">3</div>
            <h3>Your proof travels with you</h3>
            <p>
              A two-minute typing test and a complete profile unlock match scores. Applications snapshot your profile, so
              employers see exactly what you submitted.
            </p>
          </article>
        </div>
      </div>

      {companies.length > 0 ? (
        <div className="home-section">
          <div className="section-head">
            <div>
              <span className="eyebrow">Hiring now</span>
              <h2>Verified companies</h2>
              <p>Ratings come from candidates who were hired through RemoteBPO Hub.</p>
            </div>
            <Button href="/companies" variant="secondary" size="small">
              All companies <ArrowRight size={15} aria-hidden="true" />
            </Button>
          </div>
          <div className="company-grid">
            {companies.map((company) => (
              <CompanyCard
                key={company.id}
                company={{
                  href: `/companies/${company.slug}`,
                  name: company.name,
                  verified: true,
                  industry: company.industries?.[0] ?? 'BPO services',
                  rating: company.ratingCount > 0 ? company.ratingAvg : undefined,
                  openRoles: company.openJobs ?? 0,
                }}
              />
            ))}
          </div>
        </div>
      ) : null}

      <div className="home-section">
        <div className="cta-band">
          <div>
            <h2>Your next remote role should not require a leap of faith.</h2>
            <p>
              Create a free profile, take the typing test and see which verified roles match your language, schedule and
              tools.
            </p>
          </div>
          <div className="row">
            <Button href="/register">
              Get started free <UserRoundCheck size={17} aria-hidden="true" />
            </Button>
            <Button href="/for-employers" variant="secondary">
              I am hiring
            </Button>
          </div>
        </div>
      </div>
    </PublicLayout>
  )
}
