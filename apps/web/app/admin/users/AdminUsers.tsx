'use client'

import { useMemo, useState } from 'react'
import { ShieldOff, ShieldCheck, Users } from 'lucide-react'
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

type User = {
  id: string
  fullName: string
  email: string
  role: 'candidate' | 'employer' | 'admin'
  status: 'active' | 'suspended' | 'pending_deletion'
  createdAt: string
  lastLoginAt: string | null
  applications: number
  companies: number
}

const TABS = [
  { id: 'active', label: 'Active' },
  { id: 'suspended', label: 'Suspended' },
  { id: 'pending_deletion', label: 'Pending deletion' },
  { id: 'all', label: 'All' },
]

export function AdminUsers() {
  const [tab, setTab] = useState('active')
  const [query, setQuery] = useState('')
  const path = useMemo(() => {
    const params = new URLSearchParams({ pageSize: '100' })
    if (tab !== 'all') params.set('status', tab)
    if (query.trim()) params.set('q', query.trim())
    return `admin/users?${params.toString()}`
  }, [tab, query])
  const { data, loading, error, reload } = useApi<{ users: User[]; total: number }>(path)
  const [target, setTarget] = useState<{ user: User; suspend: boolean } | null>(null)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  async function submit() {
    if (!target) return
    if (reason.trim().length < 3) {
      setActionError('Give a reason for the account change.')
      return
    }
    setBusy(true)
    setActionError(null)
    try {
      await api(`admin/users/${target.user.id}/suspend`, {
        method: 'POST',
        body: { suspend: target.suspend, reason: reason.trim() },
      })
      setNotice(target.suspend ? 'Account suspended and sessions ended.' : 'Account reinstated.')
      setTarget(null)
      setReason('')
      reload()
    } catch (err) {
      setActionError(messageOf(err))
    } finally {
      setBusy(false)
    }
  }

  const users = data?.users ?? []

  return (
    <div className="stack">
      {notice ? <Alert tone="success" title={notice} /> : null}
      <div className="spread" style={{ gap: 12, flexWrap: 'wrap' }}>
        <Tabs idBase="user-status" label="Filter users" items={TABS} value={tab} onChange={setTab} />
        <div style={{ minWidth: 240 }}>
          <Field label="Search users" value={query} placeholder="Name or email" onChange={(e) => setQuery(e.target.value)} />
        </div>
      </div>

      {loading && !data ? (
        <>
          <SkeletonCard label="Loading users" />
          <SkeletonCard label="Loading users" />
        </>
      ) : error ? (
        <ErrorState title="Could not load users" description={error} action={<Button size="small" variant="secondary" onClick={reload}>Try again</Button>} />
      ) : users.length === 0 ? (
        <EmptyState icon={Users} title="No users in this view" description="Change the status filter or search for a name or email." />
      ) : (
        <div className="panel">
          <ul className="job-manage-list">
            {users.map((user) => (
              <li key={user.id}>
                <div style={{ flex: 1, minWidth: 240 }}>
                  <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                    <b>{user.fullName}</b>
                    <Badge tone={user.role === 'admin' ? 'featured' : user.role === 'employer' ? 'process' : 'neutral'}>{user.role}</Badge>
                    <Badge tone={user.status === 'active' ? 'success' : user.status === 'pending_deletion' ? 'warning' : 'danger'}>
                      {user.status === 'pending_deletion' ? 'Pending deletion' : user.status}
                    </Badge>
                  </div>
                  <p className="small-text">
                    {user.email} · joined {formatDate(user.createdAt)}
                    {user.lastLoginAt ? ` · last login ${formatDate(user.lastLoginAt)}` : ''}
                  </p>
                  <p className="small-text">
                    {user.applications} application{user.applications === 1 ? '' : 's'} · {user.companies} compan
                    {user.companies === 1 ? 'y' : 'ies'}
                  </p>
                </div>
                {user.role !== 'admin' ? (
                  user.status === 'suspended' ? (
                    <Button
                      size="small"
                      variant="secondary"
                      onClick={() => {
                        setTarget({ user, suspend: false })
                        setReason('')
                        setActionError(null)
                      }}
                    >
                      <ShieldCheck size={14} aria-hidden="true" /> Reinstate
                    </Button>
                  ) : (
                    <Button
                      size="small"
                      variant="destructive"
                      onClick={() => {
                        setTarget({ user, suspend: true })
                        setReason('')
                        setActionError(null)
                      }}
                    >
                      <ShieldOff size={14} aria-hidden="true" /> Suspend
                    </Button>
                  )
                ) : (
                  <span className="small-text">Admin accounts cannot be suspended here.</span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className="small-text">
        Showing {users.length} of {data?.total ?? users.length} accounts. Suspension ends active sessions immediately and blocks
        sign-in.
      </p>

      <Modal
        open={target !== null}
        onClose={() => setTarget(null)}
        title={target?.suspend ? 'Suspend this account?' : 'Reinstate this account?'}
        eyebrow={target?.user.email}
        size="narrow"
        actions={
          <>
            <Button variant="secondary" onClick={() => setTarget(null)}>
              Cancel
            </Button>
            <Button variant={target?.suspend ? 'destructive' : 'primary'} onClick={submit} disabled={busy || reason.trim().length < 3}>
              {busy ? 'Saving...' : target?.suspend ? 'Suspend account' : 'Reinstate'}
            </Button>
          </>
        }
      >
        <div className="stack">
          {actionError ? <Alert tone="error" title="Could not update the account" description={actionError} iconSize={18} /> : null}
          <TextArea
            label="Reason (required)"
            value={reason}
            maxLength={2000}
            rows={4}
            hint="Stored on the immutable audit log."
            onChange={(e) => setReason(e.target.value)}
          />
        </div>
      </Modal>
    </div>
  )
}
