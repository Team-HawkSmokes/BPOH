'use client'

import { useMemo, useState } from 'react'
import { EyeOff, RotateCcw, Star, Trash2 } from 'lucide-react'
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

type Review = {
  id: string
  companyId: string
  companyName: string
  applicationId: string
  candidateId: string
  candidateName: string
  paymentReliability: number
  training: number
  management: number
  rating: number
  comment: string | null
  status: 'published' | 'hidden' | 'removed'
  createdAt: string
}

const TABS = [
  { id: 'published', label: 'Published' },
  { id: 'hidden', label: 'Hidden' },
  { id: 'removed', label: 'Removed' },
  { id: 'all', label: 'All' },
]

export function AdminReviews() {
  const [tab, setTab] = useState('published')
  const [query, setQuery] = useState('')
  const path = useMemo(() => {
    const params = new URLSearchParams({ pageSize: '50' })
    if (tab !== 'all') params.set('status', tab)
    if (query.trim()) params.set('q', query.trim())
    return `admin/reviews?${params.toString()}`
  }, [tab, query])
  const { data, loading, error, reload } = useApi<{ reviews: Review[] }>(path)
  const [target, setTarget] = useState<{ review: Review; action: 'hide' | 'remove' | 'restore' } | null>(null)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  async function moderate() {
    if (!target) return
    if (reason.trim().length < 3) {
      setActionError('Give a reason for the moderation decision.')
      return
    }
    setBusy(true)
    setActionError(null)
    try {
      await api(`admin/reviews/${target.review.id}/moderate`, {
        method: 'POST',
        body: { action: target.action, reason: reason.trim() },
      })
      setNotice(
        target.action === 'hide'
          ? 'Review hidden from the public company page.'
          : target.action === 'remove'
            ? 'Review removed.'
            : 'Review restored to published.',
      )
      setTarget(null)
      setReason('')
      reload()
    } catch (err) {
      setActionError(messageOf(err))
    } finally {
      setBusy(false)
    }
  }

  const reviews = data?.reviews ?? []

  return (
    <div className="stack">
      {notice ? <Alert tone="success" title={notice} /> : null}
      <div className="spread" style={{ gap: 12, flexWrap: 'wrap' }}>
        <Tabs idBase="admin-review-status" label="Filter reviews" items={TABS} value={tab} onChange={setTab} />
        <div style={{ minWidth: 240 }}>
          <Field label="Search reviews" value={query} placeholder="Company or comment" onChange={(e) => setQuery(e.target.value)} />
        </div>
      </div>

      {loading && !data ? (
        <>
          <SkeletonCard label="Loading reviews" />
          <SkeletonCard label="Loading reviews" />
        </>
      ) : error ? (
        <ErrorState title="Could not load reviews" description={error} action={<Button size="small" variant="secondary" onClick={reload}>Try again</Button>} />
      ) : reviews.length === 0 ? (
        <EmptyState icon={Star} title="No reviews in this view" description="Only candidates who were hired can review a company." />
      ) : (
        <div className="stack">
          {reviews.map((review) => (
            <article key={review.id} className="panel">
              <div className="panel-pad stack">
                <div className="spread" style={{ flexWrap: 'wrap', gap: 8 }}>
                  <div>
                    <b>{review.companyName}</b>
                    <p className="small-text">
                      {review.candidateName} · {formatDate(review.createdAt)} · rating {review.rating.toFixed(2)}/5
                    </p>
                  </div>
                  <Badge tone={review.status === 'published' ? 'success' : review.status === 'hidden' ? 'warning' : 'danger'}>
                    {review.status}
                  </Badge>
                </div>
                <div className="badge-row">
                  <Badge>Pay {review.paymentReliability}/5</Badge>
                  <Badge>Training {review.training}/5</Badge>
                  <Badge>Management {review.management}/5</Badge>
                </div>
                {review.comment ? <p style={{ whiteSpace: 'pre-line' }}>{review.comment}</p> : <p className="small-text">No comment.</p>}
                <div className="row">
                  {review.status !== 'hidden' ? (
                    <Button size="small" variant="secondary" onClick={() => { setTarget({ review, action: 'hide' }); setReason(''); setActionError(null) }}>
                      <EyeOff size={14} aria-hidden="true" /> Hide
                    </Button>
                  ) : null}
                  {review.status !== 'removed' ? (
                    <Button size="small" variant="destructive" onClick={() => { setTarget({ review, action: 'remove' }); setReason(''); setActionError(null) }}>
                      <Trash2 size={14} aria-hidden="true" /> Remove
                    </Button>
                  ) : null}
                  {review.status !== 'published' ? (
                    <Button size="small" onClick={() => { setTarget({ review, action: 'restore' }); setReason(''); setActionError(null) }}>
                      <RotateCcw size={14} aria-hidden="true" /> Restore
                    </Button>
                  ) : null}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      <Modal
        open={target !== null}
        onClose={() => setTarget(null)}
        title={
          target?.action === 'hide'
            ? 'Hide this review?'
            : target?.action === 'remove'
              ? 'Remove this review?'
              : 'Restore this review?'
        }
        eyebrow={target?.review.companyName}
        size="narrow"
        actions={
          <>
            <Button variant="secondary" onClick={() => setTarget(null)}>
              Cancel
            </Button>
            <Button
              variant={target?.action === 'remove' ? 'destructive' : 'primary'}
              onClick={moderate}
              disabled={busy || reason.trim().length < 3}
            >
              {busy ? 'Saving...' : 'Confirm'}
            </Button>
          </>
        }
      >
        <div className="stack">
          {actionError ? <Alert tone="error" title="Could not moderate the review" description={actionError} iconSize={18} /> : null}
          <p className="small-text">
            Hidden reviews disappear from the company page but stay in the admin record. Removed reviews stay in the audit log.
          </p>
          <TextArea
            label="Reason (required)"
            value={reason}
            maxLength={2000}
            rows={4}
            hint="Only administrators see the reason unless you choose to share it."
            onChange={(e) => setReason(e.target.value)}
          />
        </div>
      </Modal>
    </div>
  )
}
