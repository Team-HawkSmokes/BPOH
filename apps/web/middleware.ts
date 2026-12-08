import { NextResponse, type NextRequest } from 'next/server'
import { forwardedHeaders, isHttps } from '@/lib/forwarding'
import {
  ACCESS_COOKIE,
  REFRESH_COOKIE,
  clearSessionCookies,
  refreshSessionShared,
  writeSessionCookies,
  type ApiSession,
} from '@/lib/session-cookies'

/**
 * Runs before every page and `/api/backend` request.
 *
 * 1. Session refresh: the access cookie expires with its token (1 hour) while the refresh cookie
 *    lasts 30 days. When only the refresh cookie is left, exchange it for a new session, store the
 *    new cookies and pass the new access token on to this same request, so server components and
 *    the API proxy see the signed-in user instead of a guest.
 * 2. Route guard for the workspace areas. It only checks that a session exists; the API (and each
 *    workspace layout) verifies the token and role on every request, so a forged cookie cannot grant
 *    access. Unauthenticated visitors are sent to /login with a `next` return path.
 */
const API_URL = (process.env.API_URL ?? 'http://localhost:4000').replace(/\/+$/, '')
const PROTECTED = ['/candidate', '/employer', '/admin', '/messages', '/settings']

export async function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl
  const secure = isHttps(request.headers, request.url)
  const access = request.cookies.get(ACCESS_COOKIE)?.value
  const refresh = request.cookies.get(REFRESH_COOKIE)?.value

  let refreshed: ApiSession | null = null
  let signedOut = false
  if (!access && refresh) {
    try {
      refreshed = await refreshSessionShared(API_URL, refresh, forwardedHeaders(request.headers, request.url))
      signedOut = refreshed === null
    } catch {
      // The API is unreachable: keep the cookies and let the page render its own error state.
    }
  }
  if (refreshed) {
    // RequestCookies.set rewrites the request's Cookie header, which NextResponse.next forwards.
    request.cookies.set(ACCESS_COOKIE, refreshed.accessToken)
    request.cookies.set(REFRESH_COOKIE, refreshed.refreshToken)
  } else if (signedOut) {
    request.cookies.delete(REFRESH_COOKIE)
  }

  const hasSession = Boolean(access || refreshed || (refresh && !signedOut))
  const isProtected = PROTECTED.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))

  let response: NextResponse
  if (isProtected && !hasSession) {
    const url = request.nextUrl.clone()
    url.pathname = '/login'
    url.search = ''
    url.searchParams.set('next', `${pathname}${search}`)
    response = NextResponse.redirect(url)
  } else {
    response = NextResponse.next({ request: { headers: request.headers } })
  }

  if (refreshed) writeSessionCookies(response.cookies, refreshed, secure)
  else if (signedOut) clearSessionCookies(response.cookies, secure)
  return response
}

export const config = {
  // Everything except build assets and static metadata files.
  matcher: ['/((?!_next/static|_next/image|favicon\\.ico|icon\\.png|robots\\.txt|sitemap\\.xml).*)'],
}
