import type { CSSProperties } from 'react'

type ProgressRingProps = {
  /** 0-100 */
  value: number
  /** sm = job-detail match (64px), md = hero match ring (104px), lg = dashboard profile strength (78px). */
  size?: 'sm' | 'md' | 'lg'
  /** Accessible description, e.g. "94% job match". */
  label: string
  /** Optional caption under the number (md only, e.g. "job match"). */
  caption?: string
}

/** Circular progress drawn with a conic gradient so the arc is proportional to `value`. */
export function ProgressRing({ value, size = 'sm', label, caption }: ProgressRingProps) {
  const pct = Math.round(Math.min(Math.max(value, 0), 100))
  return (
    <div className={`progress-ring ${size}`} style={{ '--value': pct } as CSSProperties} role="img" aria-label={label}>
      <div aria-hidden="true">
        {size === 'md' ? (
          <>
            <b>{pct}%</b>
            {caption ? <span>{caption}</span> : null}
          </>
        ) : size === 'lg' ? (
          pct
        ) : (
          `${pct}%`
        )}
      </div>
    </div>
  )
}
