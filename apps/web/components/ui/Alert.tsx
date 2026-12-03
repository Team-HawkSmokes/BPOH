import type { ReactNode } from 'react'
import { AlertTriangle, CheckCircle2, Flag, Info, type LucideIcon } from 'lucide-react'
import { cn } from '@/lib/cn'

export type AlertTone = 'info' | 'success' | 'warn' | 'error'

const ICONS = { info: Info, success: CheckCircle2, warn: AlertTriangle, error: Flag } as const

type AlertProps = {
  tone?: AlertTone
  title: string
  description?: ReactNode
  /** Trailing action (e.g. "Create alert" button). */
  action?: ReactNode
  /** Overrides the tone's default icon. */
  icon?: LucideIcon
  /** Icon size in px; the export's kit alerts use 24, the jobs alert banner 18. */
  iconSize?: number
  className?: string
}

/** Inline alert. Errors use role="alert" (assertive); other tones use role="status". */
export function Alert({ tone = 'info', title, description, action, icon, iconSize = 24, className }: AlertProps) {
  const Icon = icon ?? ICONS[tone]
  return (
    <div className={cn('alert', tone, className)} role={tone === 'error' ? 'alert' : 'status'}>
      <Icon size={iconSize} aria-hidden="true" />
      <span>
        <b>{title}</b>
        {description ? <small>{description}</small> : null}
      </span>
      {action}
    </div>
  )
}
