'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { ArrowRight, BriefcaseBusiness } from 'lucide-react'
import { applicationStatusLabels, type ApplicationStatus } from '@remotebpo/shared'
import { Button } from '@/components/ui/Button'
import { EmptyState, ErrorState } from '@/components/ui/States'
import { SkeletonCard } from '@/components/ui/Skeleton'
import { StatusChip } from '@/components/ui/StatusChip'
import { Tabs } from '@/components/ui/Tabs'
import { useApi } from '@/lib/use-api'
import { formatDate } from '@/lib/date-format'

type Application = {
  id: string
  jobTitle: string
  jobSlug: string
  companyName: string
  status: ApplicationStatus
  compatibilityScore: number | null
  appliedAt: string
}

const TABS = [
  { id: 'all', label: 'All' },
  { id: 'active', label: 'Active' },
  { id: 'interview', label: 'Interview' },
  { id: 'offer', label: 'Offer' },
  { id: 'hired', label: 'Hired' },
  { id: 'rejected', label: 'Rejected' },
  { id: 'withdrawn', label: 'Withdrawn' },
]

const ACTIVE: ApplicationStatus[] = ['applied', 'under_review', 'assessment', 'interview', 'offer']

export function ApplicationList() {
  const { data, loading, error, reload } = useApi<{ applications: Application[] }>('applications')
  const [tab, setTab] = useState('all')
  const applications = useMemo(() => data?.applications ?? [], [data])

  const filtered = useMemo(() => {
    if (tab === 'all') return applications
    if (tab === 'active') return applications.filter((a) => ACTIVE.includes(a.status))
    return applications.filter((a) => a.status === tab)
  }, [applications, tab])

  if (loading && !data) {
    return (
      <div className="stack">
        <SkeletonCard label="Loading applications" />
        <SkeletonCard label="Loading applications" />
      </div>
    )
  }
  if (error) {
    return (
      <ErrorState
        title="We could not load your applications"
        description={error}
        action={
          <Button size="small" variant="secondary" onClick={reload}>
            Try again
          </Button>
        }
      />
    )
  }

  return (
    <div className="stack">
      <Tabs
        idBase="applications"
        label="Filter applications by status"
        items={TABS.map((item) => ({
          ...item,
          count: item.id === 'all' ? applications.length : undefined,
        }))}
        value={tab}
        onChange={setTab}
      />

      {filtered.length === 0 ? (
        <EmptyState
          icon={BriefcaseBusiness}
          title={tab === 'all' ? 'No applications yet' : `No ${tab} applications`}
          description={
            tab === 'all'
              ? 'When you apply to a verified role it appears here with every status change.'
              : 'Try another tab, or apply to a new role.'
          }
          action={
            <Button href="/jobs" size="small">
              Browse verified jobs
            </Button>
          }
        />
      ) : (
        <div className="stack">
          {filtered.map((application) => (
            <article key={application.id} className="panel">
              <div className="panel-pad" style={{ display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap' }}>
                <div style={{ flex: 1, minWidth: 200 }}>
                  <small className="muted">{application.companyName}</small>
                  <h2 style={{ fontSize: 17, margin: '4px 0 6px' }}>
                    <Link href={`/candidate/applications/${application.id}`}>{application.jobTitle}</Link>
                  </h2>
                  <div className="row" style={{ gap: 12 }}>
                    <StatusChip status={application.status} />
                    <span className="small-text">Applied {formatDate(application.appliedAt)}</span>
                    {application.compatibilityScore !== null ? (
                      <span className="small-text">{application.compatibilityScore}% match</span>
                    ) : null}
                  </div>
                </div>
                <Button href={`/candidate/applications/${application.id}`} size="small" variant="secondary">
                  View application <ArrowRight size={14} aria-hidden="true" />
                </Button>
              </div>
            </article>
          ))}
        </div>
      )}

      <p className="small-text">
        Status names are shared across the marketplace: {Object.values(applicationStatusLabels).join(', ')}.
      </p>
    </div>
  )
}
