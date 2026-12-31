import { Router, type Request, type Response } from 'express'
import { decodeJwt } from 'jose'
import {
  acceptedResponseSchema,
  emailRequestSchema,
  homePathForRole,
  loginRequestSchema,
  loginResponseSchema,
  meResponseSchema,
  mfaSetupResponseSchema,
  mfaVerifyRequestSchema,
  mfaVerifyResponseSchema,
  REFRESH_TOKEN_COOKIE,
  refreshRequestSchema,
  registerRequestSchema,
  registerResponseSchema,
  resetPasswordRequestSchema,
  sessionResponseSchema,
  verifyEmailRequestSchema,
  type AuthSession,
  type MeResponse,
} from '@remotebpo/shared'
import type { Account, Accounts } from '../auth/accounts'
import type { EmailTokenStore } from '../auth/email-tokens'
import { RESEND_COOLDOWN_MS } from '../auth/email-tokens'
import { GoTrueError, type GoTrue, type GoTrueSession } from '../auth/gotrue'
import { hashEmail, progressiveDelayMs, type LoginAttemptStore } from '../auth/lockout'
import type { AuthMiddleware } from '../auth/middleware'
import { sendInBackground, type Mailer } from '../email/mailer'
import { accountExistsTemplate, resetPasswordTemplate, verifyEmailTemplate } from '../email/templates'
import { AppError } from '../errors'
import { validated } from '../middleware/validate'
import type { OpenApiRegistry } from '../openapi'

export type AuthRouteDeps = {
  gotrue: GoTrue
  accounts: Accounts
  attempts: LoginAttemptStore
  emailTokens: EmailTokenStore
  mailer: Mailer
  /** Waits for the given time (progressive login delay, response-time floor). Tests inject a recorder. */
  sleep?: (ms: number) => Promise<void>
}

type Options = { cookieSecret: string; webUrl: string; requireEmailVerification: boolean }

/**
 * Responses that must not reveal whether an account exists (register, resend, forgot-password)
 * are sent no sooner than this after the request arrived, whichever branch ran.
 */
export const ACCOUNT_NEUTRAL_FLOOR_MS = 600

const MESSAGES = {
  registered: 'Check your inbox: we sent a link to confirm your email address.',
  registeredNoVerification: 'You can sign in now with your email and password.',
  resent: 'If that account still needs to be verified, we sent a new confirmation link.',
  forgot: 'If an account exists for that email, we sent a link to reset the password.',
  verified: 'Your email address is confirmed. You can sign in now.',
  reset: 'Your password has been changed. Sign in with your new password.',
}

const realSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

function toMe(account: Account, level: 'aal1' | 'aal2'): MeResponse {
  return {
    id: account.id,
    email: account.email,
    role: account.role,
    status: account.status,
    fullName: account.fullName,
    emailVerified: account.emailVerified,
    mfa: { enrolled: account.mfaEnrolled, level },
    // During the deletion grace period the only useful page is settings, where it can be cancelled.
    homePath:
      account.status === 'pending_deletion' && account.role !== 'admin'
        ? `/${account.role}/settings`
        : homePathForRole(account.role),
  }
}

function toSession(s: GoTrueSession): AuthSession {
  return { accessToken: s.accessToken, refreshToken: s.refreshToken, expiresAt: s.expiresAt }
}

/** The assurance level of a session GoTrue just issued (already trusted, so only decoded). */
function levelOf(accessToken: string): 'aal1' | 'aal2' {
  return decodeJwt(accessToken).aal === 'aal2' ? 'aal2' : 'aal1'
}

/** Tokens in the body must never be cached by browsers or proxies. */
function noStore(res: Response) {
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('Pragma', 'no-cache')
}

function inactiveError(status: Account['status']) {
  return status === 'suspended'
    ? new AppError(403, 'account_suspended', 'This account is suspended.')
    : new AppError(403, 'account_inactive', 'This account is scheduled for deletion.')
}

const invalidLink = () => new AppError(400, 'invalid_link', 'This link is invalid or has expired. Please request a new one.')

