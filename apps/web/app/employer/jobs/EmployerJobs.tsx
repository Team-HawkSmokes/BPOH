'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { BriefcaseBusiness, Copy, Pause, Play, Plus, Square } from 'lucide-react'
import { jobStatusLabels, type JobStatus, type JobSummary } from '@remotebpo/shared'
import { api, messageOf } from '@/lib/api'
import { Alert } from '@/components/ui/Alert'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Field } from '@/components/ui/Field'
import { EmptyState, ErrorState } from '@/components/ui/States'
import { SkeletonCard } from '@/components/ui/Skeleton'
import { Tabs } from '@/components/ui/Tabs'
import { useApi } from '@/lib/use-api'
import { formatDate } from '@/lib/date-format'

type Job = JobSummary & { status?: JobStatus }

const TABS = [
  { id: 'all', label: 'All' },
  { id: 'published', label: 'Published' },
  { id: 'draft', label: 'Drafts' },
  { id: 'paused', label: 'Paused' },
  { id: 'closed', label: 'Closed' },
]

export function EmployerJobs() {
  const [tab, setTab] = useState('all')
  const [query, setQuery] = useState('')
  const status = tab === 'all' ? undefined : tab
  const path = useMemo(() => {
    const params = new URLSearchParams({ pageSize: '50' })
    if (status) params.set('status', status)
    if (query.trim()) params.set('q', query.trim())
    return `employer/jobs?${params.toString()}`
  }, [status, query])
  const { data, loading, error, reload } = useApi<{ jobs: Job[]; total: number }>(path)
  const [busy, setBusy] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  async function lifecycle(job: Job, action: 'publish' | 'pause' | 'close' | 'reopen') {
    setBusy(job.id)
    setActionError(null)
    setNotice(null)
    try {
      await api(`employer/jobs/${job.id}/lifecycle`, { method: 'POST', body: { action } })
      setNotice(
        action === 'publish'
          ? 'Job published. Candidates can now find it.'
          : action === 'pause'
            ? 'Job paused and hidden from search.'
            : action === 'close'
              ? 'Job closed to new applications.'
              : 'Job reopened as a draft.',
      )
      reload()
    } catch (err) {
      setActionError(messageOf(err))
    } finally {
      setBusy(null)
    }
  }

  async function duplicate(job: Job) {
    setBusy(job.id)
    setActionError(null)
    try {
      const created = await api<Job>(`employer/jobs/${job.id}/duplicate`, { method: 'POST' })
      setNotice('Draft duplicated. Open it to edit and publish.')
      reload()
      window.location.assign(`/employer/jobs/${created.id}`)
    } catch (err) {
      setActionError(messageOf(err))
    } finally {
      setBusy(null)
    }
  }

  const jobs = data?.jobs ?? []

  return (
    <div className="stack">
      {notice ? <Alert tone="success" title={notice} /> : null}
      {actionError ? <Alert tone="error" title="Could not update the job" description={actionError} iconSize={18} /> : null}

      <div className="spread" style={{ gap: 12, flexWrap: 'wrap' }}>
        <Tabs
          idBase="employer-jobs"
          label="Filter jobs by status"
          items={TABS}
          value={tab}
          onChange={setTab}
        />
        <div style={{ minWidth: 240 }}>
          <Field
            label="Search jobs"
            value={query}
            placeholder="Search by title"
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
      </div>

      {loading && !data ? (
        <>
          <SkeletonCard label="Loading jobs" />
          <SkeletonCard label="Loading jobs" />
        </>
      ) : error ? (
        <ErrorState
          title="We could not load your jobs"
          description={error}
          action={
            <Button size="small" variant="secondary" onClick={reload}>
              Try again
            </Button>
          }
        />
      ) : jobs.length === 0 ? (
        <EmptyState
          icon={BriefcaseBusiness}
          title={tab === 'all' ? 'No jobs yet' : `No ${tab} jobs`}
          description="Post a role to start receiving verified applicants. Drafts autosave so you can finish later."
          action={
            <Button href="/employer/jobs/new" size="small">
              <Plus size={15} aria-hidden="true" /> Post a job
            </Button>
          }
        />
      ) : (
        <div className="panel">
          <ul className="job-manage-list">
            {jobs.map((job) => (
              <li key={job.id}>
                <div style={{ flex: 1, minWidth: 220 }}>
                  <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                    <h2 style={{ fontSize: 16 }}>
                      <Link href={`/employer/jobs/${job.id}`}>{job.title}</Link>
                    </h2>
                    <Badge tone={statusTone(job.status)}>{job.status ? jobStatusLabels[job.status] : 'Draft'}</Badge>
                    {job.feeFlagged ? <Badge tone="warning">Under review</Badge> : null}
                  </div>
                  <p className="small-text">
                    {job.applicantCount ?? 0} applicants · created {formatDate(job.createdAt)}
                    {job.publishedAt ? ` · published ${formatDate(job.publishedAt)}` : ''}
                    {job.expiresAt ? ` · expires ${formatDate(job.expiresAt)}` : ''}
                  </p>
                </div>
                <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                  <Button href={`/employer/applicants?jobId=${job.id}`} size="small" variant="ghost">
                    Applicants
                  </Button>
                  <Button href={`/employer/jobs/${job.id}`} size="small" variant="secondary">
                    Edit
                  </Button>
                  {job.status === 'draft' ? (
                    <Button size="small" onClick={() => lifecycle(job, 'publish')} disabled={busy === job.id}>
                      <Play size={14} aria-hidden="true" /> Publish
                    </Button>
                  ) : null}
                  {job.status === 'published' ? (
                    <Button variant="secondary" size="small" onClick={() => lifecycle(job, 'pause')} disabled={busy === job.id}>
                      <Pause size={14} aria-hidden="true" /> Pause
                    </Button>
                  ) : null}
                  {job.status === 'paused' ? (
                    <Button size="small" onClick={() => lifecycle(job, 'publish')} disabled={busy === job.id}>
                      <Play size={14} aria-hidden="true" /> Resume
                    </Button>
                  ) : null}
                  {job.status === 'published' || job.status === 'paused' ? (
                    <Button variant="secondary" size="small" onClick={() => lifecycle(job, 'close')} disabled={busy === job.id}>
                      <Square size={13} aria-hidden="true" /> Close
                    </Button>
                  ) : null}
                  {job.status === 'closed' ? (
                    <Button variant="secondary" size="small" onClick={() => lifecycle(job, 'reopen')} disabled={busy === job.id}>
                      Reopen
                    </Button>
                  ) : null}
                  <Button variant="ghost" size="small" onClick={() => duplicate(job)} disabled={busy === job.id}>
                    <Copy size={14} aria-hidden="true" /> Duplicate
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      <p className="small-text">
        Publishing requires a verified company. Paused and closed jobs disappear from search but keep their applicants and
        history.
      </p>
    </div>
  )
}

function statusTone(status: JobStatus | undefined): 'success' | 'warning' | 'neutral' | 'featured' {
  switch (status) {
    case 'published':
      return 'success'
    case 'paused':
      return 'warning'
    case 'closed':
    case 'archived':
      return 'neutral'
    default:
      return 'featured'
  }
}
