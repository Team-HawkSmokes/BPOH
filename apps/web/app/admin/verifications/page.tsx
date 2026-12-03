import type { Metadata } from 'next'
import { WorkspacePage } from '@/components/workspace/WorkspacePage'
import { VerificationQueue } from './VerificationQueue'

export const metadata: Metadata = { title: 'Verifications' }

export default function AdminVerificationsPage() {
  return (
    <WorkspacePage
      role="admin"
      title="Company verifications"
      subtitle="Check documents, website and risk signals before approving a company."
    >
      <VerificationQueue />
    </WorkspacePage>
  )
}
