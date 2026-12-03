import { SkeletonCard } from '@/components/ui/Skeleton'

/** Route-level fallback for the job listing while the database query streams. */
export default function JobsLoading() {
  return (
    <div className="page-shell">
      <div className="stack">
        <SkeletonCard label="Loading job results" />
        <SkeletonCard label="Loading job results" />
        <SkeletonCard label="Loading job results" />
      </div>
    </div>
  )
}
