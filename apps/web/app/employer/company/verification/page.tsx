import type { Metadata } from 'next'
import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import { WorkspacePage } from '@/components/workspace/WorkspacePage'
import { VerificationPanel } from './VerificationPanel'

export const metadata: Metadata = { title: 'Company verification' }

export default function VerificationPage() {
  return (
    <WorkspacePage
      role="employer"
      title="Company verification"
      subtitle="Submit business documents once. Verification unlocks publishing and the verified badge."
      actions={
        <Link href="/employer/company" className="small-text" style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
          <ArrowLeft size={15} aria-hidden="true" /> Company profile
        </Link>
      }
    >
      <VerificationPanel />
    </WorkspacePage>
  )
}
