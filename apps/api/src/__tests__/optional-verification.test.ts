import request from 'supertest'
import { describe, expect, it, vi } from 'vitest'
import { createApp } from '../app'
import type { Account } from '../auth/accounts'
import { GoTrueError } from '../auth/gotrue'
import { createLogger } from '../logger'
import type { AuthRouteDeps } from '../routes/auth'
import { findProfile, signToken, testConfig, unavailableAuthRoutes, users, verifyToken } from './helpers'

const account: Account = { id: users.candidate, email: 'new@remotebpo.test', fullName: 'New User', role: 'candidate', status: 'active', emailVerified: false, mfaEnrolled: false }
const login = { email: account.email, password: 'NewPassword!2026' }
const registration = { ...login, fullName: 'New User', role: 'candidate', privacyConsent: true }

async function setup(requireEmailVerification: boolean, opts: { status?: Account['status']; exists?: boolean; wrongPassword?: boolean } = {}) {
  const base = unavailableAuthRoutes()
  const accessToken = await signToken(account.id)
  let confirmed = false
  const found = { ...account, status: opts.status ?? account.status }
  const update = vi.fn(async () => { confirmed = true })
  const issue = vi.fn().mockResolvedValue('x'.repeat(43))
  const send = vi.fn().mockResolvedValue(undefined)
  const passwordGrant = vi.fn(async () => {
    if (opts.wrongPassword) throw new GoTrueError(400, 'invalid_credentials')
    if (!confirmed) throw new GoTrueError(400, 'email_not_confirmed')
    return { accessToken, refreshToken: 'refresh', expiresAt: Math.floor(Date.now() / 1000) + 3600, user: { id: account.id } }
  })
  const authRoutes = {
    ...base,
    gotrue: { passwordGrant, adminUpdateUser: update, adminCreateUser: async () => ({ id: account.id }) },
    accounts: {
      findByEmail: async () => (opts.exists === false ? null : found),
      findById: async () => ({ ...found, emailVerified: confirmed }),
      recordPrivacyConsent: async () => {},
    },
    attempts: {
      check: async () => ({ locked: false, until: null, failures: 0, now: new Date() }),
      record: async () => ({ locked: false, until: null, failures: 1 }),
    },
    emailTokens: { ...base.emailTokens, issue },
    mailer: { send },
  } as unknown as AuthRouteDeps
  const app = createApp({ ...testConfig, requireEmailVerification }, createLogger(testConfig), {
    checkReady: async () => {}, verifyToken, findProfile, authRoutes,
  })
  return { app, update, issue, send }
}

describe('REQUIRE_EMAIL_VERIFICATION', () => {
  it('is on by default', () => expect(testConfig.requireEmailVerification).toBe(true))

  it('on: login refuses an unconfirmed address', async () => {
    const t = await setup(true)
    const res = await request(t.app).post('/api/v1/auth/login').send(login)
    expect(res.status).toBe(403)
    expect(res.body.error.code).toBe('email_not_verified')
    expect(t.update).not.toHaveBeenCalled()
  })

  it('off: a correct password confirms the address and signs in', async () => {
    const t = await setup(false)
    const res = await request(t.app).post('/api/v1/auth/login').send(login)
    expect(res.status).toBe(200)
    expect(res.body.user.emailVerified).toBe(true)
    expect(t.update).toHaveBeenCalledWith(account.id, { email_confirm: true })
  })

  it('off: a wrong password never confirms the address', async () => {
    const t = await setup(false, { wrongPassword: true })
    expect((await request(t.app).post('/api/v1/auth/login').send(login)).status).toBe(401)
    expect(t.update).not.toHaveBeenCalled()
  })

  it('off: a suspended account is not confirmed', async () => {
    const t = await setup(false, { status: 'suspended' })
    expect((await request(t.app).post('/api/v1/auth/login').send(login)).status).toBe(403)
    expect(t.update).not.toHaveBeenCalled()
  })

  it('off: register sends no link and answers alike for new and existing addresses', async () => {
    const bodies = []
    for (const exists of [true, false]) {
      const t = await setup(false, { exists })
      const res = await request(t.app).post('/api/v1/auth/register').send(registration)
      expect(res.status).toBe(202)
      expect(res.body.verificationRequired).toBe(false)
      expect(t.issue).not.toHaveBeenCalled()
      expect(t.send).not.toHaveBeenCalled()
      bodies.push(res.body)
    }
    expect(bodies[0]).toEqual(bodies[1])
  })
})
