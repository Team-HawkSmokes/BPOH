'use client'

import { useMemo, useState } from 'react'
import { AlertTriangle, CheckCircle2, Flag } from 'lucide-react'
import { api, messageOf } from '@/lib/api'
import { Alert } from '@/components/ui/Alert'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Field, TextArea } from '@/components/ui/Field'
import { Modal } from '@/components/ui/Modal'
import { EmptyState, ErrorState } from '@/components/ui/States'
import { SkeletonCard } from '@/components/ui/Skeleton'
import { Tabs } from '@/components/ui/Tabs'
import { useApi } from '@/lib/use-api'
import { formatDate } from '@/lib/date-format'

type Report = {
  id: string
  reporterName: string | null
  targetType: string
  targetId: string
  targetLabel: string
  reason: string
  reasonLabel: string
  details: string | null
  status: 'open' | 'in_review' | 'resolved' | 'dismissed'
  resolutionNote: string | null
  slaDueAt: string
  overdue: boolean
  createdAt: string
}

const TABS = [
  { id: 'open', label: 'Open' },
  { id: 'in_review', label: 'In review' },
  { id: 'resolved', label: 'Resolved' },
  { id: 'dismissed', label: 'Dismissed' },
  { id: 'all', label: 'All' },
]

type Action = 'take_down' | 'suspend_user' | 'dismiss'

export function AdminReports() {
  const [tab, setTab] = useState('open')
  const [query, setQuery] = useState('')
  const path = useMemo(() => {
    const params = new URLSearchParams({ pageSize: '50' })
    if (tab !== 'all') params.set('status', tab)
    if (query.trim()) params.set('q', query.trim())
    return `admin/reports?${params.toString()}`
  }, [tab, query])
  const { data, loading, error, reload } = useApi<{ reports: Report[]; total: number }>(path)
  const [target, setTarget] = useState<Report | null>(null)
  const [action, setAction] = useState<Action>('take_down')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  function open(report: Report) {
    setTarget(report)
    setAction(report.targetType === 'user' ? 'suspend_user' : 'take_down')
    setNote('')
    setActionError(null)
  }

  async function resolve() {
    if (!target) return
    setBusy(true)
    setActionError(null)
    try {
      await api(`admin/reports/${target.id}/resolve`, { method: 'POST', body: { action, note: note.trim() || undefined } })
      setNotice(
        action === 'dismiss'
          ? 'Report dismissed. The reporter has been notified.'
          : action === 'suspend_user'
            ? 'Account suspended and the reporter notified.'
            : 'Content taken down and the reporter notified.',
      )
      setTarget(null)
      reload()
    } catch (err) {
      setActionError(messageOf(err))
    } finally {
      setBusy(false)
    }
  }

  const reports = data?.reports ?? []

  return (
    <div className="stack">
      {notice ? <Alert tone="success" title={notice} /> : null}
      <div className="spread" style={{ gap: 12, flexWrap: 'wrap' }}>
        <Tabs idBase="report-status" label="Filter reports" items={TABS} value={tab} onChange={setTab} />
        <div style={{ minWidth: 240 }}>
          <Field label="Search reports" value={query} placeholder="Details or reason" onChange={(e) => setQuery(e.target.value)} />
        </div>
      </div>

      {loading && !data ? (
        <>
          <SkeletonCard label="Loading reports" />
          <SkeletonCard label="Loading reports" />
        </>
      ) : error ? (
        <ErrorState title="Could not load reports" description={error} action={<Button size="small" variant="secondary" onClick={reload}>Try again</Button>} />
      ) : reports.length === 0 ? (
        <EmptyState icon={Flag} title="Nothing in this inbox" description="Reports from candidates and employers appear here with a 24-hour response target." />
      ) : (
        <div className="stack">
          {reports.map((report) => (
            <article key={report.id} className="panel">
              <div className="panel-pad stack">
                <div className="spread" style={{ flexWrap: 'wrap', gap: 8 }}>
                  <div>
                    <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                      <b>{report.reasonLabel}</b>
                      <Badge tone={report.targetType === 'job' ? 'process' : report.targetType === 'company' ? 'mode' : 'neutral'}>
                        {report.targetType}
                      </Badge>
                      {report.overdue ? (
                        <Badge tone="danger">
                          <AlertTriangle size={12} aria-hidden="true" /> Overdue
                        </Badge>
                      ) : report.status === 'open' || report.status === 'in_review' ? (
                        <Badge tone="warning">Due {formatDate(report.slaDueAt)}</Badge>
                      ) : (
                        <Badge tone="success">{report.status}</Badge>
                      )}
                    </div>
                    <p className="small-text">
                      Target: {report.targetLabel} · reported by {report.reporterName ?? 'anonymous'} · {formatDate(report.createdAt)}
                    </p>
                  </div>
                  {report.status === 'open' || report.status === 'in_review' ? (
                    <Button size="small" variant="secondary" onClick={() => open(report)}>
                      Resolve
                    </Button>
                  ) : null}
                </div>
                {report.details ? <p style={{ whiteSpace: 'pre-line' }}>{report.details}</p> : null}
                {report.resolutionNote ? <p className="small-text">Resolution: {report.resolutionNote}</p> : null}
              </div>
            </article>
          ))}
        </div>
      )}
      <p className="small-text">
        Showing {reports.length} of {data?.total ?? reports.length} reports, ordered by open status and SLA due date.
      </p>

      <Modal
        open={target !== null}
        onClose={() => setTarget(null)}
        title="Resolve report"
        eyebrow={target ? `${target.reasonLabel} · ${target.targetLabel}` : ''}
        actions={
          <>
            <Button variant="secondary" onClick={() => setTarget(null)}>
              Cancel
            </Button>
            <Button variant={action === 'dismiss' ? 'primary' : 'destructive'} onClick={resolve} disabled={busy}>
              {busy ? 'Saving...' : action === 'dismiss' ? 'Dismiss report' : action === 'suspend_user' ? 'Suspend account' : 'Take down content'}
            </Button>
          </>
        }
      >
        <div className="stack">
          {actionError ? <Alert tone="error" title="Could not resolve the report" description={actionError} iconSize={18} /> : null}
          <div className="stack" role="radiogroup" aria-label="Resolution action">
            {target?.targetType !== 'user' ? (
              <label className="radio-row">
                <input
                  type="radio"
                  name="action"
                  checked={action === 'take_down'}
                  onChange={() => setAction('take_down')}
                />
                <span>
                  <b>Take down the content</b>
                  <small>Archive the job, reject the company, remove the review or redact the message.</small>
                </span>
              </label>
            ) : null}
            <label className="radio-row">
              <input
                type="radio"
                name="action"
                checked={action === 'suspend_user'}
                onChange={() => setAction('suspend_user')}
              />
              <span>
                <b>Suspend the account</b>
                <small>Blocks sign-in and ends active sessions for the responsible user.</small>
              </span>
            </label>
            <label className="radio-row">
              <input type="radio" name="action" checked={action === 'dismiss'} onChange={() => setAction('dismiss')} />
              <span>
                <b>Dismiss the report</b>
                <small>No policy violation found. The reporter is notified.</small>
              </span>
            </label>
          </div>
          <TextArea
            label="Resolution note (optional, shared with the reporter)"
            value={note}
            maxLength={2000}
            rows={4}
            onChange={(e) => setNote(e.target.value)}
          />
          <p className="small-text">
            <CheckCircle2 size={13} aria-hidden="true" style={{ verticalAlign: -2 }} /> This action writes an immutable audit row
            with your account, the report and the note.
          </p>
        </div>
      </Modal>
    </div>
  )
}
