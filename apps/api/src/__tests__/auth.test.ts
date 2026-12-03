import request from 'supertest'
import { describe, expect, it, vi } from 'vitest'
import { ACCESS_TOKEN_COOKIE, errorResponseSchema } from '@remotebpo/shared'
import type { AppContext } from '../app'
import { buildApp, findProfile, ISSUER, otherPrivateKey, signToken, users } from './helpers'

/** Mounts a set of guarded routes on /api/v1/test. */
function mountTestRoutes({ v1, auth }: AppContext) {
  const whoami = (req: import('express').Request, res: import('express').Response) => {
    res.json({ userId: req.auth?.userId, role: req.auth?.role, tokenSource: req.auth?.tokenSource })
  }
  v1.get('/test/any', ...auth.protect(), whoami)
  v1.get('/test/employer', ...auth.protect('employer'), whoami)
  v1.get('/test/staff', ...auth.protect('employer', 'admin'), whoami)
  v1.get('/test/verified', ...auth.protect('candidate'), auth.requireVerifiedEmail, whoami)
  // Guards used individually, without protect(): suspension must still be checkable on its own.
  v1.get('/test/auth-only', auth.requireAuth, whoami)
  v1.get('/test/active', auth.requireAuth, auth.requireActive, whoami)
  v1.post('/test/employer', ...auth.protect('employer'), whoami)
}

const app = buildApp({ extend: mountTestRoutes })
const bearer = async (sub: string, opts?: Parameters<typeof signToken>[1]) => `Bearer ${await signToken(sub, opts)}`

function expectError(res: request.Response, status: number, code: string) {
  expect(res.status).toBe(status)
  expect(errorResponseSchema.parse(res.body).error.code).toBe(code)
}

describe('requireAuth', () => {
  it('rejects a request with no token (401 unauthenticated)', async () => {
    const res = await request(app).get('/api/v1/test/any')
    expectError(res, 401, 'unauthenticated')
    expect(res.headers['www-authenticate']).toBe('Bearer')
  })

  it.each([
    ['a malformed Authorization header', 'Token abc'],
    ['an empty bearer', 'Bearer '],
    ['a non-JWT string', 'Bearer not-a-jwt'],
  ])('rejects %s (401 invalid_token)', async (_label, header) => {
    const res = await request(app).get('/api/v1/test/any').set('Authorization', header)
    expectError(res, 401, 'invalid_token')
  })

  it('rejects an expired token', async () => {
    const past = Math.floor(Date.now() / 1000) - 120
    const res = await request(app)
      .get('/api/v1/test/any')
      .set('Authorization', await bearer(users.candidate, { expiresIn: past }))
    expectError(res, 401, 'invalid_token')
    expect(res.headers['www-authenticate']).toContain('invalid_token')
  })

  it('rejects a token signed with another key', async () => {
    const res = await request(app)
      .get('/api/v1/test/any')
      .set('Authorization', await bearer(users.candidate, { key: otherPrivateKey }))
    expectError(res, 401, 'invalid_token')
  })

  it('rejects a wrong issuer or audience', async () => {
    const wrongIss = await request(app)
      .get('/api/v1/test/any')
      .set('Authorization', await bearer(users.candidate, { issuer: 'https://evil.example/auth/v1' }))
    expectError(wrongIss, 401, 'invalid_token')
    const wrongAud = await request(app)
      .get('/api/v1/test/any')
      .set('Authorization', await bearer(users.candidate, { audience: 'anon' }))
    expectError(wrongAud, 401, 'invalid_token')
  })

  it('rejects an HS256 token such as the anon or service-role key', async () => {
    const { SignJWT } = await import('jose')
    const hs = await new SignJWT({ role: 'service_role' })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(users.admin)
      .setIssuer(ISSUER)
      .setAudience('authenticated')
      .setExpirationTime('1h')
      .sign(new TextEncoder().encode('super-secret-jwt-token-with-at-least-32-characters-long'))
    const res = await request(app).get('/api/v1/test/any').set('Authorization', `Bearer ${hs}`)
    expectError(res, 401, 'invalid_token')
  })

  it('rejects a valid token whose user has no profile', async () => {
    const res = await request(app).get('/api/v1/test/any').set('Authorization', await bearer(users.noProfile))
    expectError(res, 401, 'invalid_token')
  })

  it('accepts a valid bearer token and loads the role from the profile', async () => {
    const res = await request(app).get('/api/v1/test/any').set('Authorization', await bearer(users.candidate))
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ userId: users.candidate, role: 'candidate', tokenSource: 'bearer' })
  })

  it('accepts the access token from the session cookie', async () => {
    const token = await signToken(users.employer)
    const res = await request(app).get('/api/v1/test/employer').set('Cookie', `${ACCESS_TOKEN_COOKIE}=${token}`)
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ userId: users.employer, role: 'employer', tokenSource: 'cookie' })
  })
})

