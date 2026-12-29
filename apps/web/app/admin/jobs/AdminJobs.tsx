'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { BriefcaseBusiness, RotateCcw, ShieldAlert } from 'lucide-react'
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

type Job = {
  id: string
  title: string
  slug: string
  status: string
  takedownReason: string | null
  publishedAt: string | null
  createdAt: string
  companyId: string
  companyName: string
  verificationStatus: string
  openReports: number
}

const TABS = [
  { id: 'all', label: 'All' },
  { id: 'published', label: 'Published' },
  { id: 'archived', label: 'Taken down' },
  { id: 'draft', label: 'Draft' },
  { id: 'paused', label: 'Paused' },
  { id: 'closed', label: 'Closed' },
]

export function AdminJobs() {
  const [tab, setTab] = useState('all')
  const [query, setQuery] = useState('')
  const path = useMemo(() => {
    const params = new URLSearchParams({ pageSize: '100' })
    if (tab !== 'all') params.set('status', tab)
    if (query.trim()) params.set('q', query.trim())
    return `admin/jobs?${params.toString()}`
  }, [tab, query])
  const { data, loading, error, reload } = useApi<{ jobs: Job[]; total: number }>(path)
  const [target, setTarget] = useState<{ job: Job; action: 'take_down' | 'restore' } | null>(null)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  async function moderate() {
    if (!target) return
    if (target.action === 'take_down' && reason.trim().length < 3) {
      setActionError('Give a reason so the employer knows what to fix.')
      return
    }
    setBusy(true)
    setActionError(null)
    try {
      await api(`admin/jobs/${target.job.id}/moderate`, {
        method: 'POST',
        body: { action: target.action, reason: reason.trim() || 'Restored after review' },
      })
      setNotice(target.action === 'take_down' ? 'Job taken down and archived.' : 'Job restored to draft.')
      setTarget(null)
      setReason('')
      reload()
    } catch (err) {
      setActionError(messageOf(err))
    } finally {
      setBusy(false)
    }
  }

  const jobs = data?.jobs ?? []

  return (
    <div className="stack">
      {notice ? <Alert tone="success" title={notice} /> : null}
      <div className="spread" style={{ gap: 12, flexWrap: 'wrap' }}>
        <Tabs idBase="admin-job-status" label="Filter jobs" items={TABS} value={tab} onChange={setTab} />
        <div style={{ minWidth: 240 }}>
          <Field label="Search jobs" value={query} placeholder="Job title or company" onChange={(e) => setQuery(e.target.value)} />
        </div>
      </div>

      {loading && !data ? (
        <>
          <SkeletonCard label="Loading jobs" />
          <SkeletonCard label="Loading jobs" />
        </>
      ) : error ? (
        <ErrorState title="Could not load jobs" description={error} action={<Button size="small" variant="secondary" onClick={reload}>Try again</Button>} />
      ) : jobs.length === 0 ? (
        <EmptyState icon={BriefcaseBusiness} title="No jobs in this view" description="Change the filter or search for a company." />
      ) : (
        <div className="panel">
          <ul className="job-manage-list">
            {jobs.map((job) => (
              <li key={job.id}>
                <div style={{ flex: 1, minWidth: 240 }}>
                  <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                    <h2 style={{ fontSize: 16 }}>
                      <Link href={`/jobs/${job.slug}`} target="_blank">
                        {job.title}
                      </Link>
                    </h2>
                    <Badge tone={job.status === 'published' ? 'success' : job.status === 'archived' ? 'danger' : 'neutral'}>
                      {job.status}
                    </Badge>
                    {job.openReports > 0 ? (
                      <Badge tone="warning">
                        <ShieldAlert size={12} aria-hidden="true" /> {job.openReports} open report{job.openReports === 1 ? '' : 's'}
                      </Badge>
                    ) : null}
                  </div>
                  <p className="small-text">
                    {job.companyName} · created {formatDate(job.createdAt)}
                    {job.publishedAt ? ` · published ${formatDate(job.publishedAt)}` : ''}
                  </p>
                  {job.takedownReason ? <p className="small-text">Taken down: {job.takedownReason}</p> : null}
                </div>
                {job.status === 'archived' ? (
                  <Button
                    size="small"
                    variant="secondary"
                    onClick={() => {
                      setTarget({ job, action: 'restore' })
                      setReason('')
                      setActionError(null)
                    }}
                  >
                    <RotateCcw size={14} aria-hidden="true" /> Restore
                  </Button>
                ) : (
                  <Button
                    size="small"
                    variant="destructive"
                    onClick={() => {
                      setTarget({ job, action: 'take_down' })
                      setReason('')
                      setActionError(null)
                    }}
                  >
                    Take down
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      <p className="small-text">
        Taking a job down archives it and hides it from search. Restoring returns it to draft so the employer can fix and
        republish it.
      </p>

      <Modal
        open={target !== null}
        onClose={() => setTarget(null)}
        title={target?.action === 'take_down' ? 'Take this job down?' : 'Restore this job?'}
        eyebrow={target?.job.title}
        size="narrow"
        actions={
          <>
            <Button variant="secondary" onClick={() => setTarget(null)}>
              Cancel
            </Button>
            <Button
              variant={target?.action === 'take_down' ? 'destructive' : 'primary'}
              onClick={moderate}
              disabled={busy || (target?.action === 'take_down' && reason.trim().length < 3)}
            >
              {busy ? 'Saving...' : target?.action === 'take_down' ? 'Take down' : 'Restore'}
            </Button>
          </>
        }
      >
        <div className="stack">
          {actionError ? <Alert tone="error" title="Could not update the job" description={actionError} iconSize={18} /> : null}
          <TextArea
            label={target?.action === 'take_down' ? 'Reason (required)' : 'Note (optional)'}
            value={reason}
            maxLength={2000}
            rows={4}
            hint={
              target?.action === 'take_down'
                ? 'The employer sees this in the notification and audit log.'
                : 'Recorded on the audit log.'
            }
            onChange={(e) => setReason(e.target.value)}
          />
        </div>
      </Modal>
    </div>
  )
}
