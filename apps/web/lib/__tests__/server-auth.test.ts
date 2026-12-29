import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({ cookies: {} as Record<string, string> }))
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: (name: string) => state.cookies[name] ? { value: state.cookies[name] } : undefined, getAll: () => Object.entries(state.cookies).map(([name, value]) => ({ name, value })) }),
  headers: async () => new Headers({ 'x-bpoh-return-to': '/candidate/profile?step=2' }),
}))
vi.mock('next/navigation', () => ({ redirect: (path: string) => { throw new Error(`redirect:${path}`) } }))
import { getMe, requireUser } from '../server-api'

beforeEach(() => { state.cookies = { rb_access: 'opaque-session' } })
afterEach(() => vi.unstubAllGlobals())
describe('server authentication guard', () => {
  it('does not send guest session checks to the backend', async () => {
    state.cookies = {}
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    expect(await getMe()).toBeNull()
    expect(fetch).not.toHaveBeenCalled()
  })
  it.each([429, 503, 403])('does not misrepresent a %s as a logged-out user', async (status) => {
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async () => new Response('{}', { status })))
    await expect(requireUser('candidate')).rejects.toThrow('Your account could not be checked')
  })
  it('preserves the original local destination for an invalid session', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { status: 401 })))
    await expect(requireUser('candidate')).rejects.toThrow('redirect:/login?next=%2Fcandidate%2Fprofile%3Fstep%3D2')
  })
  it('offers a retry, not a sign-in form, when middleware could not refresh the session', async () => {
    state.cookies = { rb_refresh: 'still-valid' }
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { status: 401 })))
    await expect(requireUser('candidate')).rejects.toThrow('redirect:/session-unavailable?next=%2Fcandidate%2Fprofile%3Fstep%3D2')
  })
  it('keeps cross-role guards in place', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ role: 'employer', homePath: '/employer/dashboard', mfa: { enrolled: false, level: 'aal1' } }))))
    await expect(requireUser('candidate')).rejects.toThrow('redirect:/employer/dashboard')
  })
  it('still requires MFA for an enrolled account with an aal1 session', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ role: 'employer', homePath: '/employer/dashboard', mfa: { enrolled: true, level: 'aal1' } }))))
    await expect(requireUser('employer')).rejects.toThrow('redirect:/mfa')
  })
})
