import type { Metadata } from 'next'
import { WorkspacePage } from '@/components/workspace/WorkspacePage'
import { Button } from '@/components/ui/Button'
import { ApplicationList } from './ApplicationList'

export const metadata: Metadata = { title: 'Applications' }

export default function CandidateApplicationsPage() {
  return (
    <WorkspacePage
      role="candidate"
      title="Applications"
      subtitle="Every application, its current status and the full history behind it."
      actions={
        <Button href="/jobs" size="small" variant="secondary">
          Find more roles
        </Button>
      }
    >
      <ApplicationList />
    </WorkspacePage>
  )
}
