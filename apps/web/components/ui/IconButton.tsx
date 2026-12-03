import Link from 'next/link'
import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { cn } from '@/lib/cn'

type IconButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'aria-label' | 'children'> & {
  /** Accessible name. Required: icon-only buttons must always be labelled. */
  label: string
  icon: ReactNode
  /** `outlined` = bordered white button; `compact` = 28px visual size with a 44px hit area. */
  appearance?: 'plain' | 'outlined'
  compact?: boolean
  /** Optional numeric badge (e.g. unread count). */
  count?: number
}

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { label, icon, appearance = 'plain', compact, count, className, type = 'button', ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      aria-label={count ? undefined : label}
      className={cn('icon-button', appearance === 'outlined' && 'outlined', compact && 'compact', className)}
      {...rest}
    >
      {icon}
      {count ? <CountLabel label={label} count={count} /> : null}
    </button>
  )
})

/**
 * With a visible count the accessible name comes from content ("Notifications 3 unread"),
 * so the visible number is part of the name (WCAG 2.5.3 label in name).
 */
function CountLabel({ label, count }: { label: string; count: number }) {
  return (
    <>
      <span className="sr-only">{label} </span>
      <span className="count-dot">
        {count > 99 ? '99+' : count}
        <span className="sr-only"> unread</span>
      </span>
    </>
  )
}

type IconLinkProps = {
  href: string
  label: string
  icon: ReactNode
  appearance?: 'plain' | 'outlined'
  compact?: boolean
  count?: number
  className?: string
}

/** Icon-only link with the same look as IconButton. */
export function IconLink({ href, label, icon, appearance = 'plain', compact, count, className }: IconLinkProps) {
  return (
    <Link
      href={href}
      aria-label={count ? undefined : label}
      className={cn('icon-button', appearance === 'outlined' && 'outlined', compact && 'compact', className)}
    >
      {icon}
      {count ? <CountLabel label={label} count={count} /> : null}
    </Link>
  )
}
