import type { Metadata } from 'next'
import { WorkspacePage } from '@/components/workspace/WorkspacePage'
import { AdminReviews } from './AdminReviews'

export const metadata: Metadata = { title: 'Review moderation' }

export default function AdminReviewsPage() {
  return (
    <WorkspacePage role="admin" title="Review moderation" subtitle="Hide or remove reviews that break policy, and restore them on appeal.">
      <AdminReviews />
    </WorkspacePage>
  )
}
