import type { NextRequest } from 'next/server'
import { NextResponse } from 'next/server'
import { forwardedHeaders, isHttps } from '@/lib/forwarding'
import { clearSessionCookies, writeSessionCookies } from '@/lib/session-cookies'

/**
 * Same-origin proxy between the browser and the Express API.
 *
 * - Keeps access/refresh tokens in httpOnly, Secure, SameSite=Lax cookies (never in JS).
 * - Injects the double-submit CSRF header on cookie-authenticated writes.
 * - Forwards Set-Cookie from the API (e.g. `rb_csrf`) and strips token fields from JSON bodies.
 *
 * The browser only ever talks to this origin; the API can stay on a private network in production.
 */

const API_URL = (process.env.API_URL ?? 'http://localhost:4000').replace(/\/+$/, '')
const SAFE = new Set(['GET', 'HEAD', 'OPTIONS'])

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type Json = Record<string, unknown>

export async function GET(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  return proxy(req, await ctx.params)
}
export async function POST(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  return proxy(req, await ctx.params)
}
export async function PUT(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  return proxy(req, await ctx.params)
}
export async function PATCH(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  return proxy(req, await ctx.params)
}
export async function DELETE(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  return proxy(req, await ctx.params)
}

async function proxy(req: NextRequest, params: { path: string[] }) {
  const path = params.path.join('/')
  // Signing out clears the session cookies whatever the API answers (204, or 401 for a dead session).
  const signingOut = path === 'auth/logout' || path === 'auth/logout-all'
  const url = new URL(`${API_URL}/api/v1/${path}`)
  req.nextUrl.searchParams.forEach((value, key) => url.searchParams.set(key, value))

  const headers = new Headers()
  const contentType = req.headers.get('content-type')
  if (contentType) headers.set('content-type', contentType)
  const accept = req.headers.get('accept')
  if (accept) headers.set('accept', accept)
  const authorization = req.headers.get('authorization')
  if (authorization) headers.set('authorization', authorization)
  const cookie = req.headers.get('cookie')
  if (cookie) headers.set('cookie', cookie)
  const csrf = req.cookies.get('rb_csrf')?.value
  if (csrf) headers.set('x-csrf-token', csrf)
  // The API sees the browser's address (per-IP limits and lockout) and scheme (Secure cookies).
  const secure = isHttps(req.headers, req.url)
  for (const [name, value] of Object.entries(forwardedHeaders(req.headers, req.url))) headers.set(name, value)

  const method = req.method.toUpperCase()
  const body = SAFE.has(method) ? undefined : await req.text()

  let upstream: Response
  try {
    upstream = await fetch(url, { method, headers, body, redirect: 'manual', cache: 'no-store' })
  } catch {
    return NextResponse.json(
      { error: { code: 'upstream_unavailable', message: 'The service is temporarily unavailable. Please try again.' } },
      { status: 502 },
    )
  }

  const responseHeaders = new Headers()
  const upstreamType = upstream.headers.get('content-type') ?? 'application/json'
  responseHeaders.set('content-type', upstreamType)
  responseHeaders.set('cache-control', 'no-store')
  const requestId = upstream.headers.get('x-request-id')
  if (requestId) responseHeaders.set('x-request-id', requestId)

  // Forward non-auth Set-Cookie headers (rb_csrf, MFA challenge cookie, ...).
  const setCookies = typeof upstream.headers.getSetCookie === 'function' ? upstream.headers.getSetCookie() : []
  for (const value of setCookies) {
    if (/rb_access=|rb_refresh=/.test(value)) continue
    responseHeaders.append('set-cookie', value)
  }

  if (upstream.status === 204) {
    const res = new NextResponse(null, { status: 204, headers: responseHeaders })
    if (signingOut) clearSessionCookies(res.cookies, secure)
    return res
  }

  // Binary responses (resumes, logos, exports) must pass through byte-for-byte. Decoding them as
  // text would corrupt PDFs and images, so stream the raw body with its disposition intact.
  const isTextual =
    upstreamType.includes('application/json') ||
    upstreamType.includes('+json') ||
    upstreamType.startsWith('text/') ||
    upstreamType.includes('application/xml')
  if (!isTextual) {
    const disposition = upstream.headers.get('content-disposition')
    if (disposition) responseHeaders.set('content-disposition', disposition)
    return new NextResponse(await upstream.arrayBuffer(), { status: upstream.status, headers: responseHeaders })
  }

  const text = await upstream.text()
  let data: unknown = text
  if (upstreamType.includes('application/json')) {
    try {
      data = text ? JSON.parse(text) : null
    } catch {
      data = text
    }
  }

  const res = new NextResponse(typeof data === 'string' ? data : JSON.stringify(data), {
    status: upstream.status,
    headers: responseHeaders,
  })

  const payload = (data ?? {}) as Json
  const session = payload.session as
    | { accessToken?: string; refreshToken?: string; expiresAt?: number }
    | null
    | undefined
  if (session?.accessToken && session.refreshToken) {
    writeSessionCookies(res.cookies, { ...session, accessToken: session.accessToken, refreshToken: session.refreshToken }, secure)
  }

  if (payload.session !== undefined) {
    delete payload.session
  }
  if (signingOut) clearSessionCookies(res.cookies, secure)

  if (typeof data !== 'string' && payload.session === undefined) {
    const encoded = JSON.stringify(payload)
    const final = new NextResponse(encoded, { status: upstream.status, headers: responseHeaders })
    // Copy the auth cookies we set above.
    for (const cookie of res.cookies.getAll()) final.cookies.set(cookie)
    return final
  }
  return res
}
