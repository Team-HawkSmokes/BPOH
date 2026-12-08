import { isIP } from 'node:net'
import request from 'supertest'
import { describe, expect, it } from 'vitest'
import type { Request } from 'express'
import { z } from 'zod'
import { errorResponseSchema, healthResponseSchema, notReadyResponseSchema, readyResponseSchema } from '@remotebpo/shared'
import { loadConfig } from '../config'
import { AppError } from '../errors'
import { buildApp } from './helpers'

describe('health and readiness', () => {
  it('GET /health returns 200 ok', async () => {
    const res = await request(buildApp()).get('/health')
    expect(res.status).toBe(200)
    expect(healthResponseSchema.parse(res.body)).toEqual({ status: 'ok' })
  })

  it('GET /ready returns 200 ready', async () => {
    const res = await request(buildApp()).get('/ready')
    expect(res.status).toBe(200)
    expect(readyResponseSchema.parse(res.body)).toEqual({ status: 'ready' })
  })

  it('GET /ready returns 503 when the database is unreachable', async () => {
    const app = buildApp({
      checkReady: async () => {
        throw new Error('connect ECONNREFUSED 127.0.0.1:54322')
      },
    })
    const res = await request(app).get('/ready')
    expect(res.status).toBe(503)
    expect(notReadyResponseSchema.parse(res.body)).toEqual({ status: 'unavailable' })
  })

  it('sets security headers and a request id', async () => {
    const res = await request(buildApp()).get('/health')
    expect(res.headers['x-content-type-options']).toBe('nosniff')
    expect(res.headers['strict-transport-security']).toBeDefined()
    expect(res.headers['content-security-policy']).toBeDefined()
    expect(res.headers['x-powered-by']).toBeUndefined()
    expect(res.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/)
  })

  it('echoes a well-formed incoming request id', async () => {
    const res = await request(buildApp()).get('/health').set('x-request-id', 'abc12345-trace')
    expect(res.headers['x-request-id']).toBe('abc12345-trace')
  })
})

describe('CORS allow-list', () => {
  it('allows the configured web origin', async () => {
    const res = await request(buildApp()).get('/health').set('Origin', 'http://localhost:3000')
    expect(res.status).toBe(200)
    expect(res.headers['access-control-allow-origin']).toBe('http://localhost:3000')
    expect(res.headers['access-control-allow-credentials']).toBe('true')
  })

  it('rejects other origins with the standard error shape', async () => {
    const res = await request(buildApp()).get('/health').set('Origin', 'https://evil.example')
    expect(res.status).toBe(403)
    expect(res.headers['access-control-allow-origin']).toBeUndefined()
    expect(errorResponseSchema.parse(res.body).error.code).toBe('cors_forbidden')
  })
})

describe('error handling', () => {
  it('returns 404 in the standard error shape', async () => {
    const res = await request(buildApp()).get('/api/v1/does-not-exist')
    expect(res.status).toBe(404)
    expect(errorResponseSchema.parse(res.body).error.code).toBe('not_found')
  })

  it('maps AppError, ZodError, bad JSON and unknown errors', async () => {
    const app = buildApp({
      extend({ app: a }) {
        a.get('/boom/app', () => {
          throw new AppError(409, 'conflict', 'Already exists')
        })
        a.post('/boom/zod', (req: Request) => {
          z.object({ email: z.email() }).parse(req.body)
        })
        a.get('/boom/unknown', () => {
          throw new Error('secret internal detail')
        })
      },
    })

    const conflict = await request(app).get('/boom/app')
    expect(conflict.status).toBe(409)
    expect(conflict.body).toEqual({ error: { code: 'conflict', message: 'Already exists' } })

    const invalid = await request(app).post('/boom/zod').send({ email: 'nope' })
    expect(invalid.status).toBe(400)
    expect(invalid.body.error.code).toBe('validation_error')
    expect(invalid.body.error.fields.email).toHaveLength(1)

    const badJson = await request(app).post('/boom/zod').set('Content-Type', 'application/json').send('{"email":')
    expect(badJson.status).toBe(400)
    expect(badJson.body.error.code).toBe('invalid_json')

    const unknown = await request(app).get('/boom/unknown')
    expect(unknown.status).toBe(500)
    expect(unknown.body.error.code).toBe('internal_error')
    expect(JSON.stringify(unknown.body)).not.toContain('secret internal detail')
  })
})

