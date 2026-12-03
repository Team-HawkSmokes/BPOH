import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import type { CookieOptions, RequestHandler } from 'express'
import { ACCESS_TOKEN_COOKIE, CSRF_COOKIE, CSRF_HEADER, REFRESH_TOKEN_COOKIE } from '@remotebpo/shared'
import { AppError } from '../errors'

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}\.[A-Za-z0-9_-]{43}$/

function sign(nonce: string, secret: string) {
  return createHmac('sha256', secret).update(`csrf:${nonce}`).digest('base64url')
}

/** A new signed CSRF token: `<random>.<hmac(random)>`. */
export function issueCsrfToken(secret: string): string {
  const nonce = randomBytes(32).toString('base64url')
  return `${nonce}.${sign(nonce, secret)}`
}

/** True when the token is well formed and carries a valid signature from `secret`. */
export function isValidCsrfToken(token: string, secret: string): boolean {
  if (!TOKEN_PATTERN.test(token)) return false
  const [nonce, mac] = token.split('.') as [string, string]
  const expected = Buffer.from(sign(nonce, secret))
  const actual = Buffer.from(mac)
  return expected.length === actual.length && timingSafeEqual(expected, actual)
}

function safeEqual(a: string, b: string) {
  const ab = Buffer.from(a)
  const bb = Buffer.from(b)
  return ab.length === bb.length && timingSafeEqual(ab, bb)
}

/** The CSRF cookie is readable by the web app's JavaScript (it must echo it in a header). */
export function csrfCookieOptions(secure: boolean): CookieOptions {
  return { httpOnly: false, sameSite: 'lax', secure, path: '/' }
}

/**
 * CSRF protection for cookie-authenticated mutations (signed double-submit cookie, OWASP).
 *
 * A POST/PUT/PATCH/DELETE that carries a session cookie and no `Authorization: Bearer` header must
 * send `x-csrf-token` equal to the `rb_csrf` cookie, and that token must carry our HMAC. Requests
 * authenticated with a Bearer header cannot be forged by a browser on another site, so they skip
 * the check, as do requests without session cookies (they are not authenticated by cookie at all).
 */
export function csrfProtection(secret: string): RequestHandler {
  return (req, _res, next) => {
    if (SAFE_METHODS.has(req.method)) return next()
    if (/^Bearer\s/i.test(req.headers.authorization ?? '')) return next()

    const cookies = (req.cookies ?? {}) as Record<string, string | undefined>
    const cookieAuthenticated = Boolean(cookies[ACCESS_TOKEN_COOKIE] || cookies[REFRESH_TOKEN_COOKIE])
    if (!cookieAuthenticated) return next()

    const header = req.get(CSRF_HEADER)
    const cookie = cookies[CSRF_COOKIE]
    if (header && cookie && safeEqual(header, cookie) && isValidCsrfToken(header, secret)) return next()

    next(new AppError(403, 'csrf_invalid', 'Your session could not be verified. Refresh the page and try again.'))
  }
}
