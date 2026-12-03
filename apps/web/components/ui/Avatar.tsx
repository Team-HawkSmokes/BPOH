import { cn } from '@/lib/cn'
import { initials } from '@/lib/format'

type AvatarProps = {
  name: string
  /** Signed image URL; falls back to initials when absent. */
  src?: string | null
  size?: 'sm' | 'md' | 'lg'
  className?: string
}

/** Round avatar with initials fallback. Decorative: the name is always shown next to it. */
export function Avatar({ name, src, size = 'md', className }: AvatarProps) {
  return (
    <span className={cn('avatar', size !== 'md' && size, className)} aria-hidden="true">
      {src ? (
        // Signed storage URLs are short-lived and per-user, so they bypass next/image optimisation.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" />
      ) : (
        initials(name)
      )}
    </span>
  )
}
