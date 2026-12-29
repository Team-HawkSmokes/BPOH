import Link from 'next/link'
import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import {
  ArrowLeft,
  BriefcaseBusiness,
  Building2,
  CalendarClock,
  CheckCircle2,
  Clock3,
  Languages,
  MapPin,
  ShieldCheck,
  Wifi,
} from 'lucide-react'
import type { JobSummary, ScreeningQuestion, WorkspaceRequirements } from '@remotebpo/shared'
import { experienceLevelLabels, processTypeLabels, salaryLabel, workModeLabels } from '@remotebpo/shared'
import { PublicLayout } from '@/components/layout/PublicLayout'
import { Badge, RemoteBadge, VerifiedBadge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { CompanyLogo } from '@/components/ui/CompanyLogo'
import { ProgressRing } from '@/components/ui/ProgressRing'
import { getMe, serverApi } from '@/lib/server-api'
import { languageLabel, shiftText, toJobCard } from '@/lib/job-view'
import { logoUrl } from '@/lib/format'
import { JobCard } from '@/components/ui/JobCard'
import { JobActions } from './JobActions'

type JobDetail = JobSummary & {
  description: string
  responsibilities: string[]
  requirements: string[]
  benefits: string[]
  screeningQuestions: ScreeningQuestion[]
  workspaceRequirements: WorkspaceRequirements
  company: { id: string; name: string; slug: string; verified: boolean; openJobs: number; logoPath?: string | null }
  hasApplied: boolean
  applicationId: string | null
  similar: JobSummary[]
  compatibility?: number
  saved?: boolean
  responseDays?: number | null
  minTypingWpm?: number | null
}

type Params = { params: Promise<{ slug: string }> }

async function loadJob(slug: string) {
  const result = await serverApi<JobDetail>(`jobs/${encodeURIComponent(slug)}`)
  return result.ok ? result.data : null
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params
  const job = await loadJob(slug)
  if (!job) return { title: 'Job not found' }
  return {
    title: `${job.title} at ${job.company.name}`,
    description: job.description.slice(0, 155),
    openGraph: { title: `${job.title} at ${job.company.name}`, description: job.description.slice(0, 155), type: 'website' },
  }
}

export default async function JobDetailPage({ params }: Params) {
  const { slug } = await params
  const [job, me] = await Promise.all([loadJob(slug), getMe()])
  if (!job) notFound()

  const workspace = job.workspaceRequirements ?? {}
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'JobPosting',
    title: job.title,
    description: job.description,
    datePosted: job.publishedAt ?? job.createdAt,
    validThrough: job.expiresAt ?? undefined,
    employmentType: 'FULL_TIME',
    hiringOrganization: { '@type': 'Organization', name: job.company.name },
    jobLocationType: 'TELECOMMUTE',
    applicantLocationRequirements: job.requiredLanguages?.[0] ? undefined : { '@type': 'Country', name: 'Worldwide' },
    baseSalary: job.salaryMin
      ? {
          '@type': 'MonetaryAmount',
          currency: job.currency,
          value: { '@type': 'QuantitativeValue', minValue: job.salaryMin, maxValue: job.salaryMax ?? job.salaryMin, unitText: 'MONTH' },
        }
      : undefined,
    directApply: true,
  }

  return (
    <PublicLayout>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <div className="page-shell">
        <Link href="/jobs" className="small-text" style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
          <ArrowLeft size={15} aria-hidden="true" /> Back to jobs
        </Link>
        <div className="detail-layout">
          <div className="detail-main">
            <article className="job-hero">
              <div className="job-hero-top">
                <CompanyLogo name={job.company.name} src={logoUrl(job.company.logoPath)} size="xlarge" />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="company-line">
                    <Link href={`/companies/${job.company.slug}`}>{job.company.name}</Link>{' '}
                    {job.company.verified ? <VerifiedBadge /> : null}
                  </div>
                  <h1>{job.title}</h1>
                  <div className="badge-row" style={{ marginTop: 10 }}>
                    <Badge tone="process">{processTypeLabels[job.processType]}</Badge>
                    <Badge tone="mode">{workModeLabels[job.workMode]}</Badge>
                    <RemoteBadge />
                    <Badge>{experienceLevelLabels[job.experienceLevel]}</Badge>
                  </div>
                </div>
                {job.compatibility !== undefined ? (
                  <ProgressRing value={job.compatibility} size="md" label={`${job.compatibility}% profile match`} caption="job match" />
                ) : null}
              </div>
              <div className="job-hero-facts">
                <span>
                  <Languages size={15} aria-hidden="true" /> {job.requiredLanguages.map((l) => `${languageLabel(l.code)} ${l.minProficiency}`).join(', ') || 'Language flexible'}
                </span>
                <span>
                  <Clock3 size={15} aria-hidden="true" /> {shiftText(job)}
                </span>
                <span>
                  <BriefcaseBusiness size={15} aria-hidden="true" /> {salaryLabel(job.salaryMin, job.salaryMax, job.currency)}
                </span>
                <span>
                  <MapPin size={15} aria-hidden="true" /> {job.timezone ?? 'Timezone flexible'}
                </span>
                <span>
                  <CalendarClock size={15} aria-hidden="true" /> {job.scheduleType ?? 'Full time'}
                </span>
              </div>
              {job.responseDays != null ? (
                <p className="small-text" style={{ marginTop: 14 }}>
                  <CheckCircle2 size={14} aria-hidden="true" style={{ verticalAlign: -2, color: 'var(--color-green-text)' }} /> Usually
                  responds in {job.responseDays} day{job.responseDays === 1 ? '' : 's'} (based on at least five applications).
                </p>
              ) : null}
            </article>

            <section className="detail-card">
              <h2>About the role</h2>
              <p style={{ whiteSpace: 'pre-line' }}>{job.description || 'The employer has not added a description yet.'}</p>
              {job.responsibilities.length > 0 ? (
                <>
                  <h3>What you will do</h3>
                  <ul>
                    {job.responsibilities.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </>
              ) : null}
              {job.requirements.length > 0 ? (
                <>
                  <h3>What you need</h3>
                  <ul>
                    {job.requirements.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </>
              ) : null}
              {job.benefits.length > 0 ? (
                <>
                  <h3>Benefits</h3>
                  <ul>
                    {job.benefits.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </>
              ) : null}
            </section>

            <section className="detail-card">
              <h2>Tools and setup</h2>
              <h3>Tools you will use</h3>
              <div className="tools big">
                {job.tools.length > 0 ? job.tools.map((tool) => <span key={tool}>{tool}</span>) : <span>Tools confirmed during interview</span>}
              </div>
              <h3>Remote workspace</h3>
              <ul>
                <li>{workspace.minMbps ? `Internet: at least ${workspace.minMbps} Mbps` : 'Internet speed to be confirmed'}</li>
                {workspace.quietSpace ? <li>Quiet, private space for calls</li> : null}
                {workspace.headset ? <li>Noise-cancelling headset</li> : null}
                {workspace.webcam ? <li>Working webcam</li> : null}
                {workspace.powerBackupHours ? <li>Power backup for at least {workspace.powerBackupHours} hours</li> : null}
                {job.minTypingWpm ? <li>Typing: at least {job.minTypingWpm} WPM</li> : null}
              </ul>
            </section>

            {job.company.verified ? (
              <section className="detail-card">
                <h2 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <ShieldCheck size={19} aria-hidden="true" style={{ color: 'var(--color-green-text)' }} /> Verified employer
                </h2>
                <p>
                  {job.company.name} passed identity, business registration and hiring domain checks before this role was published.
                  Verification is reviewed again when a company changes ownership or receives upheld reports.
                </p>
                <div className="row" style={{ marginTop: 12 }}>
                  <Button href={`/companies/${job.company.slug}`} variant="secondary" size="small">
                    <Building2 size={15} aria-hidden="true" /> View company profile
                  </Button>
                  <Button href="/safety" variant="ghost" size="small">
                    How verification works
                  </Button>
                </div>
              </section>
            ) : null}
          </div>

          <aside className="detail-aside">
            <div className="apply-box">
              <h2>Interested in this role?</h2>
              <p>
                Your application includes a snapshot of your profile, resume and typing score. You can track every status change
                in your dashboard.
              </p>
              <JobActions
                jobId={job.id}
                jobTitle={job.title}
                companyName={job.company.name}
                questions={job.screeningQuestions}
                saved={job.saved ?? false}
                hasApplied={job.hasApplied}
                applicationId={job.applicationId}
                candidate={me?.role === 'candidate'}
                loggedIn={Boolean(me)}
                loginHref={`/login?next=${encodeURIComponent(`/jobs/${job.slug}`)}`}
              />
            </div>
            <div className="detail-card">
              <h2 style={{ fontSize: 16 }}>Job facts</h2>
              <div className="dash-list">
                <div className="dash-item">
                  <div>
                    <small>Salary</small>
                    <b>{salaryLabel(job.salaryMin, job.salaryMax, job.currency)}</b>
                  </div>
                </div>
                <div className="dash-item">
                  <div>
                    <small>Shift</small>
                    <b>{shiftText(job)}</b>
                  </div>
                </div>
                <div className="dash-item">
                  <div>
                    <small>Open roles at {job.company.name}</small>
                    <b>{job.company.openJobs}</b>
                  </div>
                </div>
                <div className="dash-item">
                  <div>
                    <small>Work mode</small>
                    <b style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                      <Wifi size={14} aria-hidden="true" /> {workModeLabels[job.workMode]}
                    </b>
                  </div>
                </div>
              </div>
            </div>
          </aside>
        </div>

        {job.similar.length > 0 ? (
          <section aria-label="Similar jobs" style={{ marginTop: 40 }}>
            <div className="section-head">
              <div>
                <span className="eyebrow">Keep looking</span>
                <h2>Similar verified roles</h2>
              </div>
              <Button href="/jobs" variant="secondary" size="small">
                All jobs
              </Button>
            </div>
            <div className="job-grid">
              {job.similar.map((similar) => (
                <JobCard key={similar.id} job={toJobCard(similar)} />
              ))}
            </div>
          </section>
        ) : null}
      </div>
    </PublicLayout>
  )
}
