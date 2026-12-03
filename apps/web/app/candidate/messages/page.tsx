import { Suspense } from 'react'
import type { Metadata } from 'next'
import { WorkspacePage } from '@/components/workspace/WorkspacePage'
import { Messenger } from '@/components/messaging/Messenger'

export const metadata: Metadata = { title: 'Messages' }

export default function CandidateMessagesPage() {
  return (
    <WorkspacePage role="candidate" title="Messages" subtitle="Conversations with employers, tied to your applications.">
      <Suspense fallback={<p className="small-text">Loading conversations...</p>}>
        <Messenger basePath="/candidate/messages" />
      </Suspense>
    </WorkspacePage>
  )
}
