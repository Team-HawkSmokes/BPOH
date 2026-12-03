import type { Metadata } from 'next'
import { WorkspacePage } from '@/components/workspace/WorkspacePage'
import { Button } from '@/components/ui/Button'
import { EmployerJobs } from './EmployerJobs'

export const metadata: Metadata = { title: 'My jobs' }

export default function EmployerJobsPage() {
  return (
    <WorkspacePage
      role="employer"
      title="My jobs"
      subtitle="Publish, pause, close and duplicate roles. Drafts autosave."
      actions={
        <Button href="/employer/jobs/new" size="small">
          Post a job
        </Button>
      }
    >
      <EmployerJobs />
    </WorkspacePage>
  )
}
