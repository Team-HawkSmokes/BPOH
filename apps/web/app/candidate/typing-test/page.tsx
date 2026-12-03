import type { Metadata } from 'next'
import { WorkspacePage } from '@/components/workspace/WorkspacePage'
import { TypingTest } from './TypingTest'

export const metadata: Metadata = { title: 'Typing test' }

export default function TypingTestPage() {
  return (
    <WorkspacePage
      role="candidate"
      title="Typing test"
      subtitle="A verified two-minute score that travels with every application."
    >
      <TypingTest />
    </WorkspacePage>
  )
}
