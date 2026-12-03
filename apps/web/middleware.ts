import { NextResponse, type NextRequest } from 'next/server'

/**
 * Route guard for the workspace areas. It only checks that a session cookie exists; the API (and
 * each workspace layout) verifies the token and role on every request, so a forged cookie cannot
 * grant access. Unauthenticated visitors are sent to /login with a `next` return path.
 */
const PROTECTED = ['/candidate', '/employer', '/admin', '/messages', '/settings']

export function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl
  const isProtected = PROTECTED.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))
  if (!isProtected) return NextResponse.next()

  const hasSession = Boolean(request.cookies.get('rb_access')?.value || request.cookies.get('rb_refresh')?.value)
  if (hasSession) return NextResponse.next()

  const url = request.nextUrl.clone()
  url.pathname = '/login'
  url.search = ''
  url.searchParams.set('next', `${pathname}${search}`)
  return NextResponse.redirect(url)
}

export const config = {
  matcher: ['/candidate/:path*', '/employer/:path*', '/admin/:path*', '/messages/:path*', '/settings/:path*'],
}
