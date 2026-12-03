import { Writable } from 'node:stream'
import request from 'supertest'
import { describe, expect, it } from 'vitest'
import { ACCESS_TOKEN_COOKIE, CSRF_COOKIE, CSRF_HEADER, REFRESH_TOKEN_COOKIE } from '@remotebpo/shared'
import { createLogger } from '../logger'
import { redactDeep, scrubUrl } from '../redact'
import { buildApp, signToken, users } from './helpers'

function captureStream() {
  const lines: string[] = []
  const stream = new Writable({
    write(chunk, _enc, cb) {
      lines.push(String(chunk))
      cb()
    },
  })
  return { stream, text: () => lines.join('') }
}

const EMAIL = 'maria.santos@example.com'
const PASSWORD = 'Sup3r$ecretPassw0rd'
const REFRESH = 'refresh-token-value-9f8e7d6c'
const RESET_TOKEN = 'reset-token-a1b2c3d4e5'

describe('PII and secrets never reach the logs', () => {
  it('scrubs headers, cookies, URLs, bodies, errors and custom log fields', async () => {
    const out = captureStream()
    const accessToken = await signToken(users.candidate)
    const app = buildApp(
      {
        extend({ app: a, v1 }) {
          v1.post('/test/login', (req, res) => {
            // Handlers that carelessly log user input must still not leak it.
            req.log.info({ body: req.body, user: { email: EMAIL, password: PASSWORD } }, `login attempt for ${EMAIL}`)
            res.cookie(ACCESS_TOKEN_COOKIE, accessToken, { httpOnly: true })
            res.cookie(REFRESH_TOKEN_COOKIE, REFRESH, { httpOnly: true })
            res.json({ ok: true })
          })
          a.get('/boom/email', () => {
            throw new Error(`duplicate key: Key (email)=(${EMAIL}) already exists; token=${accessToken}`)
          })
        },
      },
      out.stream,
    )

    await request(app)
      .post(`/api/v1/test/login?email=${encodeURIComponent(EMAIL)}&token=${RESET_TOKEN}&page=2`)
      .set('Authorization', `Bearer ${accessToken}`)
      .set('Cookie', `${ACCESS_TOKEN_COOKIE}=${accessToken}; ${REFRESH_TOKEN_COOKIE}=${REFRESH}; ${CSRF_COOKIE}=csrf-value-1`)
      .set(CSRF_HEADER, 'csrf-value-1')
      .send({ email: EMAIL, password: PASSWORD, refresh_token: REFRESH })
    await request(app).get('/boom/email')
    await request(app).get(`/api/v1/does-not-exist?code=${RESET_TOKEN}`)

    const log = out.text()
    // The logs were actually written (the request/response and the handler's own line).
    expect(log).toContain('request completed')
    expect(log).toContain('login attempt for [email]')
    expect(log).toContain('page=2')
    expect(log).toContain('unhandled error')
    // Useful fields survive the scrubbing.
    expect(log).toContain('"errorCode":"not_found"')
    expect(log).toMatch(/"res":\{"statusCode":200/)
    expect(log).toMatch(/"res":\{"statusCode":404/)

    for (const secret of [EMAIL, PASSWORD, accessToken, REFRESH, RESET_TOKEN, 'csrf-value-1', 'maria.santos']) {
      expect(log, `log must not contain ${secret.slice(0, 12)}…`).not.toContain(secret)
    }
    // No JWT of any kind.
    expect(log).not.toMatch(/eyJ[A-Za-z0-9_-]{5,}\./)
  })

  it('redacts nested sensitive keys at any depth and keeps the rest', () => {
    const scrubbed = redactDeep({
      a: { b: { c: { password: 'x', newPassword: 'y', recovery_codes: ['1'], keep: 'ok' } } },
      headers: { authorization: 'Bearer abc', cookie: 'a=b', 'x-api-key': 'k' },
      list: [{ access_token: 't' }, `mail me at ${EMAIL}`],
    }) as Record<string, unknown>
    expect(scrubbed).toEqual({
      a: { b: { c: { password: '[redacted]', newPassword: '[redacted]', recovery_codes: '[redacted]', keep: 'ok' } } },
      headers: { authorization: '[redacted]', cookie: '[redacted]', 'x-api-key': '[redacted]' },
      list: [{ access_token: '[redacted]' }, 'mail me at [email]'],
    })
  })

  it('strips sensitive query values but keeps the parameter names', () => {
    expect(scrubUrl('/api/v1/auth/reset?token=abc&email=a%40b.co&page=1')).toBe(
      '/api/v1/auth/reset?token=[redacted]&email=[redacted]&page=1',
    )
  })

  it('scrubs logger calls made outside of a request', () => {
    const out = captureStream()
    const logger = createLogger({ logLevel: 'info', nodeEnv: 'test' }, out.stream)
    logger.info({ err: new Error(`could not email ${EMAIL}`), secret: 's3cr3t' }, 'job failed for %s', EMAIL)
    const log = out.text()
    expect(log).toContain('[email]')
    expect(log).not.toContain(EMAIL)
    expect(log).not.toContain('s3cr3t')
  })
})
