/**
 * Phase 3B auth endpoints against the real local stack: Supabase Auth (GoTrue), Postgres
 * (login_attempts, one-time tokens) and Mailpit (emails sent over SMTP by the API mailer).
 *
 * Needs `pnpm db:start && pnpm db:reset`. Run with `pnpm --filter @remotebpo/api test:integration`.
 */
import request from 'supertest'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { Express } from 'express'
import { hashEmail } from '../../auth/lockout'
import type { Config } from '../../config'
import {
  buildIntegrationApp,
  countEmails,
  createConfirmedUser,
  deleteTestUsers,
  pool,
  randomIp,
  testEmail,
  tokenFromEmail,
  totp,
  waitForEmail,
} from './stack'

const PASSWORD = 'Remote!Bpo2026'
const PREFIXES = ['reg', 'enum', 'lock', 'reset', 'sess', 'employer', 'candidate']

let app: Express
let config: Config
/** Progressive delays and response floors requested by the API (recorded instead of waited). */
const sleeps: number[] = []

beforeAll(() => {
  ;({ app, config } = buildIntegrationApp({
    sleep: async (ms) => void sleeps.push(ms),
    authRateLimit: 10_000,
    extend({ v1, auth }) {
      v1.get('/it/employer', ...auth.protect('employer'), (_req, res) => res.json({ ok: true }))
    },
  }))
})

beforeEach(() => {
  sleeps.length = 0
})

afterAll(async () => {
  await deleteTestUsers(PREFIXES)
  await pool.end()
})

/** A client with its own IP (X-Forwarded-For; the API trusts one proxy hop). */
function client(ip = randomIp()) {
  return {
    post: (path: string, body?: object, token?: string) => {
      const r = request(app).post(`/api/v1/auth${path}`).set('X-Forwarded-For', ip)
      if (token) r.set('Authorization', `Bearer ${token}`)
      return r.send(body ?? {})
    },
    get: (path: string, token: string) =>
      request(app).get(`/api/v1${path}`).set('X-Forwarded-For', ip).set('Authorization', `Bearer ${token}`),
  }
}

async function register(email: string, role: 'candidate' | 'employer' = 'candidate') {
  return client().post('/register', { role, email, password: PASSWORD, fullName: 'Jamie Cruz', privacyConsent: true })
}

describe('register -> verify -> login', () => {
  it('works end to end with the email arriving in Mailpit', async () => {
    const email = testEmail('reg')
    const c = client()
    const res = await register(email)
    expect(res.status).toBe(202)
    expect(res.body.message).toMatch(/Check your inbox/)

    const profile = await pool.query(
      `select p.role, p.privacy_consented_at, p.email_verified_at from public.profiles p
       join auth.users u on u.id = p.id where u.email = $1`,
      [email],
    )
    expect(profile.rows[0]).toMatchObject({ role: 'candidate', email_verified_at: null })
    expect(profile.rows[0].privacy_consented_at).toBeInstanceOf(Date)

    // Before verification: correct password, but no session.
    const early = await c.post('/login', { email, password: PASSWORD })
    expect(early.status).toBe(403)
    expect(early.body.error.code).toBe('email_not_verified')

    const message = await waitForEmail(email, { subject: 'Confirm your email for RemoteBPO Hub' })
    expect(message.HTML).toContain('Confirm email')
    const token = tokenFromEmail(message, '/verify-email')

    const verified = await c.post('/verify-email', { token })
    expect(verified.status).toBe(200)
    // The link works once.
    expect((await c.post('/verify-email', { token })).body.error.code).toBe('invalid_link')

    const login = await c.post('/login', { email, password: PASSWORD })
    expect(login.status).toBe(200)
    expect(login.headers['cache-control']).toBe('no-store')
    expect(login.body.status).toBe('ok')
    expect(login.body.user).toMatchObject({ email, role: 'candidate', emailVerified: true, homePath: '/candidate/dashboard' })

    const me = await c.get('/auth/me', login.body.session.accessToken)
    expect(me.status).toBe(200)
    expect(me.body).toMatchObject({ role: 'candidate', fullName: 'Jamie Cruz', mfa: { enrolled: false, level: 'aal1' } })
  })

  it('registers employers with the employer home path', async () => {
    const email = testEmail('reg')
    expect((await register(email, 'employer')).status).toBe(202)
    const token = tokenFromEmail(await waitForEmail(email), '/verify-email')
    expect((await client().post('/verify-email', { token })).status).toBe(200)
    const login = await client().post('/login', { email, password: PASSWORD })
    expect(login.body.user).toMatchObject({ role: 'employer', homePath: '/employer/dashboard' })
  })

  it('rejects weak passwords and missing consent without creating an account', async () => {
    const email = testEmail('reg')
    for (const password of ['short!A1', 'nouppercase!2026', 'NoSymbolHere2026', 'NO-LOWER-2026!']) {
      const res = await client().post('/register', { role: 'candidate', email, password, fullName: 'X', privacyConsent: true })
      expect(res.status, password).toBe(400)
      expect(res.body.error.fields.password).toBeDefined()
    }
    const noConsent = await client().post('/register', { role: 'candidate', email, password: PASSWORD, fullName: 'X' })
    expect(noConsent.status).toBe(400)
    expect((await pool.query('select 1 from auth.users where email = $1', [email])).rowCount).toBe(0)
  })

  it('resend sends a new link and invalidates the previous one', async () => {
    const email = testEmail('reg')
    await register(email)
    const first = tokenFromEmail(await waitForEmail(email), '/verify-email')
    // Skip the one-minute cooldown.
    await pool.query(
      `update public.auth_email_tokens set created_at = now() - interval '2 minutes'
       where user_id = (select id from auth.users where email = $1)`,
      [email],
    )
    expect((await client().post('/verify-email/resend', { email })).status).toBe(202)
    const second = tokenFromEmail(await waitForEmail(email, { count: 2 }), '/verify-email')
    expect(second).not.toBe(first)
    expect((await client().post('/verify-email', { token: first })).body.error.code).toBe('invalid_link')
    expect((await client().post('/verify-email', { token: second })).status).toBe(200)
  })
})

