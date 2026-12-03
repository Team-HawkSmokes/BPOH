import Link from 'next/link'
import { ArrowLeft, ArrowRight } from 'lucide-react'

type PaginationProps = {
  page: number
  totalPages: number
  /** Builds the URL for a page so pagination works as plain links / URL query params. */
  getHref: (page: number) => string
  label?: string
}

/** Pages to show: first, last, current +/- 1, with gaps marked as null. */
export function pageWindow(page: number, totalPages: number): Array<number | null> {
  const pages = new Set<number>([1, totalPages, page - 1, page, page + 1])
  const sorted = [...pages].filter((p) => p >= 1 && p <= totalPages).sort((a, b) => a - b)
  const out: Array<number | null> = []
  for (const p of sorted) {
    const prev = out[out.length - 1]
    if (typeof prev === 'number' && p - prev > 1) out.push(null)
    out.push(p)
  }
  return out
}

/** Link-based pagination (export: .pagination). Renders nothing for a single page. */
export function Pagination({ page, totalPages, getHref, label = 'Pagination' }: PaginationProps) {
  if (totalPages <= 1) return null
  const current = Math.min(Math.max(page, 1), totalPages)
  return (
    <nav className="pagination" aria-label={label}>
      {current > 1 ? (
        <Link href={getHref(current - 1)} aria-label="Previous page" rel="prev">
          <ArrowLeft size={20} aria-hidden="true" />
        </Link>
      ) : (
        <span className="pagination-disabled" aria-hidden="true">
          <ArrowLeft size={20} />
        </span>
      )}
      {pageWindow(current, totalPages).map((p, i) =>
        p === null ? (
          <span key={`gap-${i}`} className="pagination-gap" aria-hidden="true">
            …
          </span>
        ) : (
          <Link
            key={p}
            href={getHref(p)}
            aria-label={`Page ${p}`}
            aria-current={p === current ? 'page' : undefined}
          >
            {p}
          </Link>
        ),
      )}
      {current < totalPages ? (
        <Link href={getHref(current + 1)} aria-label="Next page" rel="next">
          <ArrowRight size={20} aria-hidden="true" />
        </Link>
      ) : (
        <span className="pagination-disabled" aria-hidden="true">
          <ArrowRight size={20} />
        </span>
      )}
    </nav>
  )
}
