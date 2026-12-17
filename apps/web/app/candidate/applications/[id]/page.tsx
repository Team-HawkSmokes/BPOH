import Link from 'next/link'
import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { ArrowLeft, CheckCircle2, Clock3, FileText, MessageSquare, ShieldCheck } from 'lucide-react'
import { applicationStatusLabels, type ApplicationStatus } from '@remotebpo/shared'
import { WorkspacePage } from '@/components/workspace/WorkspacePage'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { StatusChip } from '@/components/ui/StatusChip'
import { serverApi } from '@/lib/server-api'
import { formatDate } from '@/lib/date-format'
import { WithdrawButton } from '../WithdrawButton'

export const metadata: Metadata = { title: 'Application detail' }

type ApplicationDetail = {
  id: string
  jobTitle: string
  jobSlug: string
  companyName: string
  status: ApplicationStatus
  compatibilityScore: number | null
  appliedAt: string
  withdrawnAt: string | null
  profileSnapshot: {
    fullName?: string
    headline?: string
    locationCity?: string
    locationCountry?: string
    skills?: string[]
    languages?: Array<{ code: string; minProficiency?: string; proficiency?: string }>
    completeness?: number
  } | null
  typingSnapshot: { wpm: number; accuracy: number | null } | null
  resumeSnapshotPath: string | null
  answers: Array<{ question: string; answer: string }>
  history: Array<{ id: string; fromStatus: string | null; toStatus: string; note: string | null; createdAt: string }>
  conversationId: string | null
}

const TERMINAL: ApplicationStatus[] = ['rejected', 'withdrawn', 'hired']

export default async function ApplicationDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const result = await serverApi<ApplicationDetail>(`applications/${id}`)
  if (!result.ok) notFound()
  const application = result.data
  const snapshot = application.profileSnapshot

  return (
    <WorkspacePage
      role="candidate"
      title={application.jobTitle}
      subtitle={`${application.companyName} · applied ${formatDate(application.appliedAt)}`}
      actions={
        <>
          {application.conversationId ? (
            <Button href={`/candidate/messages?id=${application.conversationId}`} size="small" variant="secondary">
              <MessageSquare size={15} aria-hidden="true" /> Messages
            </Button>
          ) : null}
          <WithdrawButton applicationId={application.id} disabled={TERMINAL.includes(application.status)} />
        </>
      }
    >
      <Link href="/candidate/applications" className="small-text" style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
        <ArrowLeft size={15} aria-hidden="true" /> All applications
      </Link>

      <div className="dash-grid" style={{ marginTop: 16 }}>
        <div className="stack">
          <section className="detail-card">
            <div className="spread">
              <div>
                <h2 style={{ marginBottom: 6 }}>Current status</h2>
                <StatusChip status={application.status} />
              </div>
              {application.compatibilityScore !== null ? (
                <div style={{ textAlign: 'right' }}>
                  <b style={{ fontSize: 26 }}>{application.compatibilityScore}%</b>
                  <p className="small-text">profile match at apply time</p>
                </div>
              ) : null}
            </div>
            {application.withdrawnAt ? (
              <p className="small-text" style={{ marginTop: 12 }}>
                Withdrawn on {formatDate(application.withdrawnAt)}.
              </p>
            ) : (
              <p className="small-text" style={{ marginTop: 12 }}>
                {TERMINAL.includes(application.status)
                  ? 'This application is closed.'
                  : 'The employer can move this application forward. You will be notified at every change.'}
              </p>
            )}
          </section>

          <section className="detail-card">
            <h2>Profile snapshot</h2>
            <p className="small-text">
              This is exactly what the employer received. Later profile edits do not change it.
            </p>
            <div className="form-grid" style={{ marginTop: 16 }}>
              <div>
                <small className="muted">Name</small>
                <p>{snapshot?.fullName ?? '-'}</p>
              </div>
              <div>
                <small className="muted">Headline</small>
                <p>{snapshot?.headline || '-'}</p>
              </div>
              <div>
                <small className="muted">Location</small>
                <p>{[snapshot?.locationCity, snapshot?.locationCountry].filter(Boolean).join(', ') || '-'}</p>
              </div>
              <div>
                <small className="muted">Profile completeness</small>
                <p>{snapshot?.completeness != null ? `${snapshot.completeness}%` : '-'}</p>
              </div>
            </div>
            {snapshot?.skills?.length ? (
              <>
                <h3 style={{ fontSize: 14, margin: '18px 0 8px' }}>Skills</h3>
                <div className="badge-row">
                  {snapshot.skills.map((skill) => (
                    <Badge key={skill}>{skill}</Badge>
                  ))}
                </div>
              </>
            ) : null}
            <h3 style={{ fontSize: 14, margin: '18px 0 8px' }}>Documents and scores</h3>
            <ul className="risk-list">
              <li>
                <FileText size={16} aria-hidden="true" />
                {application.resumeSnapshotPath ? 'Resume snapshot attached' : 'No resume was attached'}
              </li>
              <li>
                <CheckCircle2 size={16} aria-hidden="true" />
                {application.typingSnapshot
                  ? `Typing snapshot: ${application.typingSnapshot.wpm} WPM (${application.typingSnapshot.accuracy ?? '-'}% accuracy)`
                  : 'No typing score was attached'}
              </li>
            </ul>
          </section>

          {application.answers.length > 0 ? (
            <section className="detail-card">
              <h2>Screening answers</h2>
              <div className="stack">
                {application.answers.map((answer) => (
                  <div key={answer.question}>
                    <small className="muted">{answer.question}</small>
                    <p style={{ whiteSpace: 'pre-line' }}>{answer.answer || '-'}</p>
                  </div>
                ))}
              </div>
            </section>
          ) : null}
        </div>

        <aside className="stack">
          <section className="panel">
            <div className="panel-head">
              <h2>Status history</h2>
            </div>
            <div className="panel-pad">
              <ol className="status-timeline">
                {application.history.length === 0 ? (
                  <li>
                    <Clock3 size={15} aria-hidden="true" />
                    <div>
                      <b>Applied</b>
                      <small>{formatDate(application.appliedAt)}</small>
                    </div>
                  </li>
                ) : (
                  application.history.map((entry) => (
                    <li key={entry.id}>
                      <CheckCircle2 size={15} aria-hidden="true" />
                      <div>
                        <b>{applicationStatusLabels[entry.toStatus as ApplicationStatus] ?? entry.toStatus}</b>
                        <small>{formatDate(entry.createdAt)}</small>
                        {entry.note ? <p className="small-text">{entry.note}</p> : null}
                      </div>
                    </li>
                  ))
                )}
              </ol>
            </div>
          </section>

          <section className="panel">
            <div className="panel-head">
              <h2>Trust and safety</h2>
            </div>
            <div className="panel-pad stack">
              <p className="small-text">
                <ShieldCheck size={15} aria-hidden="true" style={{ verticalAlign: -2 }} /> Never pay a fee or share bank details
                during hiring. Report anything suspicious.
              </p>
              <Button href={`/jobs/${application.jobSlug}`} size="small" variant="secondary">
                View the job listing
              </Button>
              <Button href="/safety#report" size="small" variant="ghost">
                Report a problem
              </Button>
            </div>
          </section>
        </aside>
      </div>
    </WorkspacePage>
  )
}
