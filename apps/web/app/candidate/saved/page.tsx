import type { Metadata } from 'next'
import { WorkspacePage } from '@/components/workspace/WorkspacePage'
import { Button } from '@/components/ui/Button'
import { SavedJobs } from './SavedJobs'

export const metadata: Metadata = { title: 'Saved jobs and searches' }

export default function CandidateSavedPage() {
  return (
    <WorkspacePage
      role="candidate"
      title="Saved jobs"
      subtitle="Your shortlist and saved searches, with alert frequency in one place."
      actions={
        <Button href="/jobs" size="small" variant="secondary">
          Find jobs
        </Button>
      }
    >
      <SavedJobs />
    </WorkspacePage>
  )
}
