'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { LayoutGrid, List, Users } from 'lucide-react'
import { applicationStatusLabels, type ApplicationStatus } from '@remotebpo/shared'
import { Button } from '@/components/ui/Button'
import { DataTable } from '@/components/ui/DataTable'
import { Field, Select } from '@/components/ui/Field'
import { KanbanCard, KanbanColumn } from '@/components/ui/Kanban'
import { EmptyState, ErrorState } from '@/components/ui/States'
import { SkeletonCard } from '@/components/ui/Skeleton'
import { StatusChip } from '@/components/ui/StatusChip'
import { Tabs } from '@/components/ui/Tabs'
import { useApi } from '@/lib/use-api'
import { timeAgo, formatDate } from '@/lib/date-format'

type Snapshot = {
  fullName?: string
  headline?: string
  skills?: string[]
  languages?: Array<{ code: string; proficiency: string }>
  locationCity?: string
  locationCountry?: string
}

type Application = {
  id: string
  jobId: string
  jobTitle: string
  candidateId: string
  candidateName: string
  candidateEmail: string
  status: ApplicationStatus
  compatibilityScore: number | null
  appliedAt: string
  profileSnapshot: Snapshot | null
  typingSnapshot: { wpm: number; accuracy: number | null } | null
}

const BOARD: ApplicationStatus[] = ['applied', 'under_review', 'assessment', 'interview', 'offer', 'hired']
const TABS = [
  { id: 'group:active', label: 'Active' },
  { id: 'applied', label: 'Applied' },
  { id: 'under_review', label: 'Review' },
  { id: 'assessment', label: 'Assessment' },
  { id: 'interview', label: 'Interview' },
  { id: 'offer', label: 'Offer' },
  { id: 'hired', label: 'Hired' },
  { id: 'rejected', label: 'Rejected' },
  { id: 'all', label: 'All' },
]

export function EmployerApplicants() {
  const params = useSearchParams()
  const jobId = params.get('jobId') ?? ''
  const [tab, setTab] = useState('group:active')
  const [query, setQuery] = useState('')
  const [view, setView] = useState<'list' | 'board'>('list')
  const path = useMemo(() => {
    const search = new URLSearchParams({ pageSize: '100' })
    if (tab !== 'all') search.set('status', tab)
    if (jobId) search.set('jobId', jobId)
    if (query.trim()) search.set('q', query.trim())
    return `employer/applicants?${search.toString()}`
  }, [tab, jobId, query])
  const { data, loading, error, reload } = useApi<{ applications: Application[]; total: number }>(path)
  const applications = useMemo(() => data?.applications ?? [], [data])
  const jobs = useApi<{ jobs: Array<{ id: string; title: string }> }>('employer/jobs?pageSize=100')

  const grouped = useMemo(() => {
    const map = new Map<ApplicationStatus, Application[]>()
    for (const status of BOARD) map.set(status, [])
    for (const application of applications) {
      const bucket = map.get(application.status)
      if (bucket) bucket.push(application)
    }
    return map
  }, [applications])

  const filterSelect = (
    <Select
      label="Filter by job"
      value={jobId}
      options={[{ value: '', label: 'All jobs' }, ...(jobs.data?.jobs ?? []).map((job) => ({ value: job.id, label: job.title }))]}
      onChange={(e) => {
        const next = new URLSearchParams(params.toString())
        if (e.target.value) next.set('jobId', e.target.value)
        else next.delete('jobId')
        window.location.search = next.toString()
      }}
    />
  )

  return (
    <div className="stack">
      <div className="spread" style={{ gap: 12, flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <div style={{ flex: 1, minWidth: 240 }}>
          <Field
            label="Search applicants"
            value={query}
            placeholder="Name or email"
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <div style={{ minWidth: 220 }}>{filterSelect}</div>
        <div className="row" role="group" aria-label="Applicant view">
          <Button variant={view === 'list' ? 'primary' : 'secondary'} size="small" onClick={() => setView('list')}>
            <List size={15} aria-hidden="true" /> List
          </Button>
          <Button variant={view === 'board' ? 'primary' : 'secondary'} size="small" onClick={() => setView('board')}>
            <LayoutGrid size={15} aria-hidden="true" /> Board
          </Button>
        </div>
      </div>

      <Tabs idBase="applicant-status" label="Filter by stage" items={TABS} value={tab} onChange={setTab} />

      {loading && !data ? (
        <>
          <SkeletonCard label="Loading applicants" />
          <SkeletonCard label="Loading applicants" />
        </>
      ) : error ? (
        <ErrorState
          title="We could not load applicants"
          description={error}
          action={
            <Button size="small" variant="secondary" onClick={reload}>
              Try again
            </Button>
          }
        />
      ) : applications.length === 0 ? (
        <EmptyState
          icon={Users}
          title="No applicants in this view"
          description="Publish a verified role, or change the stage or job filter. Applications appear here the moment a candidate applies."
          action={
            <Button href="/employer/jobs" size="small" variant="secondary">
              Manage jobs
            </Button>
          }
        />
      ) : view === 'list' ? (
        <section className="panel">
          <DataTable
            caption="Applicants"
            rows={applications}
            rowKey={(row) => row.id}
            columns={[
              {
                key: 'candidate',
                header: 'Candidate',
                cell: (row) => (
                  <div>
                    <b>
                      <Link href={`/employer/applicants/${row.id}`}>{row.candidateName}</Link>
                    </b>
                    <small>{row.profileSnapshot?.headline ?? row.candidateEmail}</small>
                  </div>
                ),
              },
              { key: 'job', header: 'Job', cell: (row) => row.jobTitle },
              { key: 'status', header: 'Stage', cell: (row) => <StatusChip status={row.status} /> },
              {
                key: 'match',
                header: 'Match',
                cell: (row) => (row.compatibilityScore !== null ? `${row.compatibilityScore}%` : '-'),
              },
              {
                key: 'typing',
                header: 'Typing',
                cell: (row) => (row.typingSnapshot ? `${row.typingSnapshot.wpm} WPM` : 'No test'),
              },
              { key: 'applied', header: 'Applied', cell: (row) => formatDate(row.appliedAt) },
              {
                key: 'open',
                header: 'Open',
                srOnlyHeader: true,
                cell: (row) => (
                  <Button href={`/employer/applicants/${row.id}`} size="small" variant="secondary">
                    Review
                  </Button>
                ),
              },
            ]}
          />
        </section>
      ) : (
        <div className="kanban">
          {BOARD.map((status) => {
            const items = grouped.get(status) ?? []
            return (
              <KanbanColumn key={status} status={status} count={items.length}>
                {items.length === 0 ? (
                  <li className="small-text">No applicants</li>
                ) : (
                  items.map((application) => (
                    <KanbanCard
                      key={application.id}
                      card={{
                        id: application.id,
                        href: `/employer/applicants/${application.id}`,
                        name: application.candidateName,
                        subtitle: application.profileSnapshot?.headline ?? application.jobTitle,
                        match: application.compatibilityScore ?? 0,
                        typingWpm: application.typingSnapshot?.wpm,
                        tags: (application.profileSnapshot?.skills ?? []).slice(0, 2),
                        appliedLabel: timeAgo(application.appliedAt),
                      }}
                    />
                  ))
                )}
              </KanbanColumn>
            )
          })}
        </div>
      )}

      <p className="small-text">
        Showing {applications.length} of {data?.total ?? applications.length} applications. Stage names match{' '}
        {Object.values(applicationStatusLabels).join(', ')}.
      </p>
    </div>
  )
}
