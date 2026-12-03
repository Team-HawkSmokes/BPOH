import type { Metadata } from 'next'
import { WorkspacePage } from '@/components/workspace/WorkspacePage'
import { AuditLog } from './AuditLog'

export const metadata: Metadata = { title: 'Audit log' }

export default function AdminAuditLogPage() {
  return (
    <WorkspacePage role="admin" title="Audit log" subtitle="Every moderation, verification and account action, in order and attributable.">
      <AuditLog />
    </WorkspacePage>
  )
}
