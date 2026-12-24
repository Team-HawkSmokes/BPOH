import { NextResponse, type NextRequest } from 'next/server'
import { needsRefresh } from './lib/session'

/**
 * Route guard for the workspace areas. It only checks that a session cookie exists; the API (and
 * each workspace layout) verifies the token and role on every request, so a forged cookie cannot
 * grant access. Unauthenticated visitors are sent to /login with a `next` return path.
 */
const PROTECTED = ['/candidate', '/employer', '/admin', '/messages', '/settings']

export function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl
  const requestHeaders = new Headers(request.headers)
  requestHeaders.set('x-bpoh-return-to', pathname + search)
  if (request.cookies.get('rb_refresh')?.value && needsRefresh(request.cookies.get('rb_access')?.value)) {
    const url = request.nextUrl.clone()
    url.pathname = '/api/session/refresh'
    url.search = ''
    url.searchParams.set('next', pathname + search)
    const response = NextResponse.redirect(url)
    response.headers.set('Cache-Control', 'no-store')
    return response
  }
  const isProtected = PROTECTED.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))
  if (!isProtected) return NextResponse.next({ request: { headers: requestHeaders } })

  const hasSession = Boolean(request.cookies.get('rb_access')?.value || request.cookies.get('rb_refresh')?.value)
  if (hasSession) return NextResponse.next({ request: { headers: requestHeaders } })

  const url = request.nextUrl.clone()
  url.pathname = '/login'
  url.search = ''
  url.searchParams.set('next', `${pathname}${search}`)
  return NextResponse.redirect(url)
}

export const config = {
  matcher: ['/', '/jobs/:path*', '/companies/:path*', '/for-employers', '/about', '/safety', '/privacy', '/terms', '/login', '/register', '/mfa', '/candidate/:path*', '/employer/:path*', '/admin/:path*', '/messages/:path*', '/settings/:path*'],
}