describe('requireRole', () => {
  it('rejects a candidate token on an employer-only route (403 forbidden)', async () => {
    const res = await request(app).get('/api/v1/test/employer').set('Authorization', await bearer(users.candidate))
    expectError(res, 403, 'forbidden')
  })

  it('ignores role claims in the token: only profiles.role counts', async () => {
    const forged = await bearer(users.candidate, {
      claims: { role: 'employer', app_metadata: { role: 'admin' }, user_metadata: { role: 'employer' } },
    })
    const res = await request(app).get('/api/v1/test/employer').set('Authorization', forged)
    expectError(res, 403, 'forbidden')
  })

  it('ignores a role sent in the request body or query', async () => {
    const res = await request(app)
      .post('/api/v1/test/employer?role=employer')
      .set('Authorization', await bearer(users.candidate))
      .send({ role: 'employer' })
    expectError(res, 403, 'forbidden')
  })

  it('allows any of several roles', async () => {
    const employer = await request(app).get('/api/v1/test/staff').set('Authorization', await bearer(users.employer))
    const admin = await request(app).get('/api/v1/test/staff').set('Authorization', await bearer(users.admin))
    const candidate = await request(app).get('/api/v1/test/staff').set('Authorization', await bearer(users.candidate))
    expect(employer.status).toBe(200)
    expect(admin.status).toBe(200)
    expectError(candidate, 403, 'forbidden')
  })

  it('reads the role fresh on every request (a role change applies immediately)', async () => {
    const lookup = vi.fn(findProfile)
    const changing = buildApp({ findProfile: lookup, extend: mountTestRoutes })
    const token = await bearer(users.candidate)
    lookup.mockResolvedValueOnce({
      id: users.candidate,
      role: 'employer',
      status: 'active',
      emailVerifiedAt: new Date(),
      sessionActive: true,
      mfaEnrolled: false,
    })
    expect((await request(changing).get('/api/v1/test/employer').set('Authorization', token)).status).toBe(200)
    expectError(await request(changing).get('/api/v1/test/employer').set('Authorization', token), 403, 'forbidden')
    expect(lookup).toHaveBeenCalledTimes(2)
  })
})

describe('requireActive', () => {
  it('blocks a suspended user even when the role matches', async () => {
    const res = await request(app).get('/api/v1/test/employer').set('Authorization', await bearer(users.suspended))
    expectError(res, 403, 'account_suspended')
  })

  it('blocks a suspended user on a route that needs only requireAuth + requireActive', async () => {
    const token = await bearer(users.suspended)
    expectError(await request(app).get('/api/v1/test/active').set('Authorization', token), 403, 'account_suspended')
    // requireAuth alone identifies the user but does not decide about suspension.
    expect((await request(app).get('/api/v1/test/auth-only').set('Authorization', token)).status).toBe(200)
  })

  it('blocks an account pending deletion', async () => {
    const res = await request(app).get('/api/v1/test/any').set('Authorization', await bearer(users.pendingDeletion))
    expectError(res, 403, 'account_inactive')
  })
})

describe('requireVerifiedEmail', () => {
  it('blocks a user without a confirmed email', async () => {
    const res = await request(app).get('/api/v1/test/verified').set('Authorization', await bearer(users.unverified))
    expectError(res, 403, 'email_not_verified')
  })

  it('allows a verified user', async () => {
    const res = await request(app).get('/api/v1/test/verified').set('Authorization', await bearer(users.candidate))
    expect(res.status).toBe(200)
  })
})

describe('guard ordering', () => {
  it('fails loudly (500, generic body) when a guard is mounted without requireAuth', async () => {
    const misordered = buildApp({
      extend({ v1, auth }) {
        v1.get('/test/misordered', auth.requireRole('admin'), (_req, res) => {
          res.json({ ok: true })
        })
      },
    })
    const res = await request(misordered).get('/api/v1/test/misordered')
    expectError(res, 500, 'internal_error')
  })
})

describe('sessions and MFA', () => {
  it('rejects a token whose session has ended (logout, logout-all, password reset)', async () => {
    const res = await request(app).get('/api/v1/test/auth-only').set('Authorization', await bearer(users.revokedSession))
    expectError(res, 401, 'invalid_token')
  })

  it('rejects a token without a session id', async () => {
    const token = await bearer(users.candidate, { claims: { session_id: undefined } })
    expectError(await request(app).get('/api/v1/test/any').set('Authorization', token), 401, 'invalid_token')
  })

  it('requires the MFA step (aal2) on protected routes once a factor is enrolled', async () => {
    const aal1 = await bearer(users.mfaEmployer, { claims: { aal: 'aal1' } })
    expectError(await request(app).get('/api/v1/test/employer').set('Authorization', aal1), 403, 'mfa_required')
    // requireAuth alone (e.g. /auth/me, /auth/mfa/verify) still identifies the user.
    expect((await request(app).get('/api/v1/test/auth-only').set('Authorization', aal1)).status).toBe(200)

    const aal2 = await bearer(users.mfaEmployer, { claims: { aal: 'aal2' } })
    expect((await request(app).get('/api/v1/test/employer').set('Authorization', aal2)).status).toBe(200)
  })

  it('does not require aal2 from users without MFA', async () => {
    const token = await bearer(users.employer, { claims: { aal: 'aal1' } })
    expect((await request(app).get('/api/v1/test/employer').set('Authorization', token)).status).toBe(200)
  })
})
