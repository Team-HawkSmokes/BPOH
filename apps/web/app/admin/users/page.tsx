import type { Metadata } from 'next'
import { WorkspacePage } from '@/components/workspace/WorkspacePage'
import { AdminUsers } from './AdminUsers'

export const metadata: Metadata = { title: 'Users' }

export default function AdminUsersPage() {
  return (
    <WorkspacePage role="admin" title="Users" subtitle="Accounts, roles and suspension history across the marketplace.">
      <AdminUsers />
    </WorkspacePage>
  )
}
