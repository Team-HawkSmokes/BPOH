import {
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Eye,
  Gift,
  Send,
  Undo2,
  XCircle,
  type LucideIcon,
} from 'lucide-react'
import { applicationStatusLabels, type ApplicationStatus } from '@remotebpo/shared'

const STATUS_ICONS: Record<ApplicationStatus, LucideIcon> = {
  applied: Send,
  under_review: Eye,
  assessment: ClipboardCheck,
  interview: CalendarClock,
  offer: Gift,
  hired: CheckCircle2,
  rejected: XCircle,
  withdrawn: Undo2,
}

/** Application status chip. Meaning is carried by label + icon, never by colour alone (BUILD_SPEC §4). */
export function StatusChip({ status }: { status: ApplicationStatus }) {
  const Icon = STATUS_ICONS[status]
  return (
    <span className={`badge status-${status}`}>
      <Icon size={12} aria-hidden="true" />
      {applicationStatusLabels[status]}
    </span>
  )
}
