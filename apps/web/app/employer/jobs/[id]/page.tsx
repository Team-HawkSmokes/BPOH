import type { Metadata } from 'next'
import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import { WorkspacePage } from '@/components/workspace/WorkspacePage'
import { JobForm } from '../JobForm'

export const metadata: Metadata = { title: 'Edit job' }

export default async function EditJobPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return (
    <WorkspacePage
      role="employer"
      title="Edit job"
      subtitle="Changes autosave on drafts. Published roles must be reopened before editing."
      actions={
        <Link href="/employer/jobs" className="small-text" style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
          <ArrowLeft size={15} aria-hidden="true" /> All jobs
        </Link>
      }
    >
      <JobForm jobId={id} />
    </WorkspacePage>
  )
}
