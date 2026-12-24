import request from 'supertest'
import { describe, expect, it, vi } from 'vitest'
import { errorResponseSchema } from '@remotebpo/shared'
import { GoTrueError } from '../auth/gotrue'
import type { AuthRouteDeps } from '../routes/auth'
import { buildApp, signToken, unavailableAuthRoutes, users } from './helpers'

const validRegistration = {
  role: 'candidate',
  email: 'new.user@remotebpo.test',
  password: 'Remote!Bpo2026',
  fullName: 'New User',
  privacyConsent: true,
}

function code(res: request.Response) {
  return errorResponseSchema.parse(res.body).error.code
}

describe('auth routes: validation happens before Supabase Auth, the database or email', () => {
  // Every dependency rejects, so any request that got past validation would answer 500.
  // The auth rate limit (covered in rate-limit.test.ts) is raised so this suite can make many calls.
  const app = buildApp({ authRateLimit: 1000 })

  it.each([
    ['too short', 'Aa1!short'],
    ['no uppercase', 'remote!bpo2026'],
    ['no symbol', 'RemoteBpo2026'],
  ])('rejects a weak password (%s)', async (_label, password) => {
    const res = await request(app).post('/api/v1/auth/register').send({ ...validRegistration, password })
    expect(res.status).toBe(400)
    expect(code(res)).toBe('validation_error')
    expect(res.body.error.fields.password.length).toBeGreaterThan(0)
  })

  it('requires privacy consent', async () => {
    const res = await request(app).post('/api/v1/auth/register').send({ ...validRegistration, privacyConsent: false })
    expect(res.status).toBe(400)
    expect(res.body.error.fields.privacyConsent).toEqual(['You must accept the privacy notice to create an account'])
  })

  it('never lets anyone register as admin', async () => {
    const res = await request(app).post('/api/v1/auth/register').send({ ...validRegistration, role: 'admin' })
    expect(res.status).toBe(400)
    expect(res.body.error.fields.role).toBeDefined()
  })

  it('rejects malformed verification and reset tokens', async () => {
    expect((await request(app).post('/api/v1/auth/verify-email').send({ token: 'short' })).status).toBe(400)
    const reset = await request(app).post('/api/v1/auth/reset-password').send({ token: 'x'.repeat(43), password: 'weak' })
    expect(reset.status).toBe(400)
    expect(reset.body.error.fields.password).toBeDefined()
  })

  it('needs a session for /me, logout and MFA', async () => {
    for (const [method, path] of [
      ['get', '/api/v1/auth/me'],
      ['post', '/api/v1/auth/logout'],
      ['post', '/api/v1/auth/logout-all'],
      ['post', '/api/v1/auth/mfa/setup'],
      ['post', '/api/v1/auth/mfa/verify'],
    ] as const) {
      const res = await request(app)[method](path)
      expect(res.status, path).toBe(401)
      expect(code(res)).toBe('unauthenticated')
    }
  })

  it('offers MFA setup only to employers and admins', async () => {
    const token = await signToken(users.candidate)
    const res = await request(app).post('/api/v1/auth/mfa/setup').set('Authorization', `Bearer ${token}`)
    expect(res.status).toBe(403)
    expect(code(res)).toBe('forbidden')
  })

  it('refresh without any refresh token is 401', async () => {
    const res = await request(app).post('/api/v1/auth/refresh').send({})
    expect(res.status).toBe(401)
    expect(code(res)).toBe('unauthenticated')
  })
})

