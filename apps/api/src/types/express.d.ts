import type { AuthContext } from '../auth/middleware'

declare global {
  namespace Express {
    interface Request {
      /** Zod-parsed request parts, set by `validate()`. Express 5 `req.query` is read-only. */
      valid?: { body?: unknown; query?: unknown; params?: unknown }
      /** Authenticated caller, set by `requireAuth`. Role and status come from `profiles`. */
      auth?: AuthContext
    }
  }
}

export {}
