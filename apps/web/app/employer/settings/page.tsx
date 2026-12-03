import type { Metadata } from 'next'
import { WorkspacePage } from '@/components/workspace/WorkspacePage'
import { SettingsPanels } from '@/components/settings/SettingsPanels'

export const metadata: Metadata = { title: 'Settings' }

export default function EmployerSettingsPage() {
  return (
    <WorkspacePage role="employer" title="Settings" subtitle="Notification channels, two-step verification, data export and deletion.">
      <SettingsPanels role="employer" />
    </WorkspacePage>
  )
}
