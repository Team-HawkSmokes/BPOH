'use client'

import { useState } from 'react'
import Link from 'next/link'
import { CheckCircle2, FileText, ShieldCheck, Trash2, UploadCloud } from 'lucide-react'
import { verificationSubmitSchema } from '@remotebpo/shared'
import { api, messageOf, uploadFile } from '@/lib/api'
import { Alert } from '@/components/ui/Alert'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Field, TextArea } from '@/components/ui/Field'
import { FileUpload } from '@/components/ui/FileUpload'
import { useApi } from '@/lib/use-api'
import { formatDate } from '@/lib/date-format'

type Document = { path: string; type?: string; name?: string }
type RiskSignal = { code: string; label: string; severity: 'info' | 'warning' | 'high' }

type Verification = {
  status: 'unverified' | 'pending' | 'verified' | 'rejected'
  submittedAt: string | null
  reviewedAt: string | null
  decisionReason: string | null
  riskSignals: RiskSignal[]
  documents: Document[]
  canResubmit: boolean
}

export function VerificationPanel() {
  const verification = useApi<Verification>('employer/company/verification')
  const me = useApi<{ email: string }>('auth/me')
  const [documents, setDocuments] = useState<Document[]>([])
  const [businessEmail, setBusinessEmail] = useState('')
  const [businessDomain, setBusinessDomain] = useState('')
  const [registrationNumber, setRegistrationNumber] = useState('')
  const [notes, setNotes] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [emailTouched, setEmailTouched] = useState(false)

  if (verification.loading && !verification.data) return <p className="small-text">Loading verification status...</p>
  if (verification.error) {
    return (
      <Alert
        tone="error"
        title="Could not load verification"
        description={verification.error}
        action={
          <Button size="small" variant="secondary" onClick={verification.reload}>
            Try again
          </Button>
        }
      />
    )
  }

  const data = verification.data!
  const canSubmit = data.canResubmit
  // The Business email input shows the account email until the user edits it.
  const effectiveBusinessEmail = businessEmail.trim() || (emailTouched ? '' : (me.data?.email ?? ''))

  async function upload(file: File) {
    setError(null)
    setBusy(true)
    try {
      const signed = (await uploadFile(file, 'employer/company/verification/documents/upload-url', {
        maxBytes: 5 * 1024 * 1024,
        mimeTypes: ['application/pdf', 'image/png', 'image/jpeg'],
      })) as { path: string }
      setDocuments((current) => [...current, { path: signed.path, type: 'registration', name: file.name }])
    } catch (err) {
      setError(messageOf(err))
    } finally {
      setBusy(false)
    }
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    setNotice(null)
    const payload = {
      documentPaths: documents.map((document) => document.path),
      businessEmail: effectiveBusinessEmail.trim(),
      businessDomain: businessDomain.trim(),
      registrationNumber: registrationNumber.trim() || undefined,
      notes: notes.trim() || undefined,
    }
    const parsed = verificationSubmitSchema.safeParse(payload)
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Check the form and try again.')
      return
    }
    setBusy(true)
    try {
      await api('employer/company/verification', { method: 'POST', body: parsed.data })
      setDocuments([])
      setNotice('Verification submitted. Our trust team will review it.')
      verification.reload()
    } catch (err) {
      setError(messageOf(err))
    } finally {
      setBusy(false)
    }
  }

  async function removeDocument(path: string) {
    setDocuments((current) => current.filter((document) => document.path !== path))
  }

  return (
    <div className="dash-grid">
      <div className="stack">
        {notice ? <Alert tone="success" title={notice} /> : null}
        {error ? <Alert tone="error" title="Verification problem" description={error} iconSize={18} /> : null}

        <section className="panel">
          <div className="panel-head">
            <div>
              <h2>Current status</h2>
              <p>Verification protects candidates and keeps unvetted companies out of search.</p>
            </div>
            <Badge tone={data.status === 'verified' ? 'success' : data.status === 'pending' ? 'warning' : data.status === 'rejected' ? 'danger' : 'neutral'}>
              {data.status === 'verified'
                ? 'Verified'
                : data.status === 'pending'
                  ? 'Under review'
                  : data.status === 'rejected'
                    ? 'Needs attention'
                    : 'Not verified'}
            </Badge>
          </div>
          <div className="panel-pad stack">
            <ul className="status-timeline">
              <li>
                <CheckCircle2 size={15} aria-hidden="true" />
                <div>
                  <b>Company created</b>
                  <small>Add accurate details and a working website.</small>
                </div>
              </li>
              <li className={data.submittedAt ? undefined : 'muted'}>
                <FileText size={15} aria-hidden="true" />
                <div>
                  <b>Documents submitted</b>
                  <small>{data.submittedAt ? formatDate(data.submittedAt) : 'Not submitted yet'}</small>
                </div>
              </li>
              <li className={data.reviewedAt ? undefined : 'muted'}>
                <ShieldCheck size={15} aria-hidden="true" />
                <div>
                  <b>Trust team decision</b>
                  <small>{data.reviewedAt ? formatDate(data.reviewedAt) : 'Usually within two business days'}</small>
                </div>
              </li>
            </ul>

            {data.decisionReason ? (
              <Alert
                tone={data.status === 'rejected' ? 'warn' : 'info'}
                title={data.status === 'rejected' ? 'Why it was not approved' : 'Reviewer note'}
                description={data.decisionReason}
              />
            ) : null}

            {data.riskSignals.length > 0 ? (
              <div>
                <h3 style={{ fontSize: 14, marginBottom: 8 }}>Risk signals shared with our reviewers</h3>
                <ul className="risk-list">
                  {data.riskSignals.map((signal) => (
                    <li key={signal.code} className={signal.severity === 'high' ? 'danger' : undefined}>
                      <ShieldCheck size={15} aria-hidden="true" />
                      <span>
                        {signal.label} <small className="muted">({signal.severity})</small>
                      </span>
                    </li>
                  ))}
                </ul>
                <p className="small-text">
                  Signals do not automatically reject a company. They tell reviewers what to check closely.
                </p>
              </div>
            ) : null}

            {data.documents.length > 0 ? (
              <div>
                <h3 style={{ fontSize: 14, marginBottom: 8 }}>Documents on file</h3>
                <ul className="risk-list">
                  {data.documents.map((document) => (
                    <li key={document.path}>
                      <FileText size={15} aria-hidden="true" />
                      {document.name ?? document.type ?? 'Business document'}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        </section>

        {canSubmit ? (
          <form className="form-card" onSubmit={submit}>
            <h2>Submit verification</h2>
            <p>Upload at least one business registration document and a business email on your company domain.</p>

            <div className="stack">
              <FileUpload
                label="Business registration document"
                accept={['.pdf', '.png', '.jpg', '.jpeg']}
                maxBytes={5 * 1024 * 1024}
                file={null}
                onSelect={upload}
                hint={busy ? 'Uploading and checking...' : 'PDF, PNG or JPG up to 5 MB. Add one document at a time.'}
              />
              {documents.length > 0 ? (
                <ul className="risk-list">
                  {documents.map((document) => (
                    <li key={document.path} style={{ justifyContent: 'space-between' }}>
                      <span>
                        <FileText size={15} aria-hidden="true" style={{ verticalAlign: -2 }} /> {document.name ?? 'Document'}
                      </span>
                      <button type="button" className="text-button" onClick={() => removeDocument(document.path)}>
                        <Trash2 size={14} aria-hidden="true" /> Remove
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="small-text">No documents added yet.</p>
              )}

              <div className="form-grid">
                <Field
                  label="Business email"
                  type="email"
                  value={businessEmail || (emailTouched ? '' : (me.data?.email ?? ''))}
                  required
                  hint="Use an address on the company domain where possible."
                  onChange={(e) => {
                    setEmailTouched(true)
                    setBusinessEmail(e.target.value)
                  }}
                />
                <Field
                  label="Business domain"
                  value={businessDomain}
                  required
                  placeholder="example.com"
                  hint="The domain used on your website and business email."
                  onChange={(e) => setBusinessDomain(e.target.value)}
                />
                <Field
                  label="Registration number (optional)"
                  value={registrationNumber}
                  maxLength={80}
                  onChange={(e) => setRegistrationNumber(e.target.value)}
                />
                <TextArea
                  label="Notes for reviewers (optional)"
                  value={notes}
                  maxLength={2000}
                  rows={4}
                  containerClassName="span-2"
                  onChange={(e) => setNotes(e.target.value)}
                />
              </div>

              <div className="form-actions">
                <Button type="submit" disabled={busy || documents.length === 0 || !effectiveBusinessEmail.trim()}>
                  <UploadCloud size={15} aria-hidden="true" /> Submit for review
                </Button>
              </div>
            </div>
          </form>
        ) : (
          <Alert
            tone="info"
            title={data.status === 'pending' ? 'Your verification is under review' : 'Your company is already verified'}
            description={
              data.status === 'pending'
                ? 'You will be notified when the decision is made. You cannot edit the submission while it is in review.'
                : 'Your verified badge appears on every job and company page.'
            }
          />
        )}
      </div>

      <aside className="stack">
        <section className="panel">
          <div className="panel-head">
            <h2>What we check</h2>
          </div>
          <div className="panel-pad">
            <ul className="risk-list">
              <li>
                <CheckCircle2 size={15} aria-hidden="true" /> Business registration matches the company name
              </li>
              <li>
                <CheckCircle2 size={15} aria-hidden="true" /> Website and email domain belong together
              </li>
              <li>
                <CheckCircle2 size={15} aria-hidden="true" /> No duplicate or impersonating company
              </li>
              <li>
                <CheckCircle2 size={15} aria-hidden="true" /> No unresolved trust and safety reports
              </li>
            </ul>
          </div>
        </section>
        <section className="panel">
          <div className="panel-head">
            <h2>Need help?</h2>
          </div>
          <div className="panel-pad stack">
            <p className="small-text">
              If a document is rejected, you can resubmit with a clearer copy. Contact trust@remotebpohub.example if you are
              stuck.
            </p>
            <Link href="/safety" className="small-text">
              Trust and safety rules
            </Link>
          </div>
        </section>
      </aside>
    </div>
  )
}
