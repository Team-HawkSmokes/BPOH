import Link from 'next/link'
import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { ArrowLeft, CheckCircle2, Clock3, Download, Mail, MessageSquare, ShieldCheck, StickyNote } from 'lucide-react'
import { applicationStatusLabels, type ApplicationStatus } from '@remotebpo/shared'
import { WorkspacePage } from '@/components/workspace/WorkspacePage'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { StatusChip } from '@/components/ui/StatusChip'
import { serverApi } from '@/lib/server-api'
import { formatDate } from '@/lib/date-format'
import { ApplicantActions } from './ApplicantActions'

export const metadata: Metadata = { title: 'Applicant' }

type Snapshot = {
  fullName?: string
  headline?: string
  locationCity?: string
  locationCountry?: string
  skills?: string[]
  tools?: string[]
  languages?: Array<{ code: string; proficiency?: string; minProficiency?: string }>
  completeness?: number
}

type Applicant = {
  id: string
  jobId: string
  jobTitle: string
  jobSlug: string
  candidateName: string
  candidateEmail: string
  status: ApplicationStatus
  compatibilityScore: number | null
  appliedAt: string
  profileSnapshot: Snapshot | null
  resumeSnapshotPath: string | null
  typingSnapshot: { wpm: number; accuracy: number | null } | null
  answers: Array<{ question: string; answer: string }>
  history: Array<{ id: string; fromStatus: string | null; toStatus: string; changedBy: string | null; note: string | null; createdAt: string }>
  notes: Array<{ id: string; body: string; authorName: string | null; createdAt: string }>
  conversationId: string | null
}

