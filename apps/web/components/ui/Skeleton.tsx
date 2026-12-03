import { cn } from '@/lib/cn'

/** Single skeleton shape. Purely visual; wrap groups in <SkeletonCard> which announces "Loading". */
export function Skeleton({ shape = 'line', className }: { shape?: 'line' | 'short' | 'circle' | 'block'; className?: string }) {
  return <div className={cn('skeleton', shape !== 'line' && shape, className)} aria-hidden="true" />
}

/** The UI kit's loading card: avatar + two lines + content block. */
export function SkeletonCard({ label = 'Loading' }: { label?: string }) {
  return (
    <div className="state-card" role="status" aria-live="polite">
      <span className="sr-only">{label}</span>
      <Skeleton shape="circle" />
      <div>
        <Skeleton />
        <Skeleton shape="short" />
      </div>
      <Skeleton shape="block" />
    </div>
  )
}
