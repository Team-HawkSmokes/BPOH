import type { Metadata } from 'next'
import { WorkspacePage } from '@/components/workspace/WorkspacePage'
import { SettingsPanels } from '@/components/settings/SettingsPanels'

export const metadata: Metadata = { title: 'Settings' }

export default function CandidateSettingsPage() {
  return (
    <WorkspacePage role="candidate" title="Settings" subtitle="Notification channels, data export and account deletion.">
      <SettingsPanels role="candidate" />
    </WorkspacePage>
  )
}
