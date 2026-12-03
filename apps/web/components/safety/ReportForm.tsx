'use client'

import { useState } from 'react'
import { api, fieldError, messageOf } from '@/lib/api'
import { REPORT_REASONS, reportReasonLabels } from '@remotebpo/shared'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Field, Select, TextArea } from '@/components/ui/Field'

/** Lightweight report form used on the public safety page. Signed-in users can also report from a listing. */
export function ReportForm() {
  const [targetType, setTargetType] = useState<'job' | 'company' | 'message' | 'user' | 'review'>('job')
  const [targetId, setTargetId] = useState('')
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
    try {
      await api('reports', { method: 'POST', body: { targetType, targetId, reason, details } })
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
          onChange={(e) => setTargetId(e.target.value)}
          error={fieldErrors.targetId || undefined}
          hint="Paste the job URL or the ID shown on the page."
          required
        />
      </div>
      <Select
        label="Reason"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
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
