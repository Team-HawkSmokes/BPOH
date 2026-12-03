import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, type CryptoKey, type JWTPayload } from 'jose'
import type { DestinationStream } from 'pino'
import type { AccountStatus, UserRole } from '@remotebpo/shared'
import { createApp, type CreateAppOptions } from '../app'
import type { AuthRouteDeps } from '../routes/auth'
import type { AuthProfile } from '../auth/profiles'
import { createTokenVerifier } from '../auth/tokens'
import { loadConfig } from '../config'
import { createLogger } from '../logger'

export const SUPABASE_URL = 'http://127.0.0.1:54321'
export const ISSUER = `${SUPABASE_URL}/auth/v1`

export const testConfig = loadConfig({
  NODE_ENV: 'test',
  LOG_LEVEL: 'silent',
  CORS_ORIGIN: 'http://localhost:3000',
  DATABASE_URL: 'postgresql://postgres:postgres@127.0.0.1:54322/postgres',
  SUPABASE_URL,
  SUPABASE_ANON_KEY: 'test-anon-key',
  SUPABASE_SERVICE_ROLE_KEY: 'test-service-role-key',
  COOKIE_SECRET: 'test-cookie-secret-0123456789abcdef0123456789',
})

/** A local ES256 key pair standing in for the Supabase JWKS. */
const signing = await generateKeyPair('ES256')
const otherSigning = await generateKeyPair('ES256')
const publicJwk = { ...(await exportJWK(signing.publicKey)), kid: 'test-key', alg: 'ES256', use: 'sig' }
export const keySet = createLocalJWKSet({ keys: [publicJwk] })

export const verifyToken = createTokenVerifier({ keySet, issuer: ISSUER })

export const users = {
  candidate: '11111111-1111-4111-8111-111111111111',
  employer: '22222222-2222-4222-8222-222222222222',
  admin: '33333333-3333-4333-8333-333333333333',
  suspended: '44444444-4444-4444-8444-444444444444',
  unverified: '55555555-5555-4555-8555-555555555555',
  pendingDeletion: '66666666-6666-4666-8666-666666666666',
  noProfile: '77777777-7777-4777-8777-777777777777',
  /** Employer with a verified TOTP factor. */
  mfaEmployer: '88888888-8888-4888-8888-888888888888',
  /** Candidate whose session was ended (logout, logout-all or password reset). */
  revokedSession: '99999999-9999-4999-8999-999999999999',
} as const

const profile = (
  id: string,
  role: UserRole,
  status: AccountStatus = 'active',
  verified = true,
  extra: Partial<AuthProfile> = {},
): AuthProfile => ({
  id,
  role,
  status,
  emailVerifiedAt: verified ? new Date('2026-11-01T00:00:00Z') : null,
  sessionActive: true,
  mfaEnrolled: false,
  ...extra,
})

export const profiles = new Map<string, AuthProfile>([
  [users.candidate, profile(users.candidate, 'candidate')],
  [users.employer, profile(users.employer, 'employer')],
  [users.admin, profile(users.admin, 'admin')],
  [users.suspended, profile(users.suspended, 'employer', 'suspended')],
  [users.unverified, profile(users.unverified, 'candidate', 'active', false)],
  [users.pendingDeletion, profile(users.pendingDeletion, 'candidate', 'pending_deletion')],
  [users.mfaEmployer, profile(users.mfaEmployer, 'employer', 'active', true, { mfaEnrolled: true })],
  [users.revokedSession, profile(users.revokedSession, 'candidate', 'active', true, { sessionActive: false })],
])

export const findProfile = async (id: string, _sessionId: string) => profiles.get(id) ?? null

type SignOptions = {
  claims?: JWTPayload
  issuer?: string
  audience?: string
  expiresIn?: string | number
  key?: CryptoKey
  kid?: string
}

/** Signs an access token shaped like Supabase's. */
export function signToken(sub: string, opts: SignOptions = {}) {
  return new SignJWT({ role: 'authenticated', session_id: 'aaaaaaaa-0000-4000-8000-000000000000', ...opts.claims })
    .setProtectedHeader({ alg: 'ES256', kid: opts.kid ?? 'test-key' })
    .setSubject(sub)
    .setIssuer(opts.issuer ?? ISSUER)
    .setAudience(opts.audience ?? 'authenticated')
    .setIssuedAt()
    .setExpirationTime(opts.expiresIn ?? '1h')
    .sign(opts.key ?? signing.privateKey)
}

export const otherPrivateKey = otherSigning.privateKey

const unavailable = () => Promise.reject(new Error('auth dependencies are not available in unit tests'))

/**
 * Auth route dependencies for database-free unit tests: every call fails loudly, so a test proves
 * that a request was rejected before reaching Supabase Auth, the database or the mailer.
 */
export function unavailableAuthRoutes(): AuthRouteDeps {
  const gotrue = new Proxy({}, { get: () => unavailable }) as AuthRouteDeps['gotrue']
  const accounts = new Proxy({}, { get: () => unavailable }) as AuthRouteDeps['accounts']
  return {
    gotrue,
    accounts,
    attempts: { check: unavailable, record: unavailable },
    emailTokens: { issue: unavailable, consume: unavailable },
    mailer: { send: unavailable },
    sleep: async () => {},
  }
}

export function buildApp(overrides: Partial<CreateAppOptions> = {}, destination?: DestinationStream) {
  const logger = destination
    ? createLogger({ logLevel: 'info', nodeEnv: 'test' }, destination)
    : createLogger(testConfig)
  return createApp(testConfig, logger, {
    checkReady: async () => {},
    verifyToken,
    findProfile,
    authRoutes: unavailableAuthRoutes(),
    ...overrides,
  })
}
