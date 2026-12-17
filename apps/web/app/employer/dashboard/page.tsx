import type { Metadata } from 'next'
import Link from 'next/link'
import { ArrowRight, BriefcaseBusiness, MessageSquare, ShieldCheck, UserCheck, Users } from 'lucide-react'
import type { JobSummary } from '@remotebpo/shared'
import { WorkspacePage } from '@/components/workspace/WorkspacePage'
import { Button } from '@/components/ui/Button'
import { MetricCard } from '@/components/ui/MetricCard'
import { EmptyState } from '@/components/ui/States'
import { StatusChip } from '@/components/ui/StatusChip'
import { serverApi } from '@/lib/server-api'
import { formatDate } from '@/lib/date-format'
import type { ApplicationStatus } from '@remotebpo/shared'

export const metadata: Metadata = { title: 'Employer dashboard' }

type Company = {
  id: string
  name: string
  verificationStatus: 'unverified' | 'pending' | 'verified' | 'rejected'
  openJobs: number
}

type Activity = {
  applicationId: string
  status: ApplicationStatus
  appliedAt: string
  jobTitle: string
  candidateName: string
}

type Dashboard = {
  company: Company | null
  counts: Record<string, number>
  jobs: JobSummary[]
  pipeline: Array<{ status: ApplicationStatus; count: number }>
  activity: Activity[]
}

export default async function EmployerDashboardPage() {
  const result = await serverApi<Dashboard>('employer/dashboard')
  const data = result.ok ? result.data : null
  const company = data?.company ?? null
  const counts = data?.counts ?? {}
  const pipelineTotal = (data?.pipeline ?? []).reduce((sum, item) => sum + item.count, 0)

  return (
    <WorkspacePage
      role="employer"
      title={company ? `${company.name} hiring` : 'Set up your company'}
      subtitle="Pipeline health, fresh applicants and the next action for your team."
      actions={
        company ? (
          <Button href="/employer/jobs/new" size="small">
            Post a job <ArrowRight size={15} aria-hidden="true" />
          </Button>
        ) : (
          <Button href="/employer/company" size="small">
            Create company profile
          </Button>
        )
      }
    >
      {!company ? (
        <EmptyState
          icon={BriefcaseBusiness}
          title="Create your company profile to start hiring"
          description="Verification unlocks job publishing. Add your company details, then submit business documents for review."
          action={
            <Button href="/employer/company" size="small">
              Set up company
            </Button>
          }
        />
      ) : (
        <>
          {company.verificationStatus !== 'verified' ? (
            <section className="panel" style={{ marginBottom: 18 }}>
              <div className="panel-pad" style={{ display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap' }}>
                <span className="notification-icon" aria-hidden="true">
                  <ShieldCheck size={18} />
                </span>
                <div style={{ flex: 1, minWidth: 220 }}>
                  <b>
                    {company.verificationStatus === 'pending'
                      ? 'Verification is under review'
                      : company.verificationStatus === 'rejected'
                        ? 'Verification needs attention'
                        : 'Your company is not verified yet'}
                  </b>
                  <p className="small-text">
                    {company.verificationStatus === 'pending'
                      ? 'Our trust team reviews business documents, usually within two business days.'
                      : 'Verified companies publish jobs and appear in search. Verification is required before your first listing goes live.'}
                  </p>
                </div>
                <Button href="/employer/company/verification" size="small" variant="secondary">
                  {company.verificationStatus === 'pending' ? 'View status' : 'Start verification'}
                </Button>
              </div>
            </section>
          ) : null}

          <div className="metric-row">
            <MetricCard label="Open jobs" value={String(counts.openJobs ?? 0)} detail="Published and accepting applications" icon={BriefcaseBusiness} />
            <MetricCard label="Active applicants" value={String(counts.activeApplicants ?? 0)} detail="In review or later stages" icon={Users} />
            <MetricCard label="New this week" value={String(counts.newThisWeek ?? 0)} detail="Applications in the last 7 days" icon={UserCheck} />
            <MetricCard label="Unread messages" value={String(counts.unreadMessages ?? 0)} detail="Candidates waiting for a reply" icon={MessageSquare} />
          </div>

          <div className="dash-grid">
            <div className="stack">
              <section className="panel">
                <div className="panel-head">
                  <div>
                    <h2>Pipeline</h2>
                    <p>{pipelineTotal} applications across every stage.</p>
                  </div>
                  <Link href="/employer/applicants" className="small-text">
                    Open applicants
                  </Link>
                </div>
                <div className="panel-pad">
                  {pipelineTotal === 0 ? (
                    <p className="small-text">No applications yet. Publish a role to start receiving candidates.</p>
                  ) : (
                    <ul className="pipeline-bars">
                      {data!.pipeline.map((stage) => (
                        <li key={stage.status}>
                          <span>
                            <StatusChip status={stage.status} />
                          </span>
                          <div className="bar">
                            <span style={{ width: `${Math.max(4, (stage.count / pipelineTotal) * 100)}%` }} />
                          </div>
                          <b>{stage.count}</b>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </section>

              <section className="panel">
                <div className="panel-head">
                  <div>
                    <h2>Latest applications</h2>
                    <p>Newest candidates across all roles.</p>
                  </div>
                </div>
                <div className="panel-pad">
                  {(data?.activity.length ?? 0) === 0 ? (
                    <p className="small-text">Nothing here yet.</p>
                  ) : (
                    <div className="dash-list">
                      {data!.activity.map((item) => (
                        <div key={item.applicationId} className="dash-item">
                          <div>
                            <b>{item.candidateName}</b>
                            <small>
                              {item.jobTitle} · applied {formatDate(item.appliedAt)}
                            </small>
                          </div>
                          <StatusChip status={item.status} />
                          <Button href={`/employer/applicants/${item.applicationId}`} size="small" variant="secondary">
                            Review
                          </Button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </section>
            </div>

            <aside className="stack">
              <section className="panel">
                <div className="panel-head">
                  <h2>Your jobs</h2>
                </div>
                <div className="panel-pad">
                  {(data?.jobs.length ?? 0) === 0 ? (
                    <p className="small-text">No jobs yet.</p>
                  ) : (
                    <div className="dash-list">
                      {data!.jobs.map((job) => (
                        <div key={job.id} className="dash-item">
                          <div>
                            <b>{job.title}</b>
                            <small>{job.applicantCount ?? 0} applicants</small>
                          </div>
                          <Button href={`/employer/jobs/${job.id}`} size="small" variant="ghost">
                            Edit
                          </Button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </section>
              <section className="panel">
                <div className="panel-head">
                  <h2>Hiring checklist</h2>
                </div>
                <div className="panel-pad stack">
                  <Button href="/employer/jobs/new" size="small" variant="secondary">
                    Post a new role
                  </Button>
                  <Button href="/employer/company" size="small" variant="secondary">
                    Company profile
                  </Button>
                  <Button href="/employer/messages" size="small" variant="ghost">
                    Reply to candidates
                  </Button>
                </div>
              </section>
            </aside>
          </div>
        </>
      )}
    </WorkspacePage>
  )
}
