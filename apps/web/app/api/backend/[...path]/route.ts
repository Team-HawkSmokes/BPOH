import { NextRequest, NextResponse } from 'next/server'
import { forwardedHeaders, isHttps } from '@/lib/forwarding'
import { mergeCookies } from '@/lib/session'
import {
  ACCESS_COOKIE,
  REFRESH_COOKIE,
  RefreshUnavailableError,
  clearSessionCookies,
  refreshSessionShared,
  writeSessionCookies,
  type ApiSession,
} from '@/lib/session-cookies'

/**
 * Same-origin proxy between the browser and the Express API.
 *
 * - Keeps access/refresh tokens in httpOnly, SameSite=Lax cookies (never in JS), Secure on https.
 * - Rejects cross-site writes, then injects the double-submit CSRF header.
 * - Forwards Set-Cookie from the API (e.g. `rb_csrf`) and strips token fields from JSON bodies.
 * - Restores the session once when the API rejects the access token (middleware.ts already refreshes
 *   one that is missing or expired; this covers a token the API refuses for another reason).
 *
 * The browser only ever talks to this origin; the API can stay on a private network in production.
 */

const API_URL = (process.env.API_URL ?? 'http://localhost:4000').replace(/\/+$/, '')
const SAFE = new Set(['GET', 'HEAD', 'OPTIONS'])
/** Auth routes that need a session, so a 401 means "expired" rather than "wrong credentials". */
const SESSION_AUTH_ROUTES = new Set(['auth/me', 'auth/mfa/setup', 'auth/mfa/verify', 'auth/logout', 'auth/logout-all'])

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type Context = { params: Promise<{ path: string[] }> }

export async function GET(req: NextRequest, ctx: Context) {
  return proxy(req, await ctx.params)
}
export async function POST(req: NextRequest, ctx: Context) {
  return proxy(req, await ctx.params)
}
export async function PUT(req: NextRequest, ctx: Context) {
  return proxy(req, await ctx.params)
}
export async function PATCH(req: NextRequest, ctx: Context) {
  return proxy(req, await ctx.params)
}
export async function DELETE(req: NextRequest, ctx: Context) {
  return proxy(req, await ctx.params)
}

function failure(status: number, code: string, message: string) {
  return NextResponse.json({ error: { code, message } }, { status, headers: { 'cache-control': 'no-store' } })
}

async function proxy(req: NextRequest, params: { path: string[] }) {
  const method = req.method.toUpperCase()
  // Only the same-origin browser app may turn its CSRF cookie into an upstream header.
  // Compare against the request's Host header: `nextUrl.origin` reflects the socket we listen
  // on in the standalone build (e.g. http://0.0.0.0:3000) and would reject every real origin.
  const origin = req.headers.get('origin')
  const site = req.headers.get('sec-fetch-site')
  const host = req.headers.get('host')
  const expectedOrigin = host ? `${isHttps(req.headers, req.url) ? 'https' : 'http'}://${host}` : null
  if (!SAFE.has(method) && ((origin && origin !== expectedOrigin) || site === 'cross-site' || site === 'same-site')) {
    return failure(403, 'csrf_invalid', 'Your session could not be verified. Refresh the page and try again.')
  }

  const path = params.path.join('/')
  const signingOut = path === 'auth/logout' || path === 'auth/logout-all'
  const url = new URL(`${API_URL}/api/v1/${path}`)
  req.nextUrl.searchParams.forEach((value, key) => url.searchParams.append(key, value))

  const headers = new Headers()
  for (const name of ['content-type', 'accept', 'authorization', 'cookie']) {
    const value = req.headers.get(name)
    if (value) headers.set(name, value)
  }
  const csrf = req.cookies.get('rb_csrf')?.value
  if (csrf) headers.set('x-csrf-token', csrf)
  // The API sees the browser's address (per-IP limits and lockout) and scheme (Secure cookies).
  const secure = isHttps(req.headers, req.url)
  const forwarded = forwardedHeaders(req.headers, req.url)
  for (const [name, value] of Object.entries(forwarded)) headers.set(name, value)

  const body = SAFE.has(method) ? undefined : await req.text()
  const send = () => fetch(url, { method, headers, body, redirect: 'manual', cache: 'no-store' })

  const refreshToken = req.cookies.get(REFRESH_COOKIE)?.value
  const canRefresh = Boolean(refreshToken) && !headers.has('authorization') && (!path.startsWith('auth/') || SESSION_AUTH_ROUTES.has(path))
  let upstream: Response
  let renewed: ApiSession | null = null
  try {
    upstream = await send()
    // A 401 from the authentication guard is rejected before the business handler executes, so it is
    // safe to replay. Never replay login failures, role/CSRF failures or completed mutations.
    if (upstream.status === 401 && canRefresh && refreshToken) {
      try {
        renewed = await refreshSessionShared(API_URL, refreshToken, forwarded)
      } catch (error) {
        const status = error instanceof RefreshUnavailableError && error.status === 429 ? 429 : 503
        return failure(status, 'session_unavailable', 'Your session could not be restored. Please try again.')
      }
      if (renewed) {
        const cookie = mergeCookies(headers.get('cookie') ?? '', { [ACCESS_COOKIE]: renewed.accessToken, [REFRESH_COOKIE]: renewed.refreshToken })
        headers.set('cookie', cookie)
        upstream = await send()
      }
    }
  } catch {
    return failure(502, 'upstream_unavailable', 'The service is temporarily unavailable. Please try again.')
  }

  const responseHeaders = new Headers({ 'cache-control': 'no-store' })
  for (const name of ['content-type', 'content-disposition', 'x-request-id', 'retry-after']) {
    const value = upstream.headers.get(name)
    if (value) responseHeaders.set(name, value)
  }
  // Forward non-auth Set-Cookie headers (rb_csrf, MFA challenge cookie, ...).
  for (const value of upstream.headers.getSetCookie()) {
    if (!/\brb_access=|\brb_refresh=/.test(value)) responseHeaders.append('set-cookie', value)
  }

  const finish = (response: NextResponse, issued?: ApiSession) => {
    const session = issued ?? renewed
    if (session) writeSessionCookies(response.cookies, session, secure)
    // Signed out: by request (the API answers 204, or 401 for a session that is already gone), or
    // because the session is over. When sign-out itself fails (429, 5xx) the session still exists on
    // the server, so keep the cookies and let the user try again.
    const sessionOver = upstream.status === 401 && (canRefresh || path === 'auth/refresh')
    if ((signingOut && (upstream.ok || upstream.status === 401)) || sessionOver) clearSessionCookies(response.cookies, secure)
    return response
  }

  if (upstream.status === 204) return finish(new NextResponse(null, { status: 204, headers: responseHeaders }))

  const type = upstream.headers.get('content-type') ?? ''
  if (type.includes('application/json') || type.includes('+json')) {
    const data: unknown = await upstream.json().catch(() => null)
    let issued: ApiSession | undefined
    if (data && typeof data === 'object' && !Array.isArray(data)) {
      const payload = data as Record<string, unknown>
      const candidate = payload.session as Partial<ApiSession> | null | undefined
      if (candidate?.accessToken && candidate.refreshToken) issued = candidate as ApiSession
      delete payload.session
    }
    return finish(NextResponse.json(data, { status: upstream.status, headers: responseHeaders }), issued)
  }
  // Binary responses (resumes, logos, exports) pass through byte-for-byte with their disposition.
  return finish(new NextResponse(upstream.body, { status: upstream.status, headers: responseHeaders }))
}
