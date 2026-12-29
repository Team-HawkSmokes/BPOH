import express from 'express'
import request from 'supertest'
import { describe, expect, it } from 'vitest'
import { errorResponseSchema } from '@remotebpo/shared'
import { errorHandler } from '../errors'
import { createRateLimiter, rateLimitPresets } from '../middleware/rate-limit'
import { createLogger } from '../logger'
import { buildApp, testConfig } from './helpers'

describe('auth rate limiter (10/min/IP)', () => {
  it('keeps session reads out of the login budget while retaining both limits', async () => {
    const app = buildApp()
    const ip = '203.0.113.90'
    for (let i = 0; i < 15; i++) {
      expect((await request(app).get('/api/v1/auth/me').set('X-Forwarded-For', ip)).status).toBe(401)
    }
    for (let i = 0; i < 10; i++) {
      expect((await request(app).post('/api/v1/auth/login').set('X-Forwarded-For', ip).send({})).status).toBe(400)
    }
    expect((await request(app).post('/api/v1/auth/login').set('X-Forwarded-For', ip).send({})).status).toBe(429)
    expect((await request(app).get('/api/v1/auth/me').set('X-Forwarded-For', ip)).status).toBe(401)
  })
  it('allows 10 requests, then returns 429 in the standard error shape with Retry-After', async () => {
    const app = buildApp()
    const ip = '203.0.113.10'
    // An empty body never reaches Supabase Auth (400), but still counts against the limit.
    for (let i = 1; i <= 10; i++) {
      const res = await request(app).post('/api/v1/auth/login').set('X-Forwarded-For', ip).send({})
      expect(res.status, `request ${i}`).toBe(400)
    }
    const limited = await request(app).post('/api/v1/auth/login').set('X-Forwarded-For', ip).send({})
    expect(limited.status).toBe(429)
    expect(errorResponseSchema.parse(limited.body).error.code).toBe('rate_limited')
    expect(Number(limited.headers['retry-after'])).toBeGreaterThan(0)
    expect(limited.headers['ratelimit-policy']).toBe('10;w=60')

    // Another client IP has its own budget.
    const other = await request(app).post('/api/v1/auth/login').set('X-Forwarded-For', '203.0.113.11').send({})
    expect(other.status).toBe(400)
  })

  it('counts requests to unknown auth paths too (no probing around the limit)', async () => {
    const app = buildApp()
    const ip = '203.0.113.20'
    for (let i = 0; i < 10; i++) {
      expect((await request(app).get('/api/v1/auth/x').set('X-Forwarded-For', ip)).status).toBe(404)
    }
    expect((await request(app).get('/api/v1/auth/x').set('X-Forwarded-For', ip)).status).toBe(429)
  })

  it('does not limit non-auth routes', async () => {
    const app = buildApp()
    for (let i = 0; i < 12; i++) {
      expect((await request(app).get('/api/v1/csrf').set('X-Forwarded-For', '203.0.113.30')).status).toBe(200)
    }
  })
})

describe('session-only auth routes', () => {
  it('does not count GET /auth/me (called on every page render) and still limits credential endpoints', async () => {
    const app = buildApp()
    const ip = '203.0.113.40'
    for (let i = 0; i < 15; i++) {
      expect((await request(app).get('/api/v1/auth/me').set('X-Forwarded-For', ip)).status, `me ${i}`).toBe(401)
    }
    for (let i = 0; i < 10; i++) {
      expect((await request(app).post('/api/v1/auth/login').set('X-Forwarded-For', ip).send({})).status).toBe(400)
    }
    expect((await request(app).post('/api/v1/auth/login').set('X-Forwarded-For', ip).send({})).status).toBe(429)
    // Other methods and paths under /auth/me stay limited.
    expect((await request(app).post('/api/v1/auth/me').set('X-Forwarded-For', ip)).status).toBe(429)
    expect((await request(app).get('/api/v1/auth/me').set('X-Forwarded-For', ip)).status).toBe(401)
  })

  it('lets a signed-in user sign out after the address used up its sign-in budget', async () => {
    const app = buildApp()
    const ip = '203.0.113.41'
    for (let i = 0; i < 10; i++) await request(app).post('/api/v1/auth/login').set('X-Forwarded-For', ip).send({})
    expect((await request(app).post('/api/v1/auth/login').set('X-Forwarded-For', ip).send({})).status).toBe(429)
    // Unauthenticated: rejected by the route itself (401), not by the limiter.
    expect((await request(app).post('/api/v1/auth/logout').set('X-Forwarded-For', ip)).status).toBe(401)
    expect((await request(app).post('/api/v1/auth/logout-all').set('X-Forwarded-For', ip)).status).toBe(401)
  })
})

describe('user-keyed limiters', () => {
  function appWith(limit: number) {
    const app = express()
    const logger = createLogger(testConfig)
    app.use((req, _res, next) => {
      req.log = logger
      const user = req.get('x-test-user')
      if (user) req.auth = {
          userId: user,
          sessionId: 'aaaaaaaa-0000-4000-8000-000000000000',
          aal: 'aal1',
          mfaEnrolled: false,
          accessToken: 'unused',
          role: 'candidate',
          status: 'active',
          emailVerified: true,
          tokenSource: 'bearer',
        }
      next()
    })
    app.post('/apply', createRateLimiter({ ...rateLimitPresets.apply, limit }), (_req, res) => {
      res.json({ ok: true })
    })
    app.use(errorHandler)
    return app
  }

  it('keys by user id, so one user cannot use up another user’s budget', async () => {
    const app = appWith(2)
    for (let i = 0; i < 2; i++) expect((await request(app).post('/apply').set('x-test-user', 'u1')).status).toBe(200)
    const limited = await request(app).post('/apply').set('x-test-user', 'u1')
    expect(limited.status).toBe(429)
    expect(limited.body.error.code).toBe('rate_limited')
    expect((await request(app).post('/apply').set('x-test-user', 'u2')).status).toBe(200)
  })

  it('matches the spec §10 limits', () => {
    expect(rateLimitPresets.auth).toMatchObject({ windowMs: 60_000, limit: 10, key: 'ip' })
    expect(rateLimitPresets.apply).toMatchObject({ windowMs: 3_600_000, limit: 20, key: 'user' })
    expect(rateLimitPresets.messaging).toMatchObject({ windowMs: 60_000, limit: 60, key: 'user' })
    expect(rateLimitPresets.reports).toMatchObject({ windowMs: 3_600_000, limit: 10, key: 'user' })
    expect(rateLimitPresets.uploads).toMatchObject({ windowMs: 3_600_000, limit: 20, key: 'user' })
  })
})
