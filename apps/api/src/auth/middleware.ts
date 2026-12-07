import type { RequestHandler } from 'express'
import { ACCESS_TOKEN_COOKIE, type AccountStatus, type UserRole } from '@remotebpo/shared'
import { AppError } from '../errors'
import type { FindProfile } from './profiles'
import type { VerifyToken } from './tokens'

export type AuthContext = {
  userId: string
  sessionId: string
  /** Assurance level of this session (`aal2` after a TOTP challenge). */
  aal: 'aal1' | 'aal2'
  /** The user has a verified TOTP factor; protected routes then need `aal2`. */
  mfaEnrolled: boolean
  /** The raw access token, for calls to Supabase Auth on the user's behalf (never logged). */
  accessToken: string
  /** From `profiles.role`, never from the token or the request. */
  role: UserRole
  status: AccountStatus
  emailVerified: boolean
  /** How the token arrived; cookie-authenticated mutations are CSRF-checked. */
  tokenSource: 'bearer' | 'cookie'
}

export type AuthDeps = {
  verifyToken: VerifyToken
  findProfile: FindProfile
}

export type AuthMiddleware = ReturnType<typeof createAuthMiddleware>

function readToken(header: string | undefined, cookies: Record<string, string | undefined> | undefined) {
  if (header) {
    const match = /^Bearer\s+(\S+)$/i.exec(header)
    // A malformed Authorization header is an invalid credential, not a missing one.
    return { token: match?.[1] ?? '', source: 'bearer' as const }
  }
  const cookie = cookies?.[ACCESS_TOKEN_COOKIE]
  return cookie ? { token: cookie, source: 'cookie' as const } : null
}

function invalidToken() {
  return new AppError(401, 'invalid_token', 'Your session is invalid or has expired. Please sign in again.')
}

function requireContext(auth: AuthContext | undefined): AuthContext {
  // Programming error: an authorization guard was mounted without requireAuth in front of it.
  if (!auth) throw new Error('requireAuth must run before this middleware')
  return auth
}

export function createAuthMiddleware(deps: AuthDeps) {
  /** Verifies the access token (Bearer header, else the `rb_access` cookie) and loads the profile. */
  const requireAuth: RequestHandler = async (req, res, next) => {
    const found = readToken(req.headers.authorization, req.cookies as Record<string, string | undefined>)
    if (!found) {
      res.setHeader('WWW-Authenticate', 'Bearer')
      return next(new AppError(401, 'unauthenticated', 'Please sign in to continue.'))
    }
    try {
      if (!found.token) throw invalidToken()
      const { userId, sessionId, aal } = await deps.verifyToken(found.token)
      const profile = await deps.findProfile(userId, sessionId)
      // Unknown user, or a session ended by logout, logout-all or a password reset.
      if (!profile || !profile.sessionActive) throw invalidToken()
      req.auth = {
        userId,
        sessionId,
        aal,
        mfaEnrolled: profile.mfaEnrolled,
        accessToken: found.token,
        role: profile.role,
        status: profile.status,
        emailVerified: profile.emailVerifiedAt !== null,
        tokenSource: found.source,
      }
      next()
    } catch (err) {
      if (err instanceof AppError && err.status === 401) res.setHeader('WWW-Authenticate', 'Bearer error="invalid_token"')
      next(err)
    }
  }

  /** Blocks suspended accounts and accounts pending deletion. */
  const requireActive: RequestHandler = (req, _res, next) => {
    const { status } = requireContext(req.auth)
    if (status === 'suspended') return next(new AppError(403, 'account_suspended', 'This account is suspended.'))
    if (status !== 'active') return next(new AppError(403, 'account_inactive', 'This account is scheduled for deletion.'))
    next()
  }

  /**
   * Blocks suspended accounts only. Used by the few routes an account pending deletion still needs
   * during its grace period: who am I, my data requests, and cancelling the deletion.
   */
  const requireNotSuspended: RequestHandler = (req, _res, next) => {
    if (requireContext(req.auth).status === 'suspended') {
      return next(new AppError(403, 'account_suspended', 'This account is suspended.'))
    }
    next()
  }

  /** Users with a verified TOTP factor must have completed the MFA challenge in this session. */
  const requireMfa: RequestHandler = (req, _res, next) => {
    const auth = requireContext(req.auth)
    if (auth.mfaEnrolled && auth.aal !== 'aal2') {
      return next(new AppError(403, 'mfa_required', 'Enter the code from your authenticator app to continue.'))
    }
    next()
  }

  /** Requires a confirmed email address (spec §8: before applying or posting). */
  const requireVerifiedEmail: RequestHandler = (req, _res, next) => {
    if (!requireContext(req.auth).emailVerified) {
      return next(new AppError(403, 'email_not_verified', 'Please verify your email address first.'))
    }
    next()
  }

  /**
   * Attaches the caller when a valid session is present, but never rejects: public pages use it to
   * add compatibility scores and saved flags for signed-in candidates.
   */
  const optionalAuth: RequestHandler = async (req, _res, next) => {
    const found = readToken(req.headers.authorization, req.cookies as Record<string, string | undefined>)
    if (!found || !found.token) return next()
    try {
      const { userId, sessionId, aal } = await deps.verifyToken(found.token)
      const profile = await deps.findProfile(userId, sessionId)
      if (profile?.sessionActive) {
        req.auth = {
          userId,
          sessionId,
          aal,
          mfaEnrolled: profile.mfaEnrolled,
          accessToken: found.token,
          role: profile.role,
          status: profile.status,
          emailVerified: profile.emailVerifiedAt !== null,
          tokenSource: found.source,
        }
      }
    } catch {
      // An expired or invalid token simply means "guest" on a public page.
    }
    next()
  }

  /** Allows only the given roles (read from `profiles.role`). */
  const requireRole =
    (...roles: [UserRole, ...UserRole[]]): RequestHandler =>
    (req, _res, next) => {
      if (!roles.includes(requireContext(req.auth).role)) {
        return next(new AppError(403, 'forbidden', 'You do not have access to this resource.'))
      }
      next()
    }

  /**
   * The standard guard chain for protected routes: authenticated, active (suspended accounts are
   * blocked everywhere, spec §5), MFA completed when enrolled and, when roles are given, one of
   * those roles.
   */
  const protect = (...roles: UserRole[]): RequestHandler[] => {
    const chain = [requireAuth, requireActive, requireMfa]
    const [first, ...rest] = roles
    return first ? [...chain, requireRole(first, ...rest)] : chain
  }

  /** `protect()` for routes that stay open to an account pending deletion (grace period). */
  const protectDuringDeletionGrace = (): RequestHandler[] => [requireAuth, requireNotSuspended, requireMfa]

  return {
    requireAuth,
    requireActive,
    requireNotSuspended,
    requireMfa,
    requireVerifiedEmail,
    requireRole,
    optionalAuth,
    protect,
    protectDuringDeletionGrace,
  }
}
