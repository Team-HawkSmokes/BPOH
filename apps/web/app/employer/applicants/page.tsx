import { Suspense } from 'react'
import type { Metadata } from 'next'
import { WorkspacePage } from '@/components/workspace/WorkspacePage'
import { EmployerApplicants } from './EmployerApplicants'

export const metadata: Metadata = { title: 'Applicants' }

export default function EmployerApplicantsPage() {
  return (
    <WorkspacePage
      role="employer"
      title="Applicants"
      subtitle="Every applicant across your roles, with a list view and a stage board."
    >
      <Suspense fallback={<p className="small-text">Loading applicants...</p>}>
        <EmployerApplicants />
      </Suspense>
    </WorkspacePage>
  )
}
