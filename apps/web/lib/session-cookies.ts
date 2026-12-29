/**
 * Session cookies set by this server (edge- and Node-safe). The API returns tokens as JSON; the web
 * server keeps them in httpOnly cookies the browser cannot read.
 */
export const ACCESS_COOKIE = 'rb_access'
export const REFRESH_COOKIE = 'rb_refresh'
const CSRF_COOKIE = 'rb_csrf'
export const REFRESH_MAX_AGE = 60 * 60 * 24 * 30

export type ApiSession = { accessToken: string; refreshToken: string; expiresAt?: number }

/**
 * `Secure` follows the scheme the browser used, not NODE_ENV: a production build served over plain
 * http (local E2E, `next start` on localhost) must still be able to set cookies, and browsers such
 * as WebKit drop Secure cookies on http. Behind HTTPS they are always Secure.
 */
export function sessionCookieOptions(secure: boolean) {
  return { httpOnly: true, secure, sameSite: 'lax' as const, path: '/' }
}

export function accessMaxAge(session: ApiSession, now = Date.now()) {
  return Math.max(60, (session.expiresAt ?? 0) - Math.floor(now / 1000))
}

type CookieWriter = {
  set(name: string, value: string, options: Omit<ReturnType<typeof sessionCookieOptions>, 'httpOnly'> & { httpOnly: boolean; maxAge: number }): unknown
}

export function writeSessionCookies(cookies: CookieWriter, session: ApiSession, secure: boolean) {
  cookies.set(ACCESS_COOKIE, session.accessToken, { ...sessionCookieOptions(secure), maxAge: accessMaxAge(session) })
  cookies.set(REFRESH_COOKIE, session.refreshToken, { ...sessionCookieOptions(secure), maxAge: REFRESH_MAX_AGE })
}

export function clearSessionCookies(cookies: CookieWriter, secure: boolean) {
  cookies.set(ACCESS_COOKIE, '', { ...sessionCookieOptions(secure), maxAge: 0 })
  cookies.set(REFRESH_COOKIE, '', { ...sessionCookieOptions(secure), maxAge: 0 })
  cookies.set(CSRF_COOKIE, '', { ...sessionCookieOptions(secure), httpOnly: false, maxAge: 0 })
}

/** The API could not answer a refresh right now. The session may still be valid: never sign out on it. */
export class RefreshUnavailableError extends Error {
  constructor(readonly status: number) {
    super(`session refresh failed with ${status}`)
    this.name = 'RefreshUnavailableError'
  }
}

/**
 * Exchanges a refresh token for a new session. Returns null when the API rejects it (signed out,
 * revoked, expired) and throws when the API cannot be reached, fails or is rate limiting.
 */
export async function refreshSession(
  apiUrl: string,
  refreshToken: string,
  headers: Record<string, string>,
): Promise<ApiSession | null> {
  const res = await fetch(`${apiUrl}/api/v1/auth/refresh`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json', ...headers },
    body: JSON.stringify({ refreshToken }),
    cache: 'no-store',
  })
  if (res.status >= 500 || res.status === 429) throw new RefreshUnavailableError(res.status)
  if (!res.ok) return null
  const body = (await res.json().catch(() => null)) as { session?: ApiSession } | null
  return body?.session?.accessToken && body.session.refreshToken ? body.session : null
}

/**
 * How long a refresh result is shared with other requests that still carry the old refresh token.
 * One page load sends several requests at once (the document, prefetches, API calls), all with the
 * expired access cookie; without sharing, each would rotate the refresh token separately.
 */
export const REFRESH_SHARE_MS = 30_000

const inFlight = new Map<string, { result: Promise<ApiSession | null>; expires: number }>()

/** refreshSession, shared between concurrent requests (in this server process) for the same token. */
export function refreshSessionShared(
  apiUrl: string,
  refreshToken: string,
  headers: Record<string, string>,
  now = Date.now(),
): Promise<ApiSession | null> {
  for (const [token, entry] of inFlight) if (entry.expires <= now) inFlight.delete(token)
  const existing = inFlight.get(refreshToken)
  if (existing) return existing.result
  const result = refreshSession(apiUrl, refreshToken, headers)
  inFlight.set(refreshToken, { result, expires: now + REFRESH_SHARE_MS })
  // An unreachable API is not a result: let the next request try again.
  result.catch(() => inFlight.delete(refreshToken))
  return result
}
