'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowRight, StickyNote } from 'lucide-react'
import {
  employerTransitions,
  applicationStatusLabels,
  TERMINAL_STATUSES,
  type ApplicationStatus,
} from '@remotebpo/shared'
import { api, messageOf } from '@/lib/api'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { TextArea } from '@/components/ui/Field'
import { Modal } from '@/components/ui/Modal'

export function ApplicantActions({ applicationId, status }: { applicationId: string; status: ApplicationStatus }) {
  const router = useRouter()
  const [pending, setPending] = useState<ApplicationStatus | null>(null)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [noteOpen, setNoteOpen] = useState(false)
  const [noteDraft, setNoteDraft] = useState('')
  const [noteBusy, setNoteBusy] = useState(false)
  const [noteError, setNoteError] = useState<string | null>(null)

  const next = employerTransitions(status)
  const terminal = TERMINAL_STATUSES.includes(status)

  async function move() {
    if (!pending) return
    setBusy(true)
    setError(null)
    try {
      await api(`employer/applicants/${applicationId}/status`, {
        method: 'PATCH',
        body: { status: pending, note: note.trim() || undefined },
      })
      setPending(null)
      setNote('')
      router.refresh()
    } catch (err) {
      setError(messageOf(err))
    } finally {
      setBusy(false)
    }
  }

  async function addNote() {
    if (!noteDraft.trim()) return
    setNoteBusy(true)
    setNoteError(null)
    try {
      await api(`employer/applicants/${applicationId}/notes`, { method: 'POST', body: { body: noteDraft.trim() } })
      setNoteDraft('')
      setNoteOpen(false)
      router.refresh()
    } catch (err) {
      setNoteError(messageOf(err))
    } finally {
      setNoteBusy(false)
    }
  }

  return (
    <>
      {error ? <Alert tone="error" title="Could not move the application" description={error} iconSize={18} /> : null}
      {terminal ? (
        <p className="small-text">
          This application is {applicationStatusLabels[status].toLowerCase()} and can no longer change stage.
        </p>
      ) : (
        <div className="stack">
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            {next.map((target) => (
              <Button
                key={target}
                size="small"
                variant={target === 'rejected' ? 'destructive' : target === 'hired' ? 'primary' : 'secondary'}
                onClick={() => {
                  setPending(target)
                  setNote('')
                  setError(null)
                }}
              >
                {applicationStatusLabels[target]} <ArrowRight size={14} aria-hidden="true" />
              </Button>
            ))}
          </div>
          <div>
            <Button variant="ghost" size="small" onClick={() => setNoteOpen(true)}>
              <StickyNote size={15} aria-hidden="true" /> Add private note
            </Button>
          </div>
          <p className="small-text">
            Stage changes notify the candidate. Notes are private to your hiring team and never shown to candidates.
          </p>
        </div>
      )}

      <Modal
        open={pending !== null}
        onClose={() => setPending(null)}
        title={pending ? `Move to ${applicationStatusLabels[pending]}?` : ''}
        eyebrow="Hiring pipeline"
        size="narrow"
        actions={
          <>
            <Button variant="secondary" onClick={() => setPending(null)}>
              Cancel
            </Button>
            <Button variant={pending === 'rejected' ? 'destructive' : 'primary'} onClick={move} disabled={busy}>
              {busy ? 'Saving...' : `Move to ${pending ? applicationStatusLabels[pending] : ''}`}
            </Button>
          </>
        }
      >
        <div className="stack">
          {error ? <Alert tone="error" title="Could not move the application" description={error} iconSize={18} /> : null}
          <p className="small-text">
            The candidate is notified and the change is written to the application history. Skipped stages are rejected by
            the server.
          </p>
          <TextArea
            label="Note for the candidate (optional)"
            value={note}
            maxLength={2000}
            rows={3}
            hint="Appears in the candidate's status history. Do not include sensitive internal notes."
            onChange={(e) => setNote(e.target.value)}
          />
        </div>
      </Modal>

      <Modal
        open={noteOpen}
        onClose={() => setNoteOpen(false)}
        title="Add a private note"
        eyebrow="Only your hiring team can see this"
        size="narrow"
        actions={
          <>
            <Button variant="secondary" onClick={() => setNoteOpen(false)}>
              Cancel
            </Button>
            <Button onClick={addNote} disabled={noteBusy || !noteDraft.trim()}>
              {noteBusy ? 'Saving...' : 'Add note'}
            </Button>
          </>
        }
      >
        <div className="stack">
          {noteError ? <Alert tone="error" title="Could not save the note" description={noteError} iconSize={18} /> : null}
          <TextArea
            label="Private note"
            value={noteDraft}
            maxLength={2000}
            rows={5}
            hint="Visible to company owners and recruiters only. Never shown to the candidate."
            onChange={(e) => setNoteDraft(e.target.value)}
          />
        </div>
      </Modal>
    </>
  )
}