describe('no user enumeration', () => {
  it('answers an unknown email exactly like a wrong password', async () => {
    const user = await createConfirmedUser('candidate')
    const wrong = await client().post('/login', { email: user.email, password: 'Wrong!Pass2026' })
    const wrongSleeps = [...sleeps]
    sleeps.length = 0
    const unknown = await client().post('/login', { email: testEmail('enum'), password: 'Wrong!Pass2026' })
    expect(wrong.status).toBe(401)
    expect(unknown.status).toBe(401)
    expect(unknown.body).toEqual(wrong.body)
    expect(wrong.body).toEqual({ error: { code: 'invalid_credentials', message: 'Email or password is incorrect.' } })
    // Same progressive delay for both.
    expect(sleeps).toEqual(wrongSleeps)
  })

  it('register, forgot-password and resend answer the same for existing and unknown emails', async () => {
    const user = await createConfirmedUser('candidate')
    const unknown = testEmail('enum')
    for (const [path, body] of [
      ['/register', { role: 'candidate', password: PASSWORD, fullName: 'Jamie', privacyConsent: true }],
      ['/forgot-password', {}],
      ['/verify-email/resend', {}],
    ] as const) {
      const a = await client().post(path, { ...body, email: user.email })
      const b = await client().post(path, { ...body, email: unknown })
      expect(a.status, path).toBe(202)
      expect(b.status, path).toBe(202)
      expect(a.body, path).toEqual(b.body)
    }
    // The owner of the existing account is told about the attempt instead.
    expect((await waitForEmail(user.email, { subject: 'You already have a RemoteBPO Hub account' })).Text).toContain('/login')
  })
})

