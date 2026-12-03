import type { ReactNode } from 'react'
import { AlertTriangle, Search, Wifi, type LucideIcon } from 'lucide-react'
import { cn } from '@/lib/cn'

type StateProps = {
  title: string
  description?: string
  icon?: LucideIcon
  /** Action element (usually a small secondary Button). */
  action?: ReactNode
  className?: string
}

/** Empty state from the UI kit ("No jobs match these filters"). */
export function EmptyState({ title, description, icon: Icon = Search, action, className }: StateProps) {
  return (
    <div className={cn('state-card empty', className)}>
      <Icon aria-hidden="true" />
      <b>{title}</b>
      {description ? <p>{description}</p> : null}
      {action}
    </div>
  )
}

/**
 * Error / recovery state from the UI kit. `variant="offline"` uses the kit's offline copy style.
 * Rendered with role="alert" so screen readers announce it.
 */
export function ErrorState({
  title,
  description,
  icon,
  action,
  variant = 'error',
  className,
  headingLevel,
}: StateProps & { variant?: 'error' | 'offline'; headingLevel?: 1 | 2 }) {
  const Icon = icon ?? (variant === 'offline' ? Wifi : AlertTriangle)
  const Heading = headingLevel === 1 ? 'h1' : headingLevel === 2 ? 'h2' : 'b'
  return (
    <div className={cn('state-card empty', variant === 'error' && 'error', className)} role="alert">
      <Icon aria-hidden="true" />
      <Heading style={headingLevel ? { fontSize: headingLevel === 1 ? 22 : 16 } : undefined}>{title}</Heading>
      {description ? <p>{description}</p> : null}
      {action}
    </div>
  )
}
