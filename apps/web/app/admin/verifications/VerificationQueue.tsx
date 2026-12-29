'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { ShieldCheck } from 'lucide-react'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Field } from '@/components/ui/Field'
import { EmptyState, ErrorState } from '@/components/ui/States'
import { SkeletonCard } from '@/components/ui/Skeleton'
import { Tabs } from '@/components/ui/Tabs'
import { useApi } from '@/lib/use-api'
import { formatDate } from '@/lib/date-format'

type Verification = {
  id: string
  companyId: string
  companyName: string
  companySlug: string
  website: string | null
  status: 'pending' | 'verified' | 'rejected'
  riskSignals: Array<{ code: string; label: string; severity: 'info' | 'warning' | 'high' }>
  submittedAt: string
  reviewedAt: string | null
  decisionReason: string | null
  reviewerName: string | null
}

const TABS = [
  { id: 'pending', label: 'Pending' },
  { id: 'verified', label: 'Approved' },
  { id: 'rejected', label: 'Rejected' },
  { id: 'all', label: 'All' },
]

export function VerificationQueue() {
  const [tab, setTab] = useState('pending')
  const [query, setQuery] = useState('')
  const path = useMemo(() => {
    const params = new URLSearchParams({ pageSize: '50' })
    if (tab !== 'all') params.set('status', tab)
    if (query.trim()) params.set('q', query.trim())
    return `admin/verifications?${params.toString()}`
  }, [tab, query])
  const { data, loading, error, reload } = useApi<{ verifications: Verification[]; total: number }>(path)
  const rows = data?.verifications ?? []

  return (
    <div className="stack">
      <div className="spread" style={{ gap: 12, flexWrap: 'wrap' }}>
        <Tabs idBase="verification-status" label="Filter verifications" items={TABS} value={tab} onChange={setTab} />
        <div style={{ minWidth: 240 }}>
          <Field label="Search companies" value={query} placeholder="Company name" onChange={(e) => setQuery(e.target.value)} />
        </div>
      </div>

      {loading && !data ? (
        <>
          <SkeletonCard label="Loading verifications" />
          <SkeletonCard label="Loading verifications" />
        </>
      ) : error ? (
        <ErrorState
          title="Could not load verifications"
          description={error}
          action={
            <Button size="small" variant="secondary" onClick={reload}>
              Try again
            </Button>
          }
        />
      ) : rows.length === 0 ? (
        <EmptyState icon={ShieldCheck} title="Nothing in this queue" description="Verification submissions appear here as soon as employers submit them." />
      ) : (
        <div className="panel">
          <ul className="job-manage-list">
            {rows.map((verification) => {
              const high = verification.riskSignals.filter((signal) => signal.severity === 'high').length
              return (
                <li key={verification.id}>
                  <div style={{ flex: 1, minWidth: 240 }}>
                    <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                      <h2 style={{ fontSize: 16 }}>
                        <Link href={`/admin/verifications/${verification.id}`}>{verification.companyName}</Link>
                      </h2>
                      <Badge
                        tone={
                          verification.status === 'verified' ? 'success' : verification.status === 'pending' ? 'warning' : 'danger'
                        }
                      >
                        {verification.status === 'verified' ? 'Approved' : verification.status === 'pending' ? 'Pending' : 'Rejected'}
                      </Badge>
                      {high > 0 ? <Badge tone="danger">{high} high-risk signal{high === 1 ? '' : 's'}</Badge> : null}
                    </div>
                    <p className="small-text">
                      Submitted {formatDate(verification.submittedAt)}
                      {verification.website ? ` · ${verification.website}` : ''}
                      {verification.reviewerName ? ` · reviewed by ${verification.reviewerName}` : ''}
                    </p>
                    {verification.riskSignals.length > 0 ? (
                      <p className="small-text">
                        Signals: {verification.riskSignals.map((signal) => signal.label).join(' · ')}
                      </p>
                    ) : (
                      <p className="small-text">No automated risk signals.</p>
                    )}
                  </div>
                  <Button href={`/admin/verifications/${verification.id}`} size="small" variant="secondary">
                    {verification.status === 'pending' ? 'Review' : 'Open'}
                  </Button>
                </li>
              )
            })}
          </ul>
        </div>
      )}
      <p className="small-text">
        Showing {rows.length} of {data?.total ?? rows.length} verification{data?.total === 1 ? '' : 's'}.
      </p>
    </div>
  )
}
