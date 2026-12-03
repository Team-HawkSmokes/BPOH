import type { Metadata } from 'next'
import Link from 'next/link'
import { ArrowRight, BriefcaseBusiness, CalendarClock, Send, Sparkles } from 'lucide-react'
import type { JobSummary } from '@remotebpo/shared'
import { WorkspacePage } from '@/components/workspace/WorkspacePage'
import { Button } from '@/components/ui/Button'
import { JobCard } from '@/components/ui/JobCard'
import { MetricCard, PrimaryMetricCard } from '@/components/ui/MetricCard'
import { EmptyState } from '@/components/ui/States'
import { StatusChip } from '@/components/ui/StatusChip'
import { serverApi } from '@/lib/server-api'
import { toJobCard } from '@/lib/job-view'
import type { ApplicationStatus } from '@remotebpo/shared'

export const metadata: Metadata = { title: 'Dashboard' }

type Dashboard = {
  profile: { fullName: string; headline: string; completeness: number; bestTypingWpm: number | null }
  counts: Record<string, number>
  nextInterview: { id: string; status: ApplicationStatus; title: string; company_name: string; applied_at: string } | null
  recommended: Array<JobSummary & { compatibility?: number }>
  bestNextAction: { key: string; title: string; description: string; href: string }
}

export default async function CandidateDashboardPage() {
  const result = await serverApi<Dashboard>('candidate/dashboard')
  const data = result.ok ? result.data : null
  const counts = data?.counts ?? {}

  return (
    <WorkspacePage
      role="candidate"
      title={`Welcome back${data?.profile.fullName ? `, ${data.profile.fullName.split(' ')[0]}` : ''}`}
      subtitle="Your next best action, applications and fresh matches in one place."
      actions={
        <Button href="/jobs" size="small">
          Find jobs <ArrowRight size={15} aria-hidden="true" />
        </Button>
      }
    >
      <div className="metric-row">
        <PrimaryMetricCard
          label="Profile strength"
          percent={data?.profile.completeness ?? 0}
          detail="Complete every section to unlock stronger matches."
          action={{ label: 'Improve profile', href: '/candidate/profile' }}
        />
        <MetricCard label="Active applications" value={String(counts.active ?? 0)} detail="In review or later stages" icon={Send} />
        <MetricCard label="Interviews and offers" value={String((counts.interview ?? 0) + (counts.offer ?? 0))} detail="Live conversations" icon={CalendarClock} />
        <MetricCard label="Saved jobs" value={String(counts.savedJobs ?? 0)} detail="Roles you bookmarked" icon={BriefcaseBusiness} />
      </div>

      <div className="dash-grid">
        <div className="stack">
          <section className="panel">
            <div className="panel-head">
              <h2>Your next best action</h2>
            </div>
            <div className="panel-pad">
              {data ? (
                <div className="next-action">
                  <span className="eyebrow" style={{ color: 'var(--color-lime)' }}>
                    Recommended
                  </span>
                  <h2>{data.bestNextAction.title}</h2>
                  <p>{data.bestNextAction.description}</p>
                  <Button href={data.bestNextAction.href}>
                    Continue <ArrowRight size={15} aria-hidden="true" />
                  </Button>
                </div>
              ) : (
                <EmptyState title="Dashboard unavailable" description="We could not load your dashboard. Refresh the page to try again." />
              )}
            </div>
          </section>

          <section className="panel">
            <div className="panel-head">
              <h2>Interview and offer activity</h2>
              <Link href="/candidate/applications" className="small-text">
                All applications
              </Link>
            </div>
            <div className="panel-pad">
              {data?.nextInterview ? (
                <div className="dash-item">
                  <div>
                    <b>{data.nextInterview.title}</b>
                    <small>{data.nextInterview.company_name}</small>
                  </div>
                  <StatusChip status={data.nextInterview.status} />
                  <Button href={`/candidate/applications/${data.nextInterview.id}`} size="small" variant="secondary">
                    Open
                  </Button>
                </div>
              ) : (
                <p className="small-text">
                  No interviews yet. Keep your profile current and apply to roles where your match score is high.
                </p>
              )}
            </div>
          </section>
        </div>

        <aside className="stack">
          <section className="panel">
            <div className="panel-head">
              <h2>Profile checklist</h2>
            </div>
            <div className="panel-pad stack">
              <p className="small-text">
                {data?.profile.bestTypingWpm
                  ? `Typing score on file: ${data.profile.bestTypingWpm} WPM.`
                  : 'Take the two-minute typing test to unlock typing requirements.'}
              </p>
              <Button href="/candidate/typing-test" size="small" variant="secondary">
                {data?.profile.bestTypingWpm ? 'Retake typing test' : 'Start typing test'}
              </Button>
              <Button href="/candidate/profile" size="small" variant="secondary">
                Edit profile and availability
              </Button>
            </div>
          </section>
          <section className="panel">
            <div className="panel-head">
              <h2>Notifications</h2>
            </div>
            <div className="panel-pad">
              <Link href="/candidate/notifications" className="small-text" style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                Open notification centre <ArrowRight size={14} aria-hidden="true" />
              </Link>
            </div>
          </section>
        </aside>
      </div>

      <section style={{ marginTop: 26 }}>
        <div className="section-head" style={{ marginTop: 0 }}>
          <div>
            <span className="eyebrow">
              <Sparkles size={14} aria-hidden="true" /> Matched to you
            </span>
            <h2>Recommended verified roles</h2>
            <p>Ranked by language, shift, tools and timezone compatibility.</p>
          </div>
          <Button href="/jobs" variant="secondary" size="small">
            Browse all
          </Button>
        </div>
        {(data?.recommended.length ?? 0) === 0 ? (
          <EmptyState
            title="No recommendations yet"
            description="Complete your profile so we can match you with verified roles."
            action={
              <Button href="/candidate/profile" size="small">
                Complete profile
              </Button>
            }
          />
        ) : (
          <div className="job-grid">
            {data!.recommended.map((job) => (
              <JobCard key={job.id} job={toJobCard(job)} />
            ))}
          </div>
        )}
      </section>
    </WorkspacePage>
  )
}
