import request from 'supertest'
import { describe, expect, it } from 'vitest'
import { ACCESS_TOKEN_COOKIE, CSRF_COOKIE, CSRF_HEADER, csrfTokenResponseSchema, REFRESH_TOKEN_COOKIE } from '@remotebpo/shared'
import { isValidCsrfToken, issueCsrfToken } from '../middleware/csrf'
import { buildApp, signToken, testConfig, users } from './helpers'

const app = buildApp({
  extend({ v1, auth }) {
    v1.post('/test/mutate', ...auth.protect(), (_req, res) => {
      res.json({ ok: true })
    })
    v1.get('/test/read', ...auth.protect(), (_req, res) => {
      res.json({ ok: true })
    })
    v1.post('/test/public', (_req, res) => {
      res.json({ ok: true })
    })
  },
})

async function getCsrf() {
  const res = await request(app).get('/api/v1/csrf')
  expect(res.status).toBe(200)
  const { csrfToken } = csrfTokenResponseSchema.parse(res.body)
  const setCookie = ([] as string[]).concat(res.headers['set-cookie'] ?? [])
  return { csrfToken, setCookie }
}

const session = async () => `${ACCESS_TOKEN_COOKIE}=${await signToken(users.candidate)}`

describe('GET /api/v1/csrf', () => {
  it('issues a signed token and a readable SameSite=Lax cookie', async () => {
    const { csrfToken, setCookie } = await getCsrf()
    expect(isValidCsrfToken(csrfToken, testConfig.cookieSecret)).toBe(true)
    const cookie = setCookie.find((c) => c.startsWith(`${CSRF_COOKIE}=`))
    expect(cookie).toContain(csrfToken)
    expect(cookie).toMatch(/SameSite=Lax/i)
    expect(cookie).not.toMatch(/HttpOnly/i)
  })

  it('marks the cookie Secure only when the browser used https (proxy-reported scheme)', async () => {
    const plain = await request(app).get('/api/v1/csrf').set('X-Forwarded-Proto', 'http')
    const tls = await request(app).get('/api/v1/csrf').set('X-Forwarded-Proto', 'https')
    const cookieOf = (res: request.Response) =>
      ([] as string[]).concat(res.headers['set-cookie'] ?? []).find((v) => v.startsWith(`${CSRF_COOKIE}=`)) ?? ''
    expect(cookieOf(plain)).not.toMatch(/; ?Secure/i)
    expect(cookieOf(tls)).toMatch(/; ?Secure/i)
  })

  it('returns the existing valid token instead of rotating it', async () => {
    const { csrfToken } = await getCsrf()
    const res = await request(app).get('/api/v1/csrf').set('Cookie', `${CSRF_COOKIE}=${csrfToken}`)
    expect(res.body.csrfToken).toBe(csrfToken)
    expect(res.headers['set-cookie']).toBeUndefined()
  })
})

describe('CSRF protection for cookie-authenticated mutations', () => {
  it('blocks a cookie-authenticated POST without a token (403 csrf_invalid)', async () => {
    const res = await request(app).post('/api/v1/test/mutate').set('Cookie', await session()).send({})
    expect(res.status).toBe(403)
    expect(res.body).toEqual({ error: { code: 'csrf_invalid', message: expect.any(String) } })
  })

  it('blocks when only the refresh cookie is present', async () => {
    const res = await request(app).post('/api/v1/test/public').set('Cookie', `${REFRESH_TOKEN_COOKIE}=r`).send({})
    expect(res.body.error.code).toBe('csrf_invalid')
  })

  it('blocks a header that does not match the cookie', async () => {
    const a = issueCsrfToken(testConfig.cookieSecret)
    const b = issueCsrfToken(testConfig.cookieSecret)
    const res = await request(app)
      .post('/api/v1/test/mutate')
      .set('Cookie', [await session(), `${CSRF_COOKIE}=${a}`])
      .set(CSRF_HEADER, b)
      .send({})
    expect(res.body.error.code).toBe('csrf_invalid')
  })

  it('blocks a matching but unsigned (attacker-planted) token', async () => {
    const forged = issueCsrfToken('attacker-secret-attacker-secret-attacker')
    const res = await request(app)
      .post('/api/v1/test/mutate')
      .set('Cookie', [await session(), `${CSRF_COOKIE}=${forged}`])
      .set(CSRF_HEADER, forged)
      .send({})
    expect(res.status).toBe(403)
    expect(res.body.error.code).toBe('csrf_invalid')
  })

  it('allows the mutation with a valid token in header and cookie', async () => {
    const { csrfToken } = await getCsrf()
    const res = await request(app)
      .post('/api/v1/test/mutate')
      .set('Cookie', [await session(), `${CSRF_COOKIE}=${csrfToken}`])
      .set(CSRF_HEADER, csrfToken)
      .send({})
    expect(res.status).toBe(200)
  })

  it('checks CSRF before authentication, so a missing token never reaches the handler', async () => {
    const res = await request(app).post('/api/v1/test/mutate').set('Cookie', `${ACCESS_TOKEN_COOKIE}=garbage`).send({})
    expect(res.body.error.code).toBe('csrf_invalid')
  })

  it('does not apply to safe methods', async () => {
    const res = await request(app).get('/api/v1/test/read').set('Cookie', await session())
    expect(res.status).toBe(200)
  })

  it('does not apply to Bearer-authenticated requests (not forgeable cross-site)', async () => {
    const res = await request(app)
      .post('/api/v1/test/mutate')
      .set('Authorization', `Bearer ${await signToken(users.candidate)}`)
      .set('Cookie', await session())
      .send({})
    expect(res.status).toBe(200)
  })

  it('does not apply to requests without session cookies', async () => {
    expect((await request(app).post('/api/v1/test/public').send({})).status).toBe(200)
  })
})