describe('lockout', () => {
  it('locks an email after 5 failures for 15 minutes with a progressive delay', async () => {
    const user = await createConfirmedUser('candidate')
    const c = client()
    for (let i = 1; i <= 5; i++) {
      expect((await c.post('/login', { email: user.email, password: `Wrong!Pass${i}` })).status, `attempt ${i}`).toBe(401)
    }
    expect(sleeps).toEqual([250, 500, 1000, 2000, 4000])

    // 6th attempt, even with the correct password and from another IP.
    const locked = await client().post('/login', { email: user.email, password: user.password })
    expect(locked.status).toBe(429)
    expect(locked.body.error.code).toBe('too_many_attempts')
    const retryAfter = Number(locked.headers['retry-after'])
    expect(retryAfter).toBeGreaterThan(14 * 60)
    expect(retryAfter).toBeLessThanOrEqual(15 * 60)

    const emailHash = hashEmail(user.email, config.cookieSecret)
    const rows = await pool.query('select success from public.login_attempts where email_hash = $1', [emailHash])
    expect(rows.rows).toHaveLength(5)
    expect(rows.rows.every((r) => r.success === false)).toBe(true)
    const profile = await pool.query('select failed_login_count, locked_until from public.profiles where id = $1', [user.id])
    expect(profile.rows[0].failed_login_count).toBe(5)
    expect(profile.rows[0].locked_until).toBeInstanceOf(Date)

    // 15 minutes later the lock is gone and a successful login resets the counter.
    await pool.query(`update public.login_attempts set created_at = created_at - interval '16 minutes' where email_hash = $1`, [emailHash])
    expect((await client().post('/login', { email: user.email, password: user.password })).status).toBe(200)
    const reset = await pool.query('select failed_login_count, locked_until, last_login_at from public.profiles where id = $1', [user.id])
    expect(reset.rows[0]).toMatchObject({ failed_login_count: 0, locked_until: null })
    expect(reset.rows[0].last_login_at).toBeInstanceOf(Date)
  })

  it('locks an IP after 5 failures across different emails', async () => {
    const c = client()
    for (let i = 0; i < 5; i++) {
      expect((await c.post('/login', { email: testEmail('lock'), password: 'Wrong!Pass2026' })).status).toBe(401)
    }
    const res = await c.post('/login', { email: testEmail('lock'), password: 'Wrong!Pass2026' })
    expect(res.status).toBe(429)
    expect(res.body.error.code).toBe('too_many_attempts')
  })

  it('locks unknown emails too (the lock does not reveal account existence)', async () => {
    const email = testEmail('lock')
    for (let i = 0; i < 5; i++) await client().post('/login', { email, password: 'Wrong!Pass2026' })
    expect((await client().post('/login', { email, password: 'Wrong!Pass2026' })).status).toBe(429)
  })
})

describe('password reset', () => {
  it('resets once with the emailed token, ends existing sessions, and rejects reuse and expiry', async () => {
    const user = await createConfirmedUser('candidate')
    const c = client()
    const before = await c.post('/login', { email: user.email, password: user.password })
    const oldAccess = before.body.session.accessToken as string

    expect((await c.post('/forgot-password', { email: user.email })).status).toBe(202)
    const message = await waitForEmail(user.email, { subject: 'Reset your RemoteBPO Hub password' })
    const token = tokenFromEmail(message, '/reset-password')

    // A weak password is refused and does not burn the token.
    const weak = await c.post('/reset-password', { token, password: 'weakpassword' })
    expect(weak.status).toBe(400)

    const newPassword = 'Fresh!Start2026'
    expect((await c.post('/reset-password', { token, password: newPassword })).status).toBe(200)
    // Single use.
    const reused = await c.post('/reset-password', { token, password: 'Another!Pass2026' })
    expect(reused.status).toBe(400)
    expect(reused.body.error.code).toBe('invalid_link')

    expect((await c.post('/login', { email: user.email, password: user.password })).status).toBe(401)
    expect((await c.post('/login', { email: user.email, password: newPassword })).status).toBe(200)
    // The session from before the reset is gone.
    expect((await c.get('/auth/me', oldAccess)).status).toBe(401)
  })

  it('rejects a token older than 60 minutes', async () => {
    const user = await createConfirmedUser('candidate')
    await client().post('/forgot-password', { email: user.email })
    const token = tokenFromEmail(await waitForEmail(user.email), '/reset-password')
    const ttl = await pool.query(
      `select extract(epoch from expires_at - created_at)::int as seconds from public.auth_email_tokens
       where user_id = $1 and purpose = 'reset_password' and used_at is null`,
      [user.id],
    )
    expect(ttl.rows[0].seconds).toBe(3600)
    await pool.query(
      `update public.auth_email_tokens set created_at = created_at - interval '61 minutes',
         expires_at = expires_at - interval '61 minutes' where user_id = $1`,
      [user.id],
    )
    const res = await client().post('/reset-password', { token, password: 'Fresh!Start2026' })
    expect(res.status).toBe(400)
    expect(res.body.error.code).toBe('invalid_link')
  })
})

