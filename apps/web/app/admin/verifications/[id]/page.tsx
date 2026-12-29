import Link from 'next/link'
import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { ArrowLeft, CheckCircle2, ExternalLink, FileText, ShieldCheck } from 'lucide-react'
import { WorkspacePage } from '@/components/workspace/WorkspacePage'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { serverApi } from '@/lib/server-api'
import { formatDate } from '@/lib/date-format'
import { VerificationDecision } from './VerificationDecision'

export const metadata: Metadata = { title: 'Verification review' }

type Verification = {
  id: string
  companyId: string
  companyName: string
  companySlug: string
  website: string | null
  description: string | null
  industries: string[]
  hqCountry: string | null
  companyCreatedAt: string
  documents: Array<{ path: string; type?: string; signedUrl: string | null }>
  status: 'pending' | 'verified' | 'rejected'
  riskSignals: Array<{ code: string; label: string; severity: 'info' | 'warning' | 'high' }>
  submittedAt: string
  reviewedAt: string | null
  decisionReason: string | null
  reviewerName: string | null
}

export default async function VerificationDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const result = await serverApi<Verification>(`admin/verifications/${id}`)
  if (!result.ok) notFound()
  const verification = result.data

  return (
    <WorkspacePage
      role="admin"
      title={verification.companyName}
      subtitle={`Verification ${verification.status} · submitted ${formatDate(verification.submittedAt)}`}
      actions={
        <>
          {verification.status === 'verified' ? (
            <Button href={`/companies/${verification.companySlug}`} size="small" variant="secondary" target="_blank">
              <ExternalLink size={15} aria-hidden="true" /> Public page
            </Button>
          ) : null}
          <Link href="/admin/verifications" className="small-text" style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
            <ArrowLeft size={15} aria-hidden="true" /> Queue
          </Link>
        </>
      }
    >
      <div className="dash-grid">
        <div className="stack">
          <section className="detail-card">
            <div className="spread">
              <div>
                <h2 style={{ marginBottom: 6 }}>Company</h2>
                <Badge tone={verification.status === 'verified' ? 'success' : verification.status === 'pending' ? 'warning' : 'danger'}>
                  {verification.status === 'verified' ? 'Approved' : verification.status === 'pending' ? 'Pending review' : 'Rejected'}
                </Badge>
              </div>
              {verification.reviewerName ? <p className="small-text">Reviewed by {verification.reviewerName}</p> : null}
            </div>
            <div className="form-grid" style={{ marginTop: 16 }}>
              <div>
                <small className="muted">Website</small>
                <p>{verification.website || 'Not provided'}</p>
              </div>
              <div>
                <small className="muted">Headquarters</small>
                <p>{verification.hqCountry || '-'}</p>
              </div>
              <div>
                <small className="muted">Industries</small>
                <p>{verification.industries.length ? verification.industries.join(', ') : '-'}</p>
              </div>
              <div>
                <small className="muted">Company created</small>
                <p>{formatDate(verification.companyCreatedAt)}</p>
              </div>
            </div>
            {verification.description ? <p style={{ marginTop: 12 }}>{verification.description}</p> : null}
          </section>

          <section className="detail-card">
            <h2>Documents</h2>
            {verification.documents.length === 0 ? (
              <p className="small-text">No documents submitted.</p>
            ) : (
              <ul className="risk-list">
                {verification.documents.map((document) => (
                  <li key={document.path}>
                    <FileText size={16} aria-hidden="true" />
                    <span style={{ flex: 1 }}>{document.type ?? 'Registration document'}</span>
                    {document.signedUrl ? (
                      <Button href={document.signedUrl} size="small" variant="secondary" target="_blank">
                        Open securely
                      </Button>
                    ) : (
                      <span className="small-text">Link unavailable</span>
                    )}
                  </li>
                ))}
              </ul>
            )}
            <p className="small-text">Signed links expire after 10 minutes. Documents are never public.</p>
          </section>

          {verification.status === 'pending' ? <VerificationDecision verificationId={verification.id} /> : null}

          {verification.decisionReason ? (
            <section className="detail-card">
              <h2>Decision note</h2>
              <p style={{ whiteSpace: 'pre-line' }}>{verification.decisionReason}</p>
              {verification.reviewedAt ? <small className="muted">Decided {formatDate(verification.reviewedAt)}</small> : null}
            </section>
          ) : null}
        </div>

        <aside className="stack">
          <section className="panel">
            <div className="panel-head">
              <h2>Risk signals</h2>
            </div>
            <div className="panel-pad">
              {verification.riskSignals.length === 0 ? (
                <p className="small-text">No automated risk signals. Still check the documents and website.</p>
              ) : (
                <ul className="risk-list">
                  {verification.riskSignals.map((signal) => (
                    <li key={signal.code} className={signal.severity === 'high' ? 'danger' : signal.severity === 'warning' ? 'warn' : undefined}>
                      <ShieldCheck size={15} aria-hidden="true" />
                      <span>
                        {signal.label}
                        <small className="muted"> ({signal.severity})</small>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>

          <section className="panel">
            <div className="panel-head">
              <h2>Review checklist</h2>
            </div>
            <div className="panel-pad">
              <ul className="risk-list">
                <li>
                  <CheckCircle2 size={15} aria-hidden="true" /> Name matches the registration document
                </li>
                <li>
                  <CheckCircle2 size={15} aria-hidden="true" /> Document is current and legible
                </li>
                <li>
                  <CheckCircle2 size={15} aria-hidden="true" /> Website and email domain match the company
                </li>
                <li>
                  <CheckCircle2 size={15} aria-hidden="true" /> No impersonation or duplicate company
                </li>
                <li>
                  <CheckCircle2 size={15} aria-hidden="true" /> No unresolved high-severity reports
                </li>
              </ul>
            </div>
          </section>
        </aside>
      </div>
    </WorkspacePage>
  )
}
