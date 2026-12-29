import { NextRequest, NextResponse } from 'next/server'
import { ACCESS_COOKIE, REFRESH_COOKIE, mergeCookies, type Session } from '@/lib/session'
import { clearSessionCookies, refreshSession, setSessionCookies } from '@/lib/session-server'

const API_URL = (process.env.API_URL ?? 'http://localhost:4000').replace(/\/+$/, '')
const SAFE = new Set(['GET', 'HEAD', 'OPTIONS'])
export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'
type Context = { params: Promise<{ path: string[] }> }
export async function GET(req: NextRequest, ctx: Context) { return proxy(req, await ctx.params) }
export async function POST(req: NextRequest, ctx: Context) { return proxy(req, await ctx.params) }
export async function PUT(req: NextRequest, ctx: Context) { return proxy(req, await ctx.params) }
export async function PATCH(req: NextRequest, ctx: Context) { return proxy(req, await ctx.params) }
export async function DELETE(req: NextRequest, ctx: Context) { return proxy(req, await ctx.params) }

/** Browser traffic stays same-origin. Session tokens only leave this handler as HTTP-only cookies. */
async function proxy(req: NextRequest, params: { path: string[] }) {
  // Only the same-origin browser app may turn its CSRF cookie into an upstream header.
  // Compare against the request's Host header: `nextUrl.origin` reflects the socket we listen
  // on in the standalone build (e.g. http://0.0.0.0:3000) and would reject every real origin.
  const origin = req.headers.get('origin')
  const site = req.headers.get('sec-fetch-site')
  const proto = (req.headers.get('x-forwarded-proto') ?? '').split(',')[0] || req.nextUrl.protocol.replace(/:$/, '')
  const expectedOrigin = req.headers.get('host') ? `${proto}://${req.headers.get('host')}` : null
  const crossOrigin = Boolean(origin) && (expectedOrigin === null || origin !== expectedOrigin)
  if (!SAFE.has(req.method.toUpperCase()) && (crossOrigin || site === 'cross-site' || site === 'same-site')) {
    return NextResponse.json({ error: { code: 'csrf_invalid', message: 'Your session could not be verified. Refresh the page and try again.' } }, { status: 403, headers: { 'cache-control': 'no-store' } })
  }
  const path = params.path.join('/')
  const url = new URL(`${API_URL}/api/v1/${path}`)
  req.nextUrl.searchParams.forEach((value, key) => url.searchParams.append(key, value))
  const headers = new Headers()
  for (const name of ['content-type', 'accept', 'authorization', 'cookie']) {
    const value = req.headers.get(name)
    if (value) headers.set(name, value)
  }
  const csrf = req.cookies.get('rb_csrf')?.value
  if (csrf) headers.set('x-csrf-token', csrf)
  const method = req.method.toUpperCase()
  const body = SAFE.has(method) ? undefined : await req.text()
  const send = () => fetch(url, { method, headers, body, redirect: 'manual', cache: 'no-store' })
  let upstream: Response
  let renewed: { session: Session; csrfToken: string } | undefined
  const isLogout = path === 'auth/logout' || path === 'auth/logout-all'
  const canRefresh = !headers.has('authorization') && req.cookies.has(REFRESH_COOKIE) && (!path.startsWith('auth/') || path === 'auth/me' || path === 'auth/mfa/setup' || path === 'auth/mfa/verify' || isLogout)
  try {
    upstream = await send()
    // A 401 from the authentication guard is rejected before the business handler executes.
    // Never replay login failures, role/CSRF failures, network errors, or completed mutations.
    if (upstream.status === 401 && canRefresh) {
      const result = await refreshSession(headers.get('cookie') ?? '')
      if (result.ok) {
        renewed = result
        headers.set('cookie', mergeCookies(headers.get('cookie') ?? '', {
          [ACCESS_COOKIE]: result.session.accessToken, [REFRESH_COOKIE]: result.session.refreshToken, rb_csrf: result.csrfToken,
        }))
        headers.set('x-csrf-token', result.csrfToken)
        upstream = await send()
      } else if (result.status !== 401) {
        return NextResponse.json({ error: { code: 'session_unavailable', message: 'Your session could not be restored. Please try again.' } }, { status: result.status === 429 ? 429 : 503 })
      }
    }
  } catch {
    return NextResponse.json({ error: { code: 'upstream_unavailable', message: 'The service is temporarily unavailable. Please try again.' } }, { status: 502 })
  }
  const responseHeaders = new Headers({ 'cache-control': 'no-store' })
  for (const name of ['content-type', 'content-disposition', 'x-request-id', 'retry-after']) {
    const value = upstream.headers.get(name)
    if (value) responseHeaders.set(name, value)
  }
  for (const value of upstream.headers.getSetCookie?.() ?? []) {
    if (!/\brb_access=|\brb_refresh=/.test(value)) responseHeaders.append('set-cookie', value)
  }
  const finish = (response: NextResponse, session?: Session) => {
    if (session) setSessionCookies(response, session)
    else if (renewed) setSessionCookies(response, renewed.session, renewed.csrfToken)
    if ((isLogout && (upstream.ok || upstream.status === 401)) || (upstream.status === 401 && canRefresh) || (path === 'auth/refresh' && upstream.status === 401)) clearSessionCookies(response)
    return response
  }
  // Logout cookies must be cleared even when the successful response has no body.
  if (upstream.status === 204) return finish(new NextResponse(null, { status: 204, headers: responseHeaders }))
  const type = upstream.headers.get('content-type') ?? ''
  if (type.includes('application/json') || type.includes('+json')) {
    const data: unknown = await upstream.json().catch(() => null)
    let session: Session | undefined
    if (data && typeof data === 'object' && !Array.isArray(data)) {
      const payload = data as Record<string, unknown>
      const candidate = payload.session as Session | undefined
      if (candidate?.accessToken && candidate.refreshToken && Number.isFinite(candidate.expiresAt)) session = candidate
      delete payload.session
    }
    return finish(NextResponse.json(data, { status: upstream.status, headers: responseHeaders }), session)
  }
  // Preserve downloads byte-for-byte, along with their content disposition.
  return finish(new NextResponse(upstream.body, { status: upstream.status, headers: responseHeaders }))
}
