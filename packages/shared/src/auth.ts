import { z } from 'zod'
import { accountStatusSchema, userRoleSchema, type UserRole } from './enums'

/** httpOnly cookie holding the short-lived Supabase access token (set by Next.js route handlers). */
export const ACCESS_TOKEN_COOKIE = 'rb_access'
/** httpOnly cookie holding the rotating refresh token. */
export const REFRESH_TOKEN_COOKIE = 'rb_refresh'
/** Readable cookie holding the signed CSRF token (double-submit pattern). */
export const CSRF_COOKIE = 'rb_csrf'
/** Header that must echo the CSRF cookie on cookie-authenticated mutations. */
export const CSRF_HEADER = 'x-csrf-token'

/** Every `error.code` the API can return. Clients switch on these, never on messages. */
export const apiErrorCodes = [
  'validation_error',
  'invalid_json',
  'payload_too_large',
  'unauthenticated',
  'invalid_token',
  'forbidden',
  'account_suspended',
  'account_inactive',
  'email_not_verified',
  'csrf_invalid',
  'cors_forbidden',
  'rate_limited',
  'not_found',
  'conflict',
  'internal_error',
  'service_unavailable',
  'invalid_credentials',
  'too_many_attempts',
  'mfa_required',
  'invalid_mfa_code',
  'invalid_link',
] as const
export const apiErrorCodeSchema = z.enum(apiErrorCodes)
export type ApiErrorCode = z.infer<typeof apiErrorCodeSchema>

export const csrfTokenResponseSchema = z.object({ csrfToken: z.string() })
export type CsrfTokenResponse = z.infer<typeof csrfTokenResponseSchema>

// Passwords (BUILD_SPEC §8: min 10 + upper/lower/number/symbol) ---------------------------------

/** Longest accepted password: bcrypt (Supabase Auth) only uses the first 72 bytes. */
export const PASSWORD_MAX_LENGTH = 72
export const PASSWORD_MIN_LENGTH = 10
/** The symbol set Supabase Auth's `lower_upper_letters_digits_symbols` policy accepts. */
export const PASSWORD_SYMBOLS = '!@#$%^&*()_+-=[]{};\':"|<>?,./`~'

const escapeForClass = (chars: string) => chars.replace(/[\\\]^-]/g, '\\$&')
const SYMBOL = new RegExp(`[${escapeForClass(PASSWORD_SYMBOLS)}]`)

export type PasswordCheck = 'length' | 'lower' | 'upper' | 'number' | 'symbol'

export const passwordCheckLabels: Record<PasswordCheck, string> = {
  length: `At least ${PASSWORD_MIN_LENGTH} characters`,
  lower: 'A lowercase letter',
  upper: 'An uppercase letter',
  number: 'A number',
  symbol: 'A symbol',
}

/** Which policy rules a password meets; drives the live strength meter and the validator. */
export function passwordChecks(password: string): Record<PasswordCheck, boolean> {
  return {
    length: password.length >= PASSWORD_MIN_LENGTH,
    lower: /[a-z]/.test(password),
    upper: /[A-Z]/.test(password),
    number: /[0-9]/.test(password),
    symbol: SYMBOL.test(password),
  }
}

export const passwordSchema = z
  .string()
  .max(PASSWORD_MAX_LENGTH, `Use at most ${PASSWORD_MAX_LENGTH} characters`)
  .superRefine((value, ctx) => {
    const checks = passwordChecks(value)
    if (!checks.length) ctx.addIssue({ code: 'custom', message: `Use at least ${PASSWORD_MIN_LENGTH} characters` })
    if (!checks.lower) ctx.addIssue({ code: 'custom', message: 'Add a lowercase letter' })
    if (!checks.upper) ctx.addIssue({ code: 'custom', message: 'Add an uppercase letter' })
    if (!checks.number) ctx.addIssue({ code: 'custom', message: 'Add a number' })
    if (!checks.symbol) ctx.addIssue({ code: 'custom', message: 'Add a symbol' })
  })

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(254, 'Email address is too long')
  .pipe(z.email('Enter a valid email address'))

// Requests ----------------------------------------------------------------------------------------

/** Only candidates and employers can register; admins are promoted by an operator. */
export const registerRoleSchema = z.enum(['candidate', 'employer'])

export const registerRequestSchema = z.object({
  role: registerRoleSchema,
  email: emailSchema,
  password: passwordSchema,
  fullName: z.string().trim().min(1, 'Enter your full name').max(120, 'Use at most 120 characters'),
  privacyConsent: z.literal(true, 'You must accept the privacy notice to create an account'),
})
export type RegisterRequest = z.infer<typeof registerRequestSchema>

