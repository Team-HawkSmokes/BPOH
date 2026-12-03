/**
 * Auth middleware against the real local Supabase stack: real ES256 access tokens from GoTrue,
 * verified through the real JWKS endpoint, with role/status read from `public.profiles`.
 *
 * Needs `pnpm db:start && pnpm db:reset`. Run with `pnpm --filter @remotebpo/api test:integration`.
 * Connection details come from `supabase status` (see ./stack.ts); non-local hosts are refused.
 */
import { randomUUID } from 'node:crypto'
import request from 'supertest'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Express } from 'express'
import { buildIntegrationApp, pool, SEED_PASSWORD, stack } from './stack'

const tempUsers: string[] = []
let app: Express

async function signIn(email: string, password = SEED_PASSWORD) {
  const res = await fetch(`${stack.apiUrl}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: stack.anonKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  })
  if (!res.ok) throw new Error(`sign-in failed with ${res.status}`)
  const body = (await res.json()) as { access_token: string }
  return body.access_token
}

/** Creates a throwaway, email-confirmed auth user via the admin API; removed again in afterAll. */
async function createTempUser(opts: { metadata: Record<string, unknown> }) {
  const email = `it-${randomUUID()}@remotebpo.test`
  const password = `It!${randomUUID()}Aa1`
  const res = await fetch(`${stack.apiUrl}/auth/v1/admin/users`, {
    method: 'POST',
    headers: { apikey: stack.serviceKey, Authorization: `Bearer ${stack.serviceKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, email_confirm: true, user_metadata: opts.metadata }),
  })
  if (!res.ok) throw new Error(`creating a test user failed with ${res.status}`)
  const user = (await res.json()) as { id: string }
  tempUsers.push(user.id)
  return { id: user.id, email, password }
}

beforeAll(() => {
  app = buildIntegrationApp({
    extend({ v1, auth }) {
      const me = (req: import('express').Request, res: import('express').Response) => {
        res.json({ role: req.auth?.role, status: req.auth?.status })
      }
      v1.get('/it/employer', ...auth.protect('employer'), me)
      v1.get('/it/admin', ...auth.protect('admin'), me)
      v1.get('/it/candidate-verified', ...auth.protect('candidate'), auth.requireVerifiedEmail, me)
    },
  }).app
})

afterAll(async () => {
  for (const id of tempUsers) {
    await fetch(`${stack.apiUrl}/auth/v1/admin/users/${id}`, {
      method: 'DELETE',
      headers: { apikey: stack.serviceKey, Authorization: `Bearer ${stack.serviceKey}` },
    })
  }
  await pool.end()
})

describe('auth middleware with real Supabase tokens', () => {
  it('readiness reaches the real database', async () => {
    expect((await request(app).get('/ready')).body).toEqual({ status: 'ready' })
  })

  it('lets a seeded employer through an employer-only route', async () => {
    const token = await signIn('employer.cloudstaff@remotebpo.test')
    const res = await request(app).get('/api/v1/it/employer').set('Authorization', `Bearer ${token}`)
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ role: 'employer', status: 'active' })
  })

  it('rejects a seeded candidate on an employer-only route (403)', async () => {
    const token = await signIn('candidate01@remotebpo.test')
    const res = await request(app).get('/api/v1/it/employer').set('Authorization', `Bearer ${token}`)
    expect(res.status).toBe(403)
    expect(res.body.error.code).toBe('forbidden')
  })

  it('lets the seeded admin through an admin route', async () => {
    const token = await signIn('admin@remotebpo.test')
    expect((await request(app).get('/api/v1/it/admin').set('Authorization', `Bearer ${token}`)).status).toBe(200)
  })

  it('never grants admin from signup metadata: profiles.role decides', async () => {
    const user = await createTempUser({ metadata: { role: 'admin' } })
    const token = await signIn(user.email, user.password)
    const res = await request(app).get('/api/v1/it/admin').set('Authorization', `Bearer ${token}`)
    expect(res.status).toBe(403)
    expect(res.body.error.code).toBe('forbidden')
  })

  it('blocks a suspended account, and the change applies to an already issued token', async () => {
    const user = await createTempUser({ metadata: { role: 'employer' } })
    const token = await signIn(user.email, user.password)
    const before = await request(app).get('/api/v1/it/employer').set('Authorization', `Bearer ${token}`)
    expect(before.status).toBe(200)

    await pool.query(`update public.profiles set status = 'suspended' where id = $1`, [user.id])
    const after = await request(app).get('/api/v1/it/employer').set('Authorization', `Bearer ${token}`)
    expect(after.status).toBe(403)
    expect(after.body.error.code).toBe('account_suspended')
  })

  it('blocks an unverified email on routes that require verification', async () => {
    // GoTrue will not issue a password session to an unconfirmed user, so clear the profile's
    // verification timestamp (the column the middleware reads) after signing in.
    const user = await createTempUser({ metadata: { role: 'candidate' } })
    const token = await signIn(user.email, user.password)
    const verified = await request(app).get('/api/v1/it/candidate-verified').set('Authorization', `Bearer ${token}`)
    expect(verified.status).toBe(200)
    await pool.query('update public.profiles set email_verified_at = null where id = $1', [user.id])
    const res = await request(app).get('/api/v1/it/candidate-verified').set('Authorization', `Bearer ${token}`)
    expect(res.status).toBe(403)
    expect(res.body.error.code).toBe('email_not_verified')
  })

  it('rejects the HS256 anon and service-role keys as user tokens', async () => {
    for (const key of [stack.anonKey, stack.serviceKey]) {
      const res = await request(app).get('/api/v1/it/admin').set('Authorization', `Bearer ${key}`)
      expect(res.status).toBe(401)
      expect(res.body.error.code).toBe('invalid_token')
    }
  })
})
