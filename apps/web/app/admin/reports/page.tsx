import type { Metadata } from 'next'
import { WorkspacePage } from '@/components/workspace/WorkspacePage'
import { AdminReports } from './AdminReports'

export const metadata: Metadata = { title: 'Reports' }

export default function AdminReportsPage() {
  return (
    <WorkspacePage role="admin" title="Reports inbox" subtitle="Every report has a 24-hour response target. Resolve with a clear note.">
      <AdminReports />
    </WorkspacePage>
  )
}