describe('login: lockout and generic errors (in-memory fakes)', () => {
  function appWith(overrides: Partial<AuthRouteDeps>) {
    const sleeps: number[] = []
    const deps = { ...unavailableAuthRoutes(), sleep: async (ms: number) => void sleeps.push(ms), ...overrides }
    return { app: buildApp({ authRoutes: deps, authRateLimit: 1000 }), sleeps }
  }

  it('refuses a locked email/IP with 429 and Retry-After, without asking Supabase Auth', async () => {
    const now = new Date('2026-12-01T12:00:00Z')
    const passwordGrant = vi.fn()
    const { app } = appWith({
      attempts: {
        check: async () => ({ locked: true, until: new Date(now.getTime() + 600_000), failures: 5, now }),
        record: vi.fn(),
      },
      gotrue: { ...unavailableAuthRoutes().gotrue, passwordGrant } as AuthRouteDeps['gotrue'],
    })
    const res = await request(app).post('/api/v1/auth/login').send({ email: 'a@b.test', password: 'whatever' })
    expect(res.status).toBe(429)
    expect(code(res)).toBe('too_many_attempts')
    expect(res.headers['retry-after']).toBe('600')
    expect(passwordGrant).not.toHaveBeenCalled()
  })

  it('records a failure, waits the progressive delay and answers with the generic error', async () => {
    const record = vi.fn(async () => ({ locked: false, until: null, failures: 3 }))
    const { app, sleeps } = appWith({
      attempts: { check: async () => ({ locked: false, until: null, failures: 2, now: new Date() }), record },
      gotrue: {
        ...unavailableAuthRoutes().gotrue,
        passwordGrant: async () => {
          throw new GoTrueError(400, 'invalid_credentials')
        },
      } as AuthRouteDeps['gotrue'],
    })
    const res = await request(app).post('/api/v1/auth/login').send({ email: 'A@B.test', password: 'wrong' })
    expect(res.status).toBe(401)
    expect(res.body).toEqual({ error: { code: 'invalid_credentials', message: 'Email or password is incorrect.' } })
    expect(sleeps).toEqual([1000])
    expect(record).toHaveBeenCalledWith(expect.objectContaining({ email: 'a@b.test', success: false }))
  })
})

describe('session refresh failures', () => {
  it.each([[400, 401], [401, 401], [429, 429], [403, 503]] as const)(
    'maps upstream %s to %s without treating temporary failures as invalid credentials', async (upstream, expected) => {
      const deps = unavailableAuthRoutes()
      deps.gotrue = { ...deps.gotrue, refreshGrant: vi.fn().mockRejectedValue(new GoTrueError(upstream, 'test_error')) } as AuthRouteDeps['gotrue']
      const app = buildApp({ authRoutes: deps, authRateLimit: 1000 })
      const response = await request(app).post('/api/v1/auth/refresh').send({ refreshToken: 'synthetic-refresh-token' })
      expect(response.status).toBe(expected)
      expect(code(response)).toBe(expected === 401 ? 'invalid_token' : expected === 429 ? 'rate_limited' : 'service_unavailable')
    },
  )
  it('requires signed CSRF before rotating a cookie-authenticated refresh token', async () => {
    const deps = unavailableAuthRoutes()
    const refresh = vi.fn()
    deps.gotrue = { ...deps.gotrue, refreshGrant: refresh } as AuthRouteDeps['gotrue']
    const app = buildApp({ authRoutes: deps, authRateLimit: 1000 })
    const response = await request(app).post('/api/v1/auth/refresh').set('Cookie', 'rb_refresh=synthetic-refresh-token').send({})
    expect(response.status).toBe(403)
    expect(code(response)).toBe('csrf_invalid')
    expect(refresh).not.toHaveBeenCalled()
  })
  it('does not claim logout succeeded when the auth provider rate limits revocation', async () => {
    const deps = unavailableAuthRoutes()
    deps.gotrue = { ...deps.gotrue, logout: vi.fn().mockRejectedValue(new GoTrueError(429, 'over_request_rate_limit')) } as AuthRouteDeps['gotrue']
    const app = buildApp({ authRoutes: deps, authRateLimit: 1000 })
    const response = await request(app).post('/api/v1/auth/logout').set('Authorization', `Bearer ${await signToken(users.candidate)}`)
    expect(response.status).toBe(429)
  })
})
