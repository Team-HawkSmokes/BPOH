import request from 'supertest'
import { describe, expect, it, vi } from 'vitest'
import type { Account } from '../auth/accounts'
import { buildApp, unavailableAuthRoutes, users } from './helpers'

const input = { email: 'candidate@remotebpo.test', fullName: 'Submitted Name', password: 'NewPassword!2026', role: 'candidate', privacyConsent: true }
const existing: Account = { id: users.candidate, email: input.email, fullName: 'Original Name', role: 'employer', status: 'active', emailVerified: false, mfaEnrolled: false }

function setup(account: Account, issuedToken: string | null = 'x'.repeat(43)) {
  const base = unavailableAuthRoutes()
  const create = vi.fn(), update = vi.fn(), consent = vi.fn(), issue = vi.fn().mockResolvedValue(issuedToken), send = vi.fn().mockResolvedValue(undefined)
  const app = buildApp({ authRoutes: {
    ...base, sleep: async () => {},
    accounts: { ...base.accounts, findByEmail: async () => account, recordPrivacyConsent: consent },
    gotrue: { ...base.gotrue, adminCreateUser: create, adminUpdateUser: update },
    emailTokens: { ...base.emailTokens, issue }, mailer: { send },
  } })
  return { app, create, update, consent, issue, send }
}

describe('registration after interrupted account creation', () => {
  it('resumes verification for an unconfirmed account without changing its identity or password', async () => {
    const test = setup(existing)
    const response = await request(test.app).post('/api/v1/auth/register').send(input)
    expect(response.status).toBe(202)
    expect(test.consent).toHaveBeenCalledWith(existing.id)
    expect(test.issue).toHaveBeenCalledWith(existing.id, 'verify_email', { cooldownMs: 60_000 })
    expect(test.send).toHaveBeenCalledWith(existing.email, expect.objectContaining({ template: 'verify_email' }))
    expect(test.create).not.toHaveBeenCalled()
    expect(test.update).not.toHaveBeenCalled()
    expect(existing.role).toBe('employer')
  })
  it('honors the verification email cooldown', async () => {
    const test = setup(existing, null)
    expect((await request(test.app).post('/api/v1/auth/register').send(input)).status).toBe(202)
    expect(test.send).not.toHaveBeenCalled()
  })
  it.each([
    { ...existing, emailVerified: true },
    { ...existing, status: 'suspended' as const },
  ])('keeps neutral responses for verified or suspended accounts without issuing verification', async (account) => {
    const test = setup(account)
    const response = await request(test.app).post('/api/v1/auth/register').send(input)
    expect(response.status).toBe(202)
    expect(test.issue).not.toHaveBeenCalled()
    expect(test.consent).not.toHaveBeenCalled()
  })
})