function passwordRejected(err: GoTrueError) {
  const message =
    err.errorCode === 'same_password'
      ? 'Choose a password that differs from your current one'
      : 'Choose a stronger password'
  return new AppError(400, 'validation_error', 'Invalid request', { password: [message] })
}

export function authRouter(registry: OpenApiRegistry, auth: AuthMiddleware, deps: AuthRouteDeps, opts: Options) {
  const router = Router()
  const route = registry.for(router, '/api/v1/auth')
  const sleep = deps.sleep ?? realSleep
  const link = (path: string, token?: string) => `${opts.webUrl}${path}${token ? `?token=${encodeURIComponent(token)}` : ''}`

  /** Runs `work`, then waits until `ACCOUNT_NEUTRAL_FLOOR_MS` has passed since the request began. */
  async function withFloor(work: () => Promise<void>) {
    const started = Date.now()
    await work()
    await sleep(Math.max(0, ACCOUNT_NEUTRAL_FLOOR_MS - (Date.now() - started)))
  }

  async function sessionFor(session: GoTrueSession) {
    const account = await deps.accounts.findById(session.user.id)
    if (!account) throw new AppError(401, 'invalid_token', 'Your session is invalid or has expired. Please sign in again.')
    // Suspended accounts never get a session. Accounts pending deletion do, so the owner can sign in
    // and cancel during the grace period; every other protected route still answers account_inactive.
    if (account.status === 'suspended') {
      await deps.gotrue.logout(session.accessToken, 'local').catch(() => {})
      throw inactiveError(account.status)
    }
    return { account, level: levelOf(session.accessToken) }
  }

  /**
   * Password sign-in. With REQUIRE_EMAIL_VERIFICATION=false an unconfirmed address is confirmed here:
   * GoTrue answers `email_not_confirmed` only after the password was correct.
   */
  async function signIn(email: string, password: string): Promise<GoTrueSession> {
    try {
      return await deps.gotrue.passwordGrant(email, password)
    } catch (err) {
      const unconfirmed = err instanceof GoTrueError && err.errorCode === 'email_not_confirmed'
      if (opts.requireEmailVerification || !unconfirmed) throw err
      const account = await deps.accounts.findByEmail(email)
      if (!account || account.status !== 'active') throw err
      await deps.gotrue.adminUpdateUser(account.id, { email_confirm: true })
      return deps.gotrue.passwordGrant(email, password)
    }
  }

  // Register ------------------------------------------------------------------------------------

  route(
    {
      method: 'post',
      path: '/register',
      summary: 'Register a candidate or employer account',
      description:
        'Creates the account and emails a confirmation link (valid 24 hours). The response is identical whether or not the address already has an account; an existing owner gets an "account exists" email instead.',
      tags: ['Auth'],
      rateLimited: true,
      request: { body: registerRequestSchema },
      responses: { 202: { description: 'Accepted. `verificationRequired` says whether the emailed link is needed before signing in', schema: registerResponseSchema } },
    },
    async (req, res) => {
      const body = validated(req, 'body', registerRequestSchema)
      await withFloor(async () => {
        const existing = await deps.accounts.findByEmail(body.email)
        if (existing) {
          // Auth can create the user before a later DB/email step fails. A repeated registration
          // must resume verification without changing the existing password, identity or role.
          if (!existing.emailVerified && existing.status === 'active') {
            await deps.accounts.recordPrivacyConsent(existing.id)
            if (!opts.requireEmailVerification) return
            const token = await deps.emailTokens.issue(existing.id, 'verify_email', { cooldownMs: RESEND_COOLDOWN_MS })
            if (token) {
              sendInBackground(deps.mailer, req.log, existing.email,
                verifyEmailTemplate({ fullName: existing.fullName || 'there', url: link('/verify-email', token) }))
            }
            return
          }
          const email = accountExistsTemplate({
            fullName: existing.fullName || 'there',
            loginUrl: link('/login'),
            resetUrl: link('/forgot-password'),
          })
          sendInBackground(deps.mailer, req.log, existing.email, email)
          return
        }

        let userId: string
        try {
          const user = await deps.gotrue.adminCreateUser({
            email: body.email,
            password: body.password,
            metadata: { role: body.role, full_name: body.fullName },
          })
          userId = user.id
        } catch (err) {
          if (err instanceof GoTrueError && err.errorCode === 'weak_password') throw passwordRejected(err)
          // Registered concurrently between the lookup and the insert: same neutral outcome.
          if (err instanceof GoTrueError && err.errorCode === 'email_exists') return
          throw err
        }
        await deps.accounts.recordPrivacyConsent(userId)
        if (!opts.requireEmailVerification) return // confirmed at first sign-in
        const token = await deps.emailTokens.issue(userId, 'verify_email')
        if (token) {
          const email = verifyEmailTemplate({ fullName: body.fullName, url: link('/verify-email', token) })
          sendInBackground(deps.mailer, req.log, body.email, email)
        }
      })
      res.status(202).json({
        message: opts.requireEmailVerification ? MESSAGES.registered : MESSAGES.registeredNoVerification,
        verificationRequired: opts.requireEmailVerification,
      })
    },
  )

  // Login ---------------------------------------------------------------------------------------

  route(
    {
      method: 'post',
      path: '/login',
      summary: 'Sign in with email and password',
      description: [
        'Returns the session tokens for the web app to store in httpOnly cookies.',
        'Failures return one generic `invalid_credentials` error for unknown emails and wrong passwords alike, after a progressive delay.',
        'After 5 failures for an email or from an IP within 15 minutes, attempts are refused with 429 `too_many_attempts` for 15 minutes.',
        'Accounts with MFA get `status: "mfa_required"` and an aal1 session; complete it with `POST /auth/mfa/verify`.',
      ].join('\n\n'),
      tags: ['Auth'],
      rateLimited: true,
      request: { body: loginRequestSchema },
      responses: {
        200: { description: 'Signed in (or MFA step required)', schema: loginResponseSchema },
        401: { description: '`invalid_credentials`' },
        403: { description: '`email_not_verified`, `account_suspended`, `account_inactive`' },
      },
    },
    async (req, res) => {
      const { email, password } = validated(req, 'body', loginRequestSchema)
      const ip = req.ip ?? null
      const emailHash = hashEmail(email, opts.cookieSecret)

      const lock = await deps.attempts.check(emailHash, ip)
      if (lock.locked && lock.until) {
        const seconds = Math.max(1, Math.ceil((lock.until.getTime() - lock.now.getTime()) / 1000))
        res.setHeader('Retry-After', String(seconds))
        throw new AppError(
          429,
          'too_many_attempts',
          `Too many sign-in attempts. Try again in ${Math.ceil(seconds / 60)} minute${seconds > 60 ? 's' : ''} or reset your password.`,
        )
      }

      let session: GoTrueSession
      try {
        session = await signIn(email, password)
      } catch (err) {
        if (!(err instanceof GoTrueError)) throw err
        // Correct password, unconfirmed address: only the password holder learns the account exists.
        if (err.errorCode === 'email_not_confirmed') {
          throw new AppError(403, 'email_not_verified', 'Please confirm your email address first. Check your inbox or request a new link.')
        }
        const state = await deps.attempts.record({ email, emailHash, ip, success: false })
        await sleep(progressiveDelayMs(state.failures))
        throw new AppError(401, 'invalid_credentials', 'Email or password is incorrect.')
      }

      await deps.attempts.record({ email, emailHash, ip, success: true })
      const { account, level } = await sessionFor(session)
      noStore(res)
      res.json({
        status: account.mfaEnrolled && level !== 'aal2' ? 'mfa_required' : 'ok',
        session: toSession(session),
        user: toMe(account, level),
      })
    },
  )

  // Sessions ------------------------------------------------------------------------------------

  route(
    {
      method: 'post',
      path: '/refresh',
      summary: 'Exchange a refresh token for a new session (rotating)',
      description: 'Takes `refreshToken` from the body, or the `rb_refresh` cookie. The old refresh token stops working.',
      tags: ['Auth'],
      rateLimited: true,
      request: { body: refreshRequestSchema },
      responses: {
        200: { description: 'New session', schema: sessionResponseSchema },
        401: { description: '`unauthenticated`, `invalid_token`' },
      },
    },
    async (req, res) => {
      const body = validated(req, 'body', refreshRequestSchema)
      const refreshToken = body.refreshToken ?? (req.cookies as Record<string, string | undefined>)[REFRESH_TOKEN_COOKIE]
      if (!refreshToken) throw new AppError(401, 'unauthenticated', 'Please sign in to continue.')
      let session: GoTrueSession
      try {
        session = await deps.gotrue.refreshGrant(refreshToken)
      } catch (err) {
        if (err instanceof GoTrueError) {
          if (err.status === 429) throw new AppError(429, 'rate_limited', 'Session refresh is temporarily limited. Please try again shortly.')
          if (err.status !== 400 && err.status !== 401) throw new AppError(503, 'service_unavailable', 'Your session could not be refreshed. Please try again.')
          throw new AppError(401, 'invalid_token', 'Your session is invalid or has expired. Please sign in again.')
        }
        throw err
      }
      const { account, level } = await sessionFor(session)
      noStore(res)
      res.json({ session: toSession(session), user: toMe(account, level) })
    },
  )

  async function logout(req: Request, scope: 'local' | 'global') {
    try {
      await deps.gotrue.logout(req.auth!.accessToken, scope)
    } catch (err) {
      // Already ended elsewhere: the outcome the caller wants.
      if (!(err instanceof GoTrueError)) throw err
      if (err.status === 429) throw new AppError(429, 'rate_limited', 'Sign-out is temporarily limited. Please try again shortly.')
      if (![401, 403, 404].includes(err.status)) throw new AppError(503, 'service_unavailable', 'Sign-out is temporarily unavailable. Please try again.')
    }
  }

  route(
    {
      method: 'post',
      path: '/logout',
      summary: 'Sign out of this session',
      tags: ['Auth'],
      auth: true,
      rateLimited: true,
      responses: { 204: { description: 'Signed out; the access and refresh tokens stop working immediately' } },
    },
    auth.requireAuth,
    async (req, res) => {
      await logout(req, 'local')
      res.status(204).end()
    },
  )

  route(
    {
      method: 'post',
      path: '/logout-all',
      summary: 'Sign out of every device',
      tags: ['Auth'],
      auth: true,
      rateLimited: true,
      responses: { 204: { description: 'Every session of the user has ended' } },
    },
    auth.requireAuth,
    async (req, res) => {
      await logout(req, 'global')
      res.status(204).end()
    },
  )

  route(
    {
      method: 'get',
      path: '/me',
      summary: 'The signed-in user',
      description: 'Works before the MFA step (`mfa.level` is then `aal1`), so the web app can route to /mfa.',
      tags: ['Auth'],
      auth: true,
      rateLimited: true,
      responses: { 200: { description: 'The current user and role-based home path', schema: meResponseSchema } },
    },
    auth.requireAuth,
    // An account pending deletion may still see itself, so the web app can offer the cancellation.
    auth.requireActiveAllowPendingDeletion,
    async (req, res) => {
      const account = await deps.accounts.findById(req.auth!.userId)
      if (!account) throw new AppError(401, 'invalid_token', 'Your session is invalid or has expired. Please sign in again.')
      res.setHeader('Cache-Control', 'no-store')
      res.json(toMe(account, req.auth!.aal))
    },
  )

  // Email verification --------------------------------------------------------------------------

  route(
    {
      method: 'post',
      path: '/verify-email',
      summary: 'Confirm an email address with the emailed token',
      tags: ['Auth'],
      rateLimited: true,
      request: { body: verifyEmailRequestSchema },
      responses: {
        200: { description: 'Email confirmed', schema: acceptedResponseSchema },
        400: { description: '`invalid_link` (unknown, used or expired)' },
      },
    },
    async (req, res) => {
      const { token } = validated(req, 'body', verifyEmailRequestSchema)
      const ok = await deps.emailTokens.consume(token, 'verify_email', async (userId) => {
        await deps.gotrue.adminUpdateUser(userId, { email_confirm: true })
      })
      if (!ok) throw invalidLink()
      res.json({ message: MESSAGES.verified })
    },
  )

  route(
    {
      method: 'post',
      path: '/verify-email/resend',
      summary: 'Send a new confirmation link',
      description: 'Always answers 202 with the same message. At most one email per minute per account.',
      tags: ['Auth'],
      rateLimited: true,
      request: { body: emailRequestSchema },
      responses: { 202: { description: 'Accepted', schema: acceptedResponseSchema } },
    },
    async (req, res) => {
      const { email } = validated(req, 'body', emailRequestSchema)
      await withFloor(async () => {
        const account = await deps.accounts.findByEmail(email)
        if (!account || account.emailVerified || account.status !== 'active') return
        const token = await deps.emailTokens.issue(account.id, 'verify_email', { cooldownMs: RESEND_COOLDOWN_MS })
        if (!token) return
        const message = verifyEmailTemplate({ fullName: account.fullName || 'there', url: link('/verify-email', token) })
        sendInBackground(deps.mailer, req.log, account.email, message)
      })
      res.status(202).json({ message: MESSAGES.resent })
    },
  )

  // Password reset ------------------------------------------------------------------------------

  route(
    {
      method: 'post',
      path: '/forgot-password',
      summary: 'Email a password reset link',
      description: 'Always answers 202 with the same message. The link works once and expires after 60 minutes.',
      tags: ['Auth'],
      rateLimited: true,
      request: { body: emailRequestSchema },
      responses: { 202: { description: 'Accepted', schema: acceptedResponseSchema } },
    },
    async (req, res) => {
      const { email } = validated(req, 'body', emailRequestSchema)
      await withFloor(async () => {
        const account = await deps.accounts.findByEmail(email)
        if (!account || account.status !== 'active') return
        const token = await deps.emailTokens.issue(account.id, 'reset_password')
        if (!token) return
        const message = resetPasswordTemplate({ fullName: account.fullName || 'there', url: link('/reset-password', token) })
        sendInBackground(deps.mailer, req.log, account.email, message)
      })
      res.status(202).json({ message: MESSAGES.forgot })
    },
  )

  route(
    {
      method: 'post',
      path: '/reset-password',
      summary: 'Set a new password with the emailed token',
      description: 'The token works once and expires after 60 minutes. Every existing session of the account is ended.',
      tags: ['Auth'],
      rateLimited: true,
      request: { body: resetPasswordRequestSchema },
      responses: {
        200: { description: 'Password changed', schema: acceptedResponseSchema },
        400: { description: '`invalid_link`, or `validation_error` for the password' },
      },
    },
    async (req, res) => {
      const { token, password } = validated(req, 'body', resetPasswordRequestSchema)
      let ok: boolean
      try {
        ok = await deps.emailTokens.consume(token, 'reset_password', async (userId) => {
          await deps.gotrue.adminUpdateUser(userId, { password })
          await deps.accounts.revokeAllSessions(userId)
        })
      } catch (err) {
        if (err instanceof GoTrueError && (err.errorCode === 'weak_password' || err.errorCode === 'same_password')) {
          throw passwordRejected(err)
        }
        throw err
      }
      if (!ok) throw invalidLink()
      res.json({ message: MESSAGES.reset })
    },
  )

  // MFA (TOTP) ----------------------------------------------------------------------------------

  route(
    {
      method: 'post',
      path: '/mfa/setup',
      summary: 'Start TOTP enrolment (employers and admins)',
      description: 'Returns the secret and QR code for an authenticator app. Confirm with `POST /auth/mfa/verify`.',
      tags: ['Auth'],
      auth: true,
      rateLimited: true,
      responses: {
        200: { description: 'Scan the QR code, then verify a code', schema: mfaSetupResponseSchema },
        409: { description: '`conflict`: MFA is already set up' },
      },
    },
    ...auth.protect('employer', 'admin'),
    async (req, res) => {
      const { userId, accessToken } = req.auth!
      const factors = await deps.accounts.totpFactors(userId)
      if (factors.some((f) => f.status === 'verified')) {
        throw new AppError(409, 'conflict', 'Two-step verification is already set up.')
      }
      // Abandoned enrolments are replaced, so the latest QR code is the only one that works.
      for (const f of factors) await deps.gotrue.unenrollFactor(accessToken, f.id)
      const enrolment = await deps.gotrue.enrollTotp(accessToken, 'Authenticator app')
      noStore(res)
      res.json({
        factorId: enrolment.id,
        secret: enrolment.totp.secret,
        uri: enrolment.totp.uri,
        qrCode: enrolment.totp.qr_code.startsWith('data:')
          ? enrolment.totp.qr_code
          : `data:image/svg+xml;utf8,${encodeURIComponent(enrolment.totp.qr_code)}`,
      })
    },
  )

  route(
    {
      method: 'post',
      path: '/mfa/verify',
      summary: 'Verify a TOTP code (finish enrolment or the sign-in step) or use a recovery code',
      description: [
        'With `code`: completes a pending enrolment (and returns 10 one-time recovery codes, shown once) or upgrades the session to aal2 after sign-in.',
        'With `recoveryCode`: removes the authenticator so the account can sign in with its password alone and set up MFA again. The session stays as it is (`session: null`).',
      ].join('\n\n'),
      tags: ['Auth'],
      auth: true,
      rateLimited: true,
      request: { body: mfaVerifyRequestSchema },
      responses: {
        200: { description: 'Verified', schema: mfaVerifyResponseSchema },
        400: { description: '`invalid_mfa_code`' },
        409: { description: '`conflict`: no authenticator is set up' },
      },
    },
    auth.requireAuth,
    auth.requireActive,
    async (req, res) => {
      const body = validated(req, 'body', mfaVerifyRequestSchema)
      const { userId, accessToken } = req.auth!
      const factors = await deps.accounts.totpFactors(userId)
      const verified = factors.filter((f) => f.status === 'verified')

      if ('recoveryCode' in body) {
        if (verified.length === 0) throw new AppError(409, 'conflict', 'Two-step verification is not set up.')
        if (!(await deps.accounts.useRecoveryCode(userId, body.recoveryCode))) {
          throw new AppError(400, 'invalid_mfa_code', 'That recovery code is not valid.')
        }
        for (const f of verified) await deps.gotrue.adminDeleteFactor(userId, f.id)
        await deps.accounts.audit({
          actorId: userId,
          action: 'auth.mfa_recovery_used',
          targetType: 'user',
          targetId: userId,
          ip: req.ip ?? null,
        })
        const account = await deps.accounts.findById(userId)
        noStore(res)
        res.json({ session: null, user: toMe(account!, req.auth!.aal) })
        return
      }

      const factor = body.factorId ? factors.find((f) => f.id === body.factorId) : (verified[0] ?? factors[0])
      if (!factor) throw new AppError(409, 'conflict', 'Two-step verification is not set up.')
      const enrolling = factor.status === 'unverified'

      let session: GoTrueSession
      try {
        session = await deps.gotrue.verifyTotp(accessToken, factor.id, body.code)
      } catch (err) {
        if (err instanceof GoTrueError && err.status < 500) {
          throw new AppError(400, 'invalid_mfa_code', 'That code is not valid. Check your authenticator app and try again.')
        }
        throw err
      }

      let recoveryCodes: string[] | undefined
      if (enrolling) {
        recoveryCodes = await deps.accounts.replaceRecoveryCodes(userId)
        await deps.accounts.audit({
          actorId: userId,
          action: 'auth.mfa_enrolled',
          targetType: 'user',
          targetId: userId,
          ip: req.ip ?? null,
        })
      }
      const account = await deps.accounts.findById(userId)
      noStore(res)
      res.json({
        session: toSession(session),
        user: toMe(account!, levelOf(session.accessToken)),
        ...(recoveryCodes ? { recoveryCodes } : {}),
      })
    },
  )

  return router
}