export const loginRequestSchema = z.object({
  email: emailSchema,
  // No policy check on login: older passwords may predate it, and the error must stay generic.
  password: z.string().min(1, 'Enter your password').max(PASSWORD_MAX_LENGTH),
})
export type LoginRequest = z.infer<typeof loginRequestSchema>

export const refreshRequestSchema = z.object({
  /** Optional: the `rb_refresh` cookie is used when the body has no token. */
  refreshToken: z.string().min(1).max(512).optional(),
})

export const emailRequestSchema = z.object({ email: emailSchema })

/** One-time tokens from emailed links: 32 random bytes, base64url. */
export const emailTokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/, 'This link is invalid')

export const verifyEmailRequestSchema = z.object({ token: emailTokenSchema })

export const resetPasswordRequestSchema = z.object({ token: emailTokenSchema, password: passwordSchema })

export const totpCodeSchema = z.string().regex(/^\d{6}$/, 'Enter the 6-digit code')
/** Recovery codes look like `abcde-fghij` (case-insensitive). */
export const recoveryCodeSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z2-9]{5}-[a-z2-9]{5}$/, 'Enter a recovery code like abcde-12345')

export const mfaVerifyRequestSchema = z.union([
  z.object({ code: totpCodeSchema, factorId: z.uuid().optional() }).strict(),
  z.object({ recoveryCode: recoveryCodeSchema }).strict(),
])
export type MfaVerifyRequest = z.infer<typeof mfaVerifyRequestSchema>

// Responses ---------------------------------------------------------------------------------------

export const authSessionSchema = z.object({
  accessToken: z.string(),
  refreshToken: z.string(),
  /** Unix seconds when the access token expires. */
  expiresAt: z.number().int(),
})
export type AuthSession = z.infer<typeof authSessionSchema>

export const authenticatorLevelSchema = z.enum(['aal1', 'aal2'])

export const meResponseSchema = z.object({
  id: z.uuid(),
  email: z.string(),
  role: userRoleSchema,
  status: accountStatusSchema,
  fullName: z.string(),
  emailVerified: z.boolean(),
  mfa: z.object({
    /** The user has a verified TOTP factor. */
    enrolled: z.boolean(),
    /** Assurance level of the current session. */
    level: authenticatorLevelSchema,
  }),
  /** Where to send the user after signing in (role-based redirect). */
  homePath: z.string(),
})
export type MeResponse = z.infer<typeof meResponseSchema>

export const loginResponseSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('ok'), session: authSessionSchema, user: meResponseSchema }),
  /** Password accepted; the session is aal1 until `POST /auth/mfa/verify` succeeds. */
  z.object({ status: z.literal('mfa_required'), session: authSessionSchema, user: meResponseSchema }),
])
export type LoginResponse = z.infer<typeof loginResponseSchema>

export const sessionResponseSchema = z.object({ session: authSessionSchema, user: meResponseSchema })
export type SessionResponse = z.infer<typeof sessionResponseSchema>

export const acceptedResponseSchema = z.object({ message: z.string() })
export type AcceptedResponse = z.infer<typeof acceptedResponseSchema>

/** `verificationRequired` reflects the server setting only, never whether the account exists. */
export const registerResponseSchema = acceptedResponseSchema.extend({ verificationRequired: z.boolean() })
export type RegisterResponse = z.infer<typeof registerResponseSchema>

export const mfaSetupResponseSchema = z.object({
  factorId: z.uuid(),
  /** Base32 secret for manual entry. */
  secret: z.string(),
  /** otpauth:// URI. */
  uri: z.string(),
  /** QR code as an SVG data URI. */
  qrCode: z.string(),
})
export type MfaSetupResponse = z.infer<typeof mfaSetupResponseSchema>

export const mfaVerifyResponseSchema = z.object({
  session: authSessionSchema.nullable(),
  user: meResponseSchema,
  /** Present only when an enrolment was just completed; shown once. */
  recoveryCodes: z.array(z.string()).optional(),
})
export type MfaVerifyResponse = z.infer<typeof mfaVerifyResponseSchema>

/** Landing page after sign-in for each role (BUILD_SPEC §8: role-based redirects). */
export function homePathForRole(role: UserRole): string {
  switch (role) {
    case 'candidate':
      return '/candidate/dashboard'
    case 'employer':
      return '/employer/dashboard'
    case 'admin':
      return '/admin/overview'
  }
}
