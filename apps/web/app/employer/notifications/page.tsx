import type { Metadata } from 'next'
import { WorkspacePage } from '@/components/workspace/WorkspacePage'
import { NotificationCentre } from '@/components/notifications/NotificationCentre'

export const metadata: Metadata = { title: 'Notifications' }

export default function EmployerNotificationsPage() {
  return (
    <WorkspacePage role="employer" title="Notifications" subtitle="New applicants, candidate replies and verification decisions.">
      <NotificationCentre role="employer" />
    </WorkspacePage>
  )
}
