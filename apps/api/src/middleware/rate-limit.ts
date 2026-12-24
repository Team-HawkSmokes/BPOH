
import type { RequestHandler } from 'express'
import { ipKeyGenerator, rateLimit } from 'express-rate-limit'
import { AppError } from '../errors'

export type RateLimitOptions = {
  /** Short name, used to keep counters of different limiters apart. */
  name: string
  windowMs: number
  limit: number
  /**
   * `ip`: one bucket per client IP (needs `trust proxy` set correctly, see app.ts).
   * `user`: one bucket per authenticated user; mount after `requireAuth`. Falls back to the IP
   * when no user is attached so a misordered mount still limits.
   */
  key: 'ip' | 'user'
}

const MINUTE = 60_000
const HOUR = 60 * MINUTE

/** Limits from spec §10, with a separate session-read limit. */
export const rateLimitPresets = {
  auth: { name: 'auth', windowMs: MINUTE, limit: 10, key: 'ip' },
  session: { name: 'session', windowMs: MINUTE, limit: 120, key: 'ip' },
  apply: { name: 'apply', windowMs: HOUR, limit: 20, key: 'user' },
  messaging: { name: 'messaging', windowMs: MINUTE, limit: 60, key: 'user' },
  reports: { name: 'reports', windowMs: HOUR, limit: 10, key: 'user' },
  uploads: { name: 'uploads', windowMs: HOUR, limit: 20, key: 'user' },
} as const satisfies Record<string, RateLimitOptions>

/**
 * Fixed-window rate limiter. Exceeding it returns `429 rate_limited` in the standard error shape,
 * with `Retry-After` and the IETF `RateLimit` headers. Counters live in process memory.
 */
export function createRateLimiter(options: RateLimitOptions): RequestHandler {
  return rateLimit({
    windowMs: options.windowMs,
    limit: options.limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    keyGenerator(req) {
      const ip = ipKeyGenerator(req.ip ?? req.socket.remoteAddress ?? 'unknown')
      if (options.key === 'user' && req.auth) return `${options.name}:user:${req.auth.userId}`
      return `${options.name}:ip:${ip}`
    },
    handler(_req, _res, next) {
      next(new AppError(429, 'rate_limited', 'Too many requests. Please try again later.'))
    },
  })
}
