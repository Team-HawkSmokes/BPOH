'use client'

import { useState } from 'react'
import { api, fieldError, messageOf } from '@/lib/api'
import { REPORT_REASONS, reportReasonLabels, type ReportTargetType } from '@remotebpo/shared'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Field, Select, TextArea } from '@/components/ui/Field'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** The API stores reports by id, but the form invites a link: keep the id embedded in a pasted URL. */
function extractTargetId(value: string): string {
  const trimmed = value.trim()
  if (UUID.test(trimmed)) return trimmed
  return trimmed.match(UUID)?.[0] ?? trimmed
}

type Props = {
  /** Pre-selected target, e.g. from the "Report this job" link (`/safety?targetType=job&targetId=…`). */
  initialTargetType?: ReportTargetType
  initialTargetId?: string
}

/** Lightweight report form used on the public safety page. Signed-in users can also report from a listing. */
export function ReportForm({ initialTargetType = 'job', initialTargetId = '' }: Props) {
  const [targetType, setTargetType] = useState<ReportTargetType>(initialTargetType)
  const [targetId, setTargetId] = useState(initialTargetId)
  const [reason, setReason] = useState('')
  const [details, setDetails] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [done, setDone] = useState(false)
  const [busy, setBusy] = useState(false)

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setError(null)
    const id = extractTargetId(targetId)
    const invalid: Record<string, string> = {}
    if (!id) invalid.targetId = 'Paste the link or id of the item you want to report.'
    else if (!UUID.test(id)) invalid.targetId = 'That does not look like an item id. Copy the address from the page you are reporting.'
    if (!reason) invalid.reason = 'Choose a reason.'
    if (Object.keys(invalid).length > 0) {
      setFieldErrors(invalid)
      setBusy(false)
      return
    }
    setFieldErrors({})
    try {
      await api('reports', { method: 'POST', body: { targetType, targetId: id, reason, details } })
      setDone(true)
    } catch (err) {
      setError(messageOf(err))
      setFieldErrors({
        targetId: fieldError(err, 'targetId') ?? '',
        reason: fieldError(err, 'reason') ?? '',
        details: fieldError(err, 'details') ?? '',
      })
    } finally {
      setBusy(false)
    }
  }

  if (done) {
    return (
      <Alert
        tone="success"
        title="Report received"
        description="Our Trust & Safety team will review it within 24 hours. We will notify you of the outcome if you are signed in."
      />
    )
  }

  return (
    <form className="form-card auth-form" onSubmit={submit} noValidate>
      {error ? <Alert tone="error" title="Could not send the report" description={error} iconSize={18} /> : null}
      <div className="form-grid">
        <Select
          label="What are you reporting?"
          value={targetType}
          onChange={(e) => setTargetType(e.target.value as typeof targetType)}
          options={[
            { value: 'job', label: 'A job listing' },
            { value: 'company', label: 'A company' },
            { value: 'message', label: 'A message' },
            { value: 'review', label: 'A review' },
            { value: 'user', label: 'A user' },
          ]}
        />
        <Field
          label="Link or ID of the item"
          value={targetId}
          onChange={(e) => {
            setTargetId(e.target.value)
            setFieldErrors((current) => ({ ...current, targetId: '' }))
          }}
          error={fieldErrors.targetId || undefined}
          hint="Paste the page address or the ID shown on it (the id is picked out of a link automatically)."
          required
        />
      </div>
      <Select
        label="Reason"
        value={reason}
        onChange={(e) => {
          setReason(e.target.value)
          setFieldErrors((current) => ({ ...current, reason: '' }))
        }}
        placeholder="Choose a reason"
        error={fieldErrors.reason || undefined}
        options={REPORT_REASONS.map((value) => ({ value, label: reportReasonLabels[value] }))}
      />
      <TextArea
        label="What happened?"
        value={details}
        onChange={(e) => setDetails(e.target.value)}
        error={fieldErrors.details || undefined}
        maxLength={2000}
        rows={4}
        hint="Include dates, amounts and any other context. Do not include passwords or bank details."
      />
      <Button type="submit" disabled={busy}>
        {busy ? 'Sending...' : 'Submit report'}
      </Button>
    </form>
  )
}
