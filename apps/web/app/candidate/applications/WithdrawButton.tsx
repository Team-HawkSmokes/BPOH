'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Undo2 } from 'lucide-react'
import { api, messageOf } from '@/lib/api'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { TextArea } from '@/components/ui/Field'
import { Modal } from '@/components/ui/Modal'

export function WithdrawButton({ applicationId, disabled }: { applicationId: string; disabled?: boolean }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  if (disabled) return null

  async function withdraw() {
    setBusy(true)
    setError(null)
    try {
      await api(`applications/${applicationId}/withdraw`, {
        method: 'POST',
        body: { reason: reason.trim() || undefined },
      })
      setOpen(false)
      router.refresh()
    } catch (err) {
      setError(messageOf(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <Button variant="secondary" size="small" onClick={() => setOpen(true)}>
        <Undo2 size={15} aria-hidden="true" /> Withdraw application
      </Button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Withdraw this application?"
        eyebrow="This cannot be undone"
        size="narrow"
        actions={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Keep application
            </Button>
            <Button variant="destructive" onClick={withdraw} disabled={busy}>
              {busy ? 'Withdrawing...' : 'Withdraw'}
            </Button>
          </>
        }
      >
        <div className="stack">
          {error ? <Alert tone="error" title="Could not withdraw" description={error} iconSize={18} /> : null}
          <p className="small-text">
            The employer will be notified. You can apply again if the role is reopened, but this application will stay in your
            history as withdrawn.
          </p>
          <TextArea
            label="Reason (optional)"
            value={reason}
            maxLength={1000}
            rows={3}
            hint="Shared with the employer. Keep it brief and professional."
            onChange={(e) => setReason(e.target.value)}
          />
        </div>
      </Modal>
    </>
  )
}
