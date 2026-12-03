import Link from 'next/link'
import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode } from 'react'
import { cn } from '@/lib/cn'

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'destructive'

type CommonProps = {
  variant?: ButtonVariant
  size?: 'default' | 'small'
  wide?: boolean
  className?: string
  children: ReactNode
}

type AsButton = CommonProps & ButtonHTMLAttributes<HTMLButtonElement> & { href?: undefined }
type AsLink = CommonProps & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> & { href: string }

export type ButtonProps = AsButton | AsLink

function classes({ variant = 'primary', size = 'default', wide, className }: CommonProps) {
  return cn('btn', variant, size === 'small' && 'small', wide && 'wide', className)
}

/** Primary / secondary / ghost / destructive button. Pass `href` to render a link styled as a button. */
export function Button(props: ButtonProps) {
  if (props.href !== undefined) {
    const { variant, size, wide, className, children, href, ...rest } = props
    return (
      <Link href={href} className={classes({ variant, size, wide, className, children })} {...rest}>
        {children}
      </Link>
    )
  }
  const { variant, size, wide, className, children, type = 'button', ...rest } = props
  return (
    <button type={type} className={classes({ variant, size, wide, className, children })} {...rest}>
      {children}
    </button>
  )
}
