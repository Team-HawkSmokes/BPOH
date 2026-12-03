import { Router } from 'express'
import { CSRF_COOKIE, csrfTokenResponseSchema } from '@remotebpo/shared'
import { csrfCookieOptions, isValidCsrfToken, issueCsrfToken } from '../middleware/csrf'
import type { OpenApiRegistry } from '../openapi'

/**
 * `GET /csrf`: returns the caller's CSRF token, issuing a new one (and the `rb_csrf` cookie) when
 * there is no valid one yet. The web app echoes it in `x-csrf-token` on cookie-authenticated writes.
 */
export function csrfRouter(registry: OpenApiRegistry, opts: { secret: string; secureCookies: boolean }) {
  const router = Router()
  registry.for(router, '/api/v1')(
    {
      method: 'get',
      path: '/csrf',
      summary: 'Get a CSRF token',
      description: 'Sets the readable `rb_csrf` cookie (if missing or invalid) and returns the same token.',
      tags: ['Security'],
      responses: { 200: { description: 'The CSRF token', schema: csrfTokenResponseSchema } },
    },
    (req, res) => {
      const existing = (req.cookies as Record<string, string | undefined>)[CSRF_COOKIE]
      const csrfToken = existing && isValidCsrfToken(existing, opts.secret) ? existing : issueCsrfToken(opts.secret)
      if (csrfToken !== existing) res.cookie(CSRF_COOKIE, csrfToken, csrfCookieOptions(opts.secureCookies))
      res.setHeader('Cache-Control', 'no-store')
      res.json({ csrfToken })
    },
  )
  return router
}
