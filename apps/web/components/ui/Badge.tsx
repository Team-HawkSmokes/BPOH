import type { ReactNode } from 'react'
import { ShieldCheck, Wifi } from 'lucide-react'
import { cn } from '@/lib/cn'

/**
 * Badge tones from the export. `process` and `mode` are used on job cards for process type and work mode;
 * `verified` / `remote` carry their own icon via the helpers below.
 */
export type BadgeTone = 'neutral' | 'verified' | 'remote' | 'process' | 'mode' | 'featured' | 'success' | 'warning' | 'danger'

export function Badge({ tone = 'neutral', children, className }: { tone?: BadgeTone; children: ReactNode; className?: string }) {
  return <span className={cn('badge', tone !== 'neutral' && tone !== 'mode' && tone, className)}>{children}</span>
}

export function VerifiedBadge({ label = 'Verified' }: { label?: string }) {
  return (
    <Badge tone="verified">
      <ShieldCheck size={12} aria-hidden="true" /> {label}
    </Badge>
  )
}

export function RemoteBadge({ label = 'Remote' }: { label?: string }) {
  return (
    <Badge tone="remote">
      <Wifi size={12} aria-hidden="true" /> {label}
    </Badge>
  )
}