describe('sessions', () => {
  it('refresh rotates the token; logout ends the session immediately', async () => {
    const user = await createConfirmedUser('candidate')
    const c = client()
    const login = await c.post('/login', { email: user.email, password: user.password })
    const refreshed = await c.post('/refresh', { refreshToken: login.body.session.refreshToken })
    expect(refreshed.status).toBe(200)
    expect(refreshed.body.session.refreshToken).not.toBe(login.body.session.refreshToken)

    const access = refreshed.body.session.accessToken as string
    expect((await c.get('/auth/me', access)).status).toBe(200)
    expect((await c.post('/logout', {}, access)).status).toBe(204)
    expect((await c.get('/auth/me', access)).status).toBe(401)
    expect((await c.post('/refresh', { refreshToken: refreshed.body.session.refreshToken })).status).toBe(401)
  })

  it('logout-all ends every device', async () => {
    const user = await createConfirmedUser('candidate')
    const laptop = await client().post('/login', { email: user.email, password: user.password })
    const phone = await client().post('/login', { email: user.email, password: user.password })
    expect((await client().post('/logout-all', {}, laptop.body.session.accessToken)).status).toBe(204)
    expect((await client().get('/auth/me', phone.body.session.accessToken)).status).toBe(401)
    expect((await client().post('/refresh', { refreshToken: phone.body.session.refreshToken })).status).toBe(401)
  })

  it('blocks a suspended account at login', async () => {
    const user = await createConfirmedUser('candidate')
    await pool.query(`update public.profiles set status = 'suspended' where id = $1`, [user.id])
    const res = await client().post('/login', { email: user.email, password: user.password })
    expect(res.status).toBe(403)
    expect(res.body.error.code).toBe('account_suspended')
  })
})

describe('MFA (TOTP)', () => {
  it('is not offered to candidates', async () => {
    const user = await createConfirmedUser('candidate')
    const login = await client().post('/login', { email: user.email, password: user.password })
    const res = await client().post('/mfa/setup', {}, login.body.session.accessToken)
    expect(res.status).toBe(403)
  })

  it('setup -> verify -> recovery codes -> sign-in step -> recovery code', async () => {
    const user = await createConfirmedUser('employer')
    const c = client()
    const first = await c.post('/login', { email: user.email, password: user.password })
    const token1 = first.body.session.accessToken as string

    const setup = await c.post('/mfa/setup', {}, token1)
    expect(setup.status).toBe(200)
    expect(setup.body.uri).toMatch(/^otpauth:\/\/totp\//)
    expect(setup.body.qrCode).toMatch(/^data:image\/svg\+xml/)

    expect((await c.post('/mfa/verify', { code: '000000' }, token1)).body.error.code).toBe('invalid_mfa_code')
    const enrolled = await c.post('/mfa/verify', { code: totp(setup.body.secret) }, token1)
    expect(enrolled.status).toBe(200)
    expect(enrolled.body.recoveryCodes).toHaveLength(10)
    expect(enrolled.body.user.mfa).toEqual({ enrolled: true, level: 'aal2' })
    expect((await c.post('/mfa/setup', {}, enrolled.body.session.accessToken)).status).toBe(409)

    // Next sign-in: password first, then the code.
    const second = await c.post('/login', { email: user.email, password: user.password })
    expect(second.status).toBe(200)
    expect(second.body.status).toBe('mfa_required')
    const aal1 = second.body.session.accessToken as string
    const blocked = await c.get('/it/employer', aal1)
    expect(blocked.status).toBe(403)
    expect(blocked.body.error.code).toBe('mfa_required')
    expect((await c.get('/auth/me', aal1)).body.mfa).toEqual({ enrolled: true, level: 'aal1' })

    const stepped = await c.post('/mfa/verify', { code: totp(setup.body.secret) }, aal1)
    expect(stepped.status).toBe(200)
    expect(stepped.body.recoveryCodes).toBeUndefined()
    expect((await c.get('/it/employer', stepped.body.session.accessToken)).status).toBe(200)

    // Lost authenticator: a recovery code removes the factor; each code works once.
    const third = await c.post('/login', { email: user.email, password: user.password })
    const aal1b = third.body.session.accessToken as string
    const [code] = enrolled.body.recoveryCodes as string[]
    const recovered = await c.post('/mfa/verify', { recoveryCode: code }, aal1b)
    expect(recovered.status).toBe(200)
    expect(recovered.body.user.mfa.enrolled).toBe(false)
    expect((await c.get('/it/employer', aal1b)).status).toBe(200)
    expect((await c.post('/mfa/verify', { recoveryCode: code }, aal1b)).status).toBe(409)

    const audit = await pool.query(
      `select action from public.audit_log where target_id = $1 order by created_at`,
      [user.id],
    )
    expect(audit.rows.map((r) => r.action)).toEqual(['auth.mfa_enrolled', 'auth.mfa_recovery_used'])
    expect(await countEmails(user.email)).toBe(0)
  })
})
