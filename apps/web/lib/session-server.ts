import type { NextResponse } from 'next/server'
import { ACCESS_COOKIE, REFRESH_COOKIE, cookieOptions, mergeCookies, type Session } from './session'

const API_URL = (process.env.API_URL ?? 'http://localhost:4000').replace(/\/+$/, '')
type RefreshResult = { ok: true; session: Session; csrfToken: string } | { ok: false; status: number }
const pending = new Map<string, Promise<RefreshResult>>()

/** Server-side only. Single-flight refresh avoids rotating the same token concurrently. */
export function refreshSession(cookieHeader: string): Promise<RefreshResult> {
  const key = cookieHeader.split(';').find((part) => part.trim().startsWith(`${REFRESH_COOKIE}=`))?.trim()
  if (!key) return Promise.resolve({ ok: false, status: 401 })
  const existing = pending.get(key)
  if (existing) return existing
  const task = refresh(cookieHeader).finally(() => { pending.delete(key) })
  pending.set(key, task)
  return task
}

async function refresh(cookieHeader: string): Promise<RefreshResult> {
  try {
    const csrf = await fetch(`${API_URL}/api/v1/csrf`, { headers: { cookie: cookieHeader }, cache: 'no-store', signal: AbortSignal.timeout(25_000) })
    if (!csrf.ok) return { ok: false, status: csrf.status }
    const { csrfToken } = await csrf.json() as { csrfToken?: string }
    if (!csrfToken) return { ok: false, status: 502 }
    const response = await fetch(`${API_URL}/api/v1/auth/refresh`, {
      method: 'POST', cache: 'no-store', signal: AbortSignal.timeout(25_000),
      headers: { cookie: mergeCookies(cookieHeader, { rb_csrf: csrfToken }), 'x-csrf-token': csrfToken, 'content-type': 'application/json' }, body: '{}',
    })
    if (!response.ok) return { ok: false, status: response.status }
    const { session } = await response.json() as { session?: Session }
    if (!session?.accessToken || !session.refreshToken || !Number.isFinite(session.expiresAt) || session.expiresAt <= Date.now() / 1000) return { ok: false, status: 502 }
    return { ok: true, session, csrfToken }
  } catch { return { ok: false, status: 503 } }
}

export function setSessionCookies(response: NextResponse, session: Session, csrfToken?: string) {
  response.cookies.set(ACCESS_COOKIE, session.accessToken, { ...cookieOptions(), maxAge: Math.max(1, session.expiresAt - Math.floor(Date.now() / 1000)) })
  response.cookies.set(REFRESH_COOKIE, session.refreshToken, { ...cookieOptions(), maxAge: 30 * 86400 })
  if (csrfToken) response.cookies.set('rb_csrf', csrfToken, { ...cookieOptions(), httpOnly: false })
}

export function clearSessionCookies(response: NextResponse) {
  for (const name of [ACCESS_COOKIE, REFRESH_COOKIE, 'rb_csrf']) response.cookies.set(name, '', { ...cookieOptions(), httpOnly: name !== 'rb_csrf', maxAge: 0 })
}
