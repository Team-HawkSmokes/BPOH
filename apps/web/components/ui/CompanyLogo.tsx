import { cn } from '@/lib/cn'
import { initials, logoTint } from '@/lib/format'

type CompanyLogoProps = {
  name: string
  /** Signed logo URL; initials on a tint are shown when absent. */
  src?: string | null
  size?: 'small' | 'default' | 'large' | 'xlarge'
}

const SIZE_CLASS = { small: 'small-logo', default: '', large: 'large', xlarge: 'xlarge' } as const

/** Company logo tile (export: .company-logo). Decorative: the company name is always shown next to it. */
export function CompanyLogo({ name, src, size = 'default' }: CompanyLogoProps) {
  return (
    <div
      className={cn('company-logo', SIZE_CLASS[size])}
      style={src ? undefined : { background: logoTint(name) }}
      aria-hidden="true"
    >
      {src ? (
        // Signed storage URLs are short-lived, so they bypass next/image optimisation.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" />
      ) : (
        initials(name)
      )}
    </div>
  )
}
