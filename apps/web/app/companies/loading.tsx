import { SkeletonCard } from '@/components/ui/Skeleton'

/** Route-level fallback for the company directory while the query streams. */
export default function CompaniesLoading() {
  return (
    <div className="page-shell">
      <div className="stack">
        <SkeletonCard label="Loading companies" />
        <SkeletonCard label="Loading companies" />
        <SkeletonCard label="Loading companies" />
      </div>
    </div>
  )
}
