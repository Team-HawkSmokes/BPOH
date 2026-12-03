import type { Metadata } from 'next'
import { WorkspacePage } from '@/components/workspace/WorkspacePage'
import { ProfileEditor } from './ProfileEditor'

export const metadata: Metadata = { title: 'Profile' }

export default function CandidateProfilePage() {
  return (
    <WorkspacePage
      role="candidate"
      title="Profile and onboarding"
      subtitle="Autosaved as you go. A complete profile unlocks stronger matches and every application snapshot."
    >
      <ProfileEditor />
    </WorkspacePage>
  )
}
