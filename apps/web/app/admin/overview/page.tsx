import type { Metadata } from 'next'
import Link from 'next/link'
import { AlertTriangle, BriefcaseBusiness, Flag, ShieldCheck, Star, Users } from 'lucide-react'
import { WorkspacePage } from '@/components/workspace/WorkspacePage'
import { Button } from '@/components/ui/Button'
import { MetricCard } from '@/components/ui/MetricCard'
import { serverApi } from '@/lib/server-api'

export const metadata: Metadata = { title: 'Admin overview' }

type Kpis = {
  pendingReview: number
  approvedThisWeek: number
  flaggedJobs: number
  users: number
  activeJobs: number
  applications: number
  openReports: number
  overdueReports: number
  publishedReviews: number
}

export default async function AdminOverviewPage() {
  const result = await serverApi<Kpis>('admin/kpis')
  const kpis = result.ok
    ? result.data
    : {
        pendingReview: 0,
        approvedThisWeek: 0,
        flaggedJobs: 0,
        users: 0,
        activeJobs: 0,
        applications: 0,
        openReports: 0,
        overdueReports: 0,
        publishedReviews: 0,
      }

  return (
    <WorkspacePage
      role="admin"
      title="Trust desk"
      subtitle="Verification, moderation and safety work in one queue, ordered by urgency."
    >
      <div className="metric-row">
        <MetricCard label="Verifications waiting" value={String(kpis.pendingReview)} detail="Companies awaiting a decision" icon={ShieldCheck} />
        <MetricCard label="Open reports" value={String(kpis.openReports)} detail={`${kpis.overdueReports} past the 24-hour SLA`} icon={Flag} />
        <MetricCard label="Taken-down jobs" value={String(kpis.flaggedJobs)} detail="Archived after moderation" icon={BriefcaseBusiness} />
        <MetricCard label="Users" value={String(kpis.users)} detail={`${kpis.applications} applications all time`} icon={Users} />
      </div>

      <div className="dash-grid">
        <div className="stack">
          <section className="panel">
            <div className="panel-head">
              <div>
                <h2>Priority queue</h2>
                <p>Work that protects candidates first.</p>
              </div>
            </div>
            <div className="panel-pad">
              <ul className="admin-queue">
                <li>
                  <span className="notification-icon" aria-hidden="true">
                    <Flag size={17} />
                  </span>
                  <div style={{ flex: 1 }}>
                    <b>{kpis.overdueReports} overdue report{kpis.overdueReports === 1 ? '' : 's'}</b>
                    <p className="small-text">Past the 24-hour response SLA. Resolve or dismiss with a note.</p>
                  </div>
                  {kpis.overdueReports > 0 ? <span className="badge danger">Overdue</span> : <span className="badge success">On track</span>}
                  <Button href="/admin/reports?status=open" size="small" variant="secondary">
                    Open inbox
                  </Button>
                </li>
                <li>
                  <span className="notification-icon" aria-hidden="true">
                    <ShieldCheck size={17} />
                  </span>
                  <div style={{ flex: 1 }}>
                    <b>{kpis.pendingReview} verification{kpis.pendingReview === 1 ? '' : 's'} waiting</b>
                    <p className="small-text">Review business documents and risk signals before approving.</p>
                  </div>
                  <Button href="/admin/verifications?status=pending" size="small" variant="secondary">
                    Review
                  </Button>
                </li>
                <li>
                  <span className="notification-icon" aria-hidden="true">
                    <BriefcaseBusiness size={17} />
                  </span>
                  <div style={{ flex: 1 }}>
                    <b>{kpis.flaggedJobs} job{kpis.flaggedJobs === 1 ? '' : 's'} taken down</b>
                    <p className="small-text">Restore only when the employer fixes the issue.</p>
                  </div>
                  <Button href="/admin/jobs" size="small" variant="secondary">
                    Open jobs
                  </Button>
                </li>
              </ul>
            </div>
          </section>

          <section className="panel">
            <div className="panel-head">
              <h2>Marketplace health</h2>
            </div>
            <div className="panel-pad">
              <div className="form-grid">
                <div>
                  <small className="muted">Active published jobs</small>
                  <p style={{ fontSize: 24, fontWeight: 700 }}>{kpis.activeJobs}</p>
                </div>
                <div>
                  <small className="muted">Approved this week</small>
                  <p style={{ fontSize: 24, fontWeight: 700 }}>{kpis.approvedThisWeek}</p>
                </div>
                <div>
                  <small className="muted">Published reviews</small>
                  <p style={{ fontSize: 24, fontWeight: 700 }}>{kpis.publishedReviews}</p>
                </div>
                <div>
                  <small className="muted">Open reports</small>
                  <p style={{ fontSize: 24, fontWeight: 700 }}>{kpis.openReports}</p>
                </div>
              </div>
            </div>
          </section>
        </div>

        <aside className="stack">
          <section className="panel">
            <div className="panel-head">
              <h2>Shortcuts</h2>
            </div>
            <div className="panel-pad stack">
              <Button href="/admin/verifications" size="small" variant="secondary">
                <ShieldCheck size={15} aria-hidden="true" /> Verification queue
              </Button>
              <Button href="/admin/reports" size="small" variant="secondary">
                <Flag size={15} aria-hidden="true" /> Reports inbox
              </Button>
              <Button href="/admin/reviews" size="small" variant="secondary">
                <Star size={15} aria-hidden="true" /> Review moderation
              </Button>
              <Button href="/admin/audit-log" size="small" variant="ghost">
                Audit log
              </Button>
            </div>
          </section>
          <section className="panel">
            <div className="panel-head">
              <h2>Runbook</h2>
            </div>
            <div className="panel-pad">
              <p className="small-text">
                <AlertTriangle size={14} aria-hidden="true" style={{ verticalAlign: -2 }} /> Every action writes an immutable
                audit row. Give a clear reason: candidates and employers can see the outcome, and reviewers rely on your note.
              </p>
              <Link href="/admin/audit-log" className="small-text">
                How audit entries are stored
              </Link>
            </div>
          </section>
        </aside>
      </div>
    </WorkspacePage>
  )
}
