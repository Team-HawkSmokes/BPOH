'use client'

import { useMemo, useState } from 'react'
import { FileText } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { DataTable } from '@/components/ui/DataTable'
import { Field } from '@/components/ui/Field'
import { EmptyState, ErrorState } from '@/components/ui/States'
import { SkeletonCard } from '@/components/ui/Skeleton'
import { useApi } from '@/lib/use-api'
import { formatDate } from '@/lib/date-format'

type Entry = {
  id: string
  actorId: string | null
  actorName: string | null
  action: string
  targetType: string | null
  targetId: string | null
  metadata: Record<string, unknown> | null
  ip: string | null
  createdAt: string
}

export function AuditLog() {
  const [actor, setActor] = useState('')
  const [action, setAction] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [page, setPage] = useState(1)
  const path = useMemo(() => {
    const params = new URLSearchParams({ pageSize: '50', page: String(page) })
    if (actor.trim()) params.set('actor', actor.trim())
    if (action.trim()) params.set('action', action.trim())
    if (from) params.set('from', from)
    if (to) params.set('to', to)
    return `admin/audit-log?${params.toString()}`
  }, [actor, action, from, to, page])
  const { data, loading, error, reload } = useApi<{ entries: Entry[]; total: number }>(path)
  const entries = data?.entries ?? []
  const pages = Math.max(1, Math.ceil((data?.total ?? 0) / 50))

  function reset() {
    setActor('')
    setAction('')
    setFrom('')
    setTo('')
    setPage(1)
  }

  return (
    <div className="stack">
      <section className="panel">
        <div className="panel-head">
          <div>
            <h2>Filters</h2>
            <p>The audit log is append-only. Entries cannot be edited or deleted from this screen.</p>
          </div>
          <Button variant="ghost" size="small" onClick={reset}>
            Clear
          </Button>
        </div>
        <div className="panel-pad form-grid">
          <Field label="Actor" value={actor} placeholder="Name or user id" onChange={(e) => { setActor(e.target.value); setPage(1) }} />
          <Field label="Action prefix" value={action} placeholder="e.g. job. or report." onChange={(e) => { setAction(e.target.value); setPage(1) }} />
          <Field label="From" type="date" value={from} onChange={(e) => { setFrom(e.target.value); setPage(1) }} />
          <Field label="To" type="date" value={to} onChange={(e) => { setTo(e.target.value); setPage(1) }} />
        </div>
      </section>

      {loading && !data ? (
        <SkeletonCard label="Loading audit log" />
      ) : error ? (
        <ErrorState title="Could not load the audit log" description={error} action={<Button size="small" variant="secondary" onClick={reload}>Try again</Button>} />
      ) : entries.length === 0 ? (
        <EmptyState icon={FileText} title="No audit entries" description="Try a wider date range or clear the filters." />
      ) : (
        <section className="panel">
          <DataTable
            caption="Audit log"
            rows={entries}
            rowKey={(row) => row.id}
            columns={[
              { key: 'time', header: 'When', cell: (row) => formatDate(row.createdAt) },
              { key: 'actor', header: 'Actor', cell: (row) => row.actorName ?? row.actorId ?? 'system' },
              { key: 'action', header: 'Action', cell: (row) => <code>{row.action}</code> },
              {
                key: 'target',
                header: 'Target',
                cell: (row) => (row.targetType ? `${row.targetType}:${row.targetId?.slice(0, 8) ?? ''}` : '-'),
              },
              {
                key: 'metadata',
                header: 'Metadata',
                cell: (row) => (
                  <details>
                    <summary className="small-text">View</summary>
                    <pre className="audit-metadata">{JSON.stringify(row.metadata ?? {}, null, 2)}</pre>
                  </details>
                ),
              },
              { key: 'ip', header: 'IP', cell: (row) => row.ip ?? '-' },
            ]}
          />
        </section>
      )}

      <div className="spread">
        <p className="small-text">
          Page {page} of {pages} · {data?.total ?? 0} entries
        </p>
        <div className="row">
          <Button variant="secondary" size="small" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
            Previous
          </Button>
          <Button variant="secondary" size="small" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>
            Next
          </Button>
        </div>
      </div>
    </div>
  )
}
