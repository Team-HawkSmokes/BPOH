import type { Metadata } from 'next'
import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import { WorkspacePage } from '@/components/workspace/WorkspacePage'
import { JobForm } from '../JobForm'

export const metadata: Metadata = { title: 'New job' }

export default function NewJobPage() {
  return (
    <WorkspacePage
      role="employer"
      title="Post a job"
      subtitle="Five steps, autosaved. Publish when every required field is complete."
      actions={
        <Link href="/employer/jobs" className="small-text" style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
          <ArrowLeft size={15} aria-hidden="true" /> All jobs
        </Link>
      }
    >
      <JobForm />
    </WorkspacePage>
  )
}
