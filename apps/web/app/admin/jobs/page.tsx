import type { Metadata } from 'next'
import { WorkspacePage } from '@/components/workspace/WorkspacePage'
import { AdminJobs } from './AdminJobs'

export const metadata: Metadata = { title: 'Job moderation' }

export default function AdminJobsPage() {
  return (
    <WorkspacePage role="admin" title="Job moderation" subtitle="Take down misleading or unsafe listings, and restore them when fixed.">
      <AdminJobs />
    </WorkspacePage>
  )
}