export default async function ApplicantDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const result = await serverApi<Applicant>(`employer/applicants/${id}`)
  if (!result.ok) notFound()
  const applicant = result.data
  const snapshot = applicant.profileSnapshot
  const languages = snapshot?.languages ?? []

  return (
    <WorkspacePage
      role="employer"
      title={applicant.candidateName}
      subtitle={`${applicant.jobTitle} · applied ${formatDate(applicant.appliedAt)}`}
      actions={
        <>
          {applicant.conversationId ? (
            <Button href={`/employer/messages?id=${applicant.conversationId}`} size="small" variant="secondary">
              <MessageSquare size={15} aria-hidden="true" /> Messages
            </Button>
          ) : null}
          {applicant.resumeSnapshotPath ? (
            <Button href={`/api/backend/employer/applicants/${applicant.id}/resume`} size="small" variant="secondary" target="_blank">
              <Download size={15} aria-hidden="true" /> Resume
            </Button>
          ) : null}
        </>
      }
    >
      <Link href="/employer/applicants" className="small-text" style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
        <ArrowLeft size={15} aria-hidden="true" /> All applicants
      </Link>

      <div className="dash-grid" style={{ marginTop: 16 }}>
        <div className="stack">
          <section className="detail-card">
            <div className="spread">
              <div>
                <h2 style={{ marginBottom: 6 }}>Current stage</h2>
                <StatusChip status={applicant.status} />
              </div>
              {applicant.compatibilityScore !== null ? (
                <div style={{ textAlign: 'right' }}>
                  <b style={{ fontSize: 26 }}>{applicant.compatibilityScore}%</b>
                  <p className="small-text">compatibility at apply time</p>
                </div>
              ) : null}
            </div>
            <div style={{ marginTop: 16 }}>
              <ApplicantActions applicationId={applicant.id} status={applicant.status} />
            </div>
          </section>

          <section className="detail-card">
            <h2>Candidate snapshot</h2>
            <p className="small-text">
              The profile exactly as it was when they applied. Later edits do not change this snapshot.
            </p>
            <div className="form-grid" style={{ marginTop: 16 }}>
              <div>
                <small className="muted">Headline</small>
                <p>{snapshot?.headline || '-'}</p>
              </div>
              <div>
                <small className="muted">Location</small>
                <p>{[snapshot?.locationCity, snapshot?.locationCountry].filter(Boolean).join(', ') || '-'}</p>
              </div>
              <div>
                <small className="muted">Contact</small>
                <p>
                  <a href={`mailto:${applicant.candidateEmail}`} className="small-text">
                    <Mail size={13} aria-hidden="true" style={{ verticalAlign: -2 }} /> {applicant.candidateEmail}
                  </a>
                </p>
              </div>
              <div>
                <small className="muted">Profile completeness</small>
                <p>{snapshot?.completeness != null ? `${snapshot.completeness}%` : '-'}</p>
              </div>
            </div>

            {languages.length > 0 ? (
              <>
                <h3 style={{ fontSize: 14, margin: '18px 0 8px' }}>Languages</h3>
                <div className="badge-row">
                  {languages.map((language) => (
                    <Badge key={language.code}>
                      {language.code.toUpperCase()} · {language.proficiency ?? language.minProficiency ?? 'B2'}
                    </Badge>
                  ))}
                </div>
              </>
            ) : null}

            {(snapshot?.skills?.length ?? 0) > 0 || (snapshot?.tools?.length ?? 0) > 0 ? (
              <>
                <h3 style={{ fontSize: 14, margin: '18px 0 8px' }}>Skills and tools</h3>
                <div className="badge-row">
                  {(snapshot?.skills ?? []).map((skill) => (
                    <Badge key={`skill-${skill}`}>{skill}</Badge>
                  ))}
                  {(snapshot?.tools ?? []).map((tool) => (
                    <Badge key={`tool-${tool}`} tone="mode">
                      {tool}
                    </Badge>
                  ))}
                </div>
              </>
            ) : null}

            <h3 style={{ fontSize: 14, margin: '18px 0 8px' }}>Verified scores</h3>
            <ul className="risk-list">
              <li>
                <CheckCircle2 size={16} aria-hidden="true" />
                {applicant.typingSnapshot
                  ? `Typing snapshot: ${applicant.typingSnapshot.wpm} WPM (${applicant.typingSnapshot.accuracy ?? '-'}% accuracy)`
                  : 'No typing score attached'}
              </li>
              <li>
                <CheckCircle2 size={16} aria-hidden="true" />
                {applicant.resumeSnapshotPath ? 'Resume snapshot attached' : 'No resume attached'}
              </li>
            </ul>
          </section>

          {applicant.answers.length > 0 ? (
            <section className="detail-card">
              <h2>Screening answers</h2>
              <div className="stack">
                {applicant.answers.map((answer) => (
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
              <div>
                <h2>Private notes</h2>
                <p>Only your company team can read these.</p>
              </div>
            </div>
            <div className="panel-pad">
              {applicant.notes.length === 0 ? (
                <p className="small-text">No private notes yet. Use “Add private note” above.</p>
              ) : (
                <div className="dash-list">
                  {applicant.notes.map((note) => (
                    <div key={note.id} className="note-item">
                      <p style={{ whiteSpace: 'pre-line' }}>{note.body}</p>
                      <small>
                        <StickyNote size={12} aria-hidden="true" /> {note.authorName ?? 'Team'} · {formatDate(note.createdAt)}
                      </small>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>

          <section className="panel">
            <div className="panel-head">
              <h2>Stage history</h2>
            </div>
            <div className="panel-pad">
              <ol className="status-timeline">
                {applicant.history.length === 0 ? (
                  <li>
                    <Clock3 size={15} aria-hidden="true" />
                    <div>
                      <b>Applied</b>
                      <small>{formatDate(applicant.appliedAt)}</small>
                    </div>
                  </li>
                ) : (
                  applicant.history.map((entry) => (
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
              <h2>Fair hiring</h2>
            </div>
            <div className="panel-pad">
              <p className="small-text">
                <ShieldCheck size={14} aria-hidden="true" style={{ verticalAlign: -2 }} /> Judge candidates on the requirements
                in the listing. Never ask for fees or bank details from a candidate.
              </p>
            </div>
          </section>
        </aside>
      </div>
    </WorkspacePage>
  )
}
