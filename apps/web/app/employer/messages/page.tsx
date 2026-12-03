import { Suspense } from 'react'
import type { Metadata } from 'next'
import { WorkspacePage } from '@/components/workspace/WorkspacePage'
import { Messenger } from '@/components/messaging/Messenger'

export const metadata: Metadata = { title: 'Messages' }

export default function EmployerMessagesPage() {
  return (
    <WorkspacePage role="employer" title="Messages" subtitle="Conversations with applicants, tied to their applications.">
      <Suspense fallback={<p className="small-text">Loading conversations...</p>}>
        <Messenger basePath="/employer/messages" />
      </Suspense>
    </WorkspacePage>
  )
}
