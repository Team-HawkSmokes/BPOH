import { SkeletonCard } from '@/components/ui/Skeleton'

/** Route-level fallback for the applications list while the query streams. */
export default function ApplicationsLoading() {
  return (
    <div className="page-shell">
      <div className="stack">
        <SkeletonCard label="Loading applications" />
        <SkeletonCard label="Loading applications" />
        <SkeletonCard label="Loading applications" />
      </div>
    </div>
  )
}
