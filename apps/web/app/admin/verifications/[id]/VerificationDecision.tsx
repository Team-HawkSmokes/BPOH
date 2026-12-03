'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { CheckCircle2, XCircle } from 'lucide-react'
import { api, messageOf } from '@/lib/api'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { TextArea } from '@/components/ui/Field'

export function VerificationDecision({ verificationId }: { verificationId: string }) {
  const router = useRouter()
  const [decision, setDecision] = useState<'approve' | 'reject' | null>(null)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit() {
    if (!decision) return
    if (decision === 'reject' && reason.trim().length < 3) {
      setError('Explain why the company was rejected so they can fix it.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      await api(`admin/verifications/${verificationId}/decide`, {
        method: 'POST',
        body: { decision, reason: reason.trim() || undefined },
      })
      router.refresh()
    } catch (err) {
      setError(messageOf(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="panel">
      <div className="panel-head">
        <div>
          <h2>Decision</h2>
          <p>Approving verifies the company and publishes its jobs to search.</p>
        </div>
      </div>
      <div className="panel-pad stack">
        {error ? <Alert tone="error" title="Could not record the decision" description={error} iconSize={18} /> : null}
        <div className="row" role="group" aria-label="Choose a decision">
          <Button
            variant={decision === 'approve' ? 'primary' : 'secondary'}
            onClick={() => {
              setDecision('approve')
              setError(null)
            }}
          >
            <CheckCircle2 size={15} aria-hidden="true" /> Approve
          </Button>
          <Button
            variant={decision === 'reject' ? 'destructive' : 'secondary'}
            onClick={() => {
              setDecision('reject')
              setError(null)
            }}
          >
            <XCircle size={15} aria-hidden="true" /> Reject
          </Button>
        </div>
        {decision ? (
          <>
            <TextArea
              label={decision === 'reject' ? 'Reason for rejection (required)' : 'Reviewer note (optional)'}
              value={reason}
              maxLength={2000}
              rows={4}
              hint={
                decision === 'reject'
                  ? 'The employer sees this. Explain what to fix and how to resubmit.'
                  : 'Stored on the audit record. Not shown publicly.'
              }
              onChange={(e) => setReason(e.target.value)}
            />
            <div className="form-actions">
              <Button
                variant={decision === 'reject' ? 'destructive' : 'primary'}
                onClick={submit}
                disabled={busy || (decision === 'reject' && reason.trim().length < 3)}
              >
                {busy ? 'Recording...' : decision === 'approve' ? 'Approve company' : 'Reject verification'}
              </Button>
            </div>
          </>
        ) : null}
      </div>
    </section>
  )
}
