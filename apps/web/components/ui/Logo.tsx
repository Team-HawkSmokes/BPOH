import Link from 'next/link'

/** Brand mark + wordmark. Always links home; accessible name "RemoteBPO Hub home" starts with the visible text. */
export function Logo({ href = '/' }: { href?: string }) {
  return (
    <Link href={href} className="logo">
      <span className="logo-mark" aria-hidden="true">
        R
      </span>
      <span>
        RemoteBPO <b>Hub</b>
        <span className="sr-only"> home</span>
      </span>
    </Link>
  )
}