describe('config', () => {
  const db = {
    DATABASE_URL: 'postgresql://postgres:postgres@127.0.0.1:54322/postgres',
    SUPABASE_URL: 'http://127.0.0.1:54321/',
    SUPABASE_ANON_KEY: 'anon',
    SUPABASE_SERVICE_ROLE_KEY: 'service',
    COOKIE_SECRET: 'x'.repeat(32),
  }

  it('splits the CORS allow-list and rejects invalid values', () => {
    expect(loadConfig({ ...db, CORS_ORIGIN: 'http://a.test, http://b.test' }).corsOrigins).toEqual([
      'http://a.test',
      'http://b.test',
    ])
    expect(() => loadConfig({ ...db, PORT: 'abc' })).toThrow(/Invalid environment configuration/)
  })

  it('requires a postgres DATABASE_URL', () => {
    expect(() => loadConfig({})).toThrow(/DATABASE_URL/)
    expect(() => loadConfig({ ...db, DATABASE_URL: 'mysql://localhost/db' })).toThrow(/DATABASE_URL/)
  })

  it('derives the JWT issuer and JWKS URL from SUPABASE_URL', () => {
    const c = loadConfig(db)
    expect(c.jwtIssuer).toBe('http://127.0.0.1:54321/auth/v1')
    expect(c.jwksUrl).toBe('http://127.0.0.1:54321/auth/v1/.well-known/jwks.json')
    expect(c.cookieSecure).toBe(false)
    expect(loadConfig({ ...db, NODE_ENV: 'production' }).cookieSecure).toBe(true)
    expect(loadConfig({ ...db, SUPABASE_JWT_ISSUER: 'https://auth.example.com/auth/v1' }).jwtIssuer).toBe(
      'https://auth.example.com/auth/v1',
    )
  })

  it('treats empty optional URLs as unset', () => {
    const c = loadConfig({ ...db, SUPABASE_JWT_ISSUER: '', API_URL: '' })
    expect(c.jwtIssuer).toBe('http://127.0.0.1:54321/auth/v1')
    expect(c.apiUrl).toBe('http://localhost:4000')
  })

  it('requires SUPABASE_URL and a COOKIE_SECRET of at least 32 characters', () => {
    expect(() => loadConfig({ ...db, SUPABASE_URL: undefined })).toThrow(/SUPABASE_URL/)
    expect(() => loadConfig({ ...db, COOKIE_SECRET: 'short' })).toThrow(/COOKIE_SECRET/)
  })
})

describe('client IP from X-Forwarded-For', () => {
  function ipApp() {
    return buildApp({
      extend({ app }) {
        app.get('/it/ip', (req, res) => res.json({ ip: req.ip }))
      },
    })
  }

  it('uses a well-formed forwarded address', async () => {
    const res = await request(ipApp()).get('/it/ip').set('X-Forwarded-For', '203.0.113.7')
    expect(res.body.ip).toBe('203.0.113.7')
  })

  it.each(['10.9.1074.1', "1.2.3.4'; drop table x; --", 'unknown', '203.0.113.7, not-an-ip'])(
    'ignores a malformed header (%j) instead of passing it to inet columns',
    async (header) => {
      const res = await request(ipApp()).get('/it/ip').set('X-Forwarded-For', header)
      expect(res.status).toBe(200)
      expect(res.body.ip).not.toContain(header.split(',')[0])
      expect(isIP(res.body.ip.replace(/^::ffff:/, ''))).not.toBe(0)
    },
  )
})
