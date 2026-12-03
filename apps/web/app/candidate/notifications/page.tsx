import type { Metadata } from 'next'
import { WorkspacePage } from '@/components/workspace/WorkspacePage'
import { NotificationCentre } from '@/components/notifications/NotificationCentre'

export const metadata: Metadata = { title: 'Notifications' }

export default function CandidateNotificationsPage() {
  return (
    <WorkspacePage role="candidate" title="Notifications" subtitle="Application updates, messages and security notices.">
      <NotificationCentre role="candidate" />
    </WorkspacePage>
  )
}
