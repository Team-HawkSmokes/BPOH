import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { BriefcaseBusiness, CheckCircle2, Clock3, Flag, HelpCircle } from 'lucide-react'
import { PublicLayout } from '@/components/layout/PublicLayout'
import { WorkspaceLayout } from '@/components/layout/WorkspaceLayout'
import { Button } from '@/components/ui/Button'
import { JobCard } from '@/components/ui/JobCard'
import { MetricCard, PrimaryMetricCard } from '@/components/ui/MetricCard'
import { Alert } from '@/components/ui/Alert'
import { KIT_JOBS, KIT_USERS } from '../../fixtures'

export const metadata: Metadata = { title: 'Layout preview', robots: { index: false, follow: false } }

// Rendered per request: the production gate below is decided by the runtime environment
// (the e2e suite enables it via UI_KIT_PREVIEW), so the previews must not be prerendered.
export const dynamic = 'force-dynamic'

const VARIANTS = ['public', 'candidate', 'employer', 'admin'] as const
type Variant = (typeof VARIANTS)[number]

/** Dev-only previews of the layout shells with kit fixtures (404 in production unless UI_KIT_PREVIEW=1). */
export default async function LayoutPreview({ params }: { params: Promise<{ variant: string }> }) {
  if (process.env.NODE_ENV === 'production' && process.env.UI_KIT_PREVIEW !== '1') notFound()
  const { variant } = await params
  if (!VARIANTS.includes(variant as Variant)) notFound()
  const v = variant as Variant

  if (v === 'public') {
    return (
      <PublicLayout trustStrip>
        <div className="page-shell">
          <h1 className="sr-only">Public layout preview</h1>
          <div className="kit-cards">
            {KIT_JOBS.map((job) => (
              <JobCard key={job.id} job={job} headingLevel={2} />
            ))}
          </div>
        </div>
      </PublicLayout>
    )
  }

  if (v === 'candidate') {
    return (
      <WorkspaceLayout
        role="candidate"
        user={KIT_USERS.candidate}
        badges={{ messages: 3 }}
        unreadNotifications={2}
        title="Good morning, Alex"
        subtitle="Here’s what’s happening with your job search."
      >
        <section className="dash-grid">
          <PrimaryMetricCard
            label="Profile strength"
            percent={92}
            detail="Add your typing score to stand out."
            action={{ label: 'Complete profile', href: '/candidate/profile' }}
          />
          <MetricCard label="Active applications" value="7" detail="+2 this week" />
          <MetricCard label="Saved jobs" value="14" detail="3 closing soon" />
          <MetricCard label="Profile views" value="38" detail="+18% this week" />
        </section>
      </WorkspaceLayout>
    )
  }

  if (v === 'employer') {
    return (
      <WorkspaceLayout
        role="employer"
        user={KIT_USERS.employer}
        badges={{ messages: 3 }}
        title="Employer dashboard"
        subtitle="Welcome back, Jamie. Here’s your hiring activity."
        actions={
          <Button href="/employer/jobs/new">
            <BriefcaseBusiness size={18} aria-hidden="true" /> Post a job
          </Button>
        }
      >
        <section className="dash-grid even">
          <MetricCard label="Active jobs" value="8" detail="+2 this month" icon={BriefcaseBusiness} />
          <MetricCard label="Total applicants" value="246" detail="+34 this week" icon={BriefcaseBusiness} />
          <MetricCard label="Interviews" value="18" detail="6 upcoming" icon={BriefcaseBusiness} />
          <MetricCard label="Time to hire" value="12d" detail="3 days faster" icon={BriefcaseBusiness} />
        </section>
      </WorkspaceLayout>
    )
  }

  return (
    <WorkspaceLayout
      role="admin"
      user={KIT_USERS.admin}
      title="Company verifications"
      subtitle="Review employer documents and protect the marketplace."
    >
      <section className="dash-grid even" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))' }}>
        <MetricCard label="Pending review" value="18" icon={Clock3} />
        <MetricCard label="Approved this week" value="42" icon={CheckCircle2} />
        <MetricCard label="Flagged for review" value="3" icon={Flag} iconTone="danger" />
      </section>
      <div style={{ marginTop: 16 }}>
        <Alert
          tone="info"
          icon={HelpCircle}
          title="Trust & safety checkpoint"
          description="Approval records the reviewer, timestamp, and evidence in the immutable audit log."
        />
      </div>
    </WorkspaceLayout>
  )
}
