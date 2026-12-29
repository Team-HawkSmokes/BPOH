import { afterEach, describe, expect, it, vi } from 'vitest'
import { needsRefresh, safeNext } from '../session'
import { refreshSessionShared } from '../session-cookies'

afterEach(() => vi.unstubAllGlobals())
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } })
describe('session restoration', () => {
  it.each(['//example.com', '/\\example.com', '/\n/example.com', 'https://example.com'])('rejects external return path %s', (path) => {
    expect(safeNext(path, '/candidate/dashboard')).toBe('/candidate/dashboard')
  })
  it('detects missing and expired access cookies without trusting their identity', () => {
    expect(needsRefresh(undefined)).toBe(true)
    expect(needsRefresh('malformed')).toBe(true)
    const token = `header.${btoa(JSON.stringify({ exp: Date.now() / 1000 + 1000 }))}.signature`
    expect(needsRefresh(token)).toBe(false)
    expect(safeNext('/candidate/profile?step=2')).toBe('/candidate/profile?step=2')
  })
  it('shares concurrent refreshes and sends the token in the body, without cookies that would need CSRF', async () => {
    const session = { accessToken: 'private-access', refreshToken: 'private-refresh', expiresAt: Math.floor(Date.now() / 1000) + 3600 }
    const fetch = vi.fn().mockResolvedValueOnce(json({ session }))
    vi.stubGlobal('fetch', fetch)
    const a = refreshSessionShared('http://api', 'old', {})
    const b = refreshSessionShared('http://api', 'old', {})
    expect(a).toBe(b)
    expect(await a).toEqual(session)
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(JSON.parse(fetch.mock.calls[0]?.[1].body)).toEqual({ refreshToken: 'old' })
    expect(fetch.mock.calls[0]?.[1].headers).not.toHaveProperty('cookie')
  })
  it.each([429, 503])('preserves a temporary %s as unavailable, not signed out', async (status) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({}, status)))
    await expect(refreshSessionShared('http://api', `temporary-${status}`, {})).rejects.toMatchObject({ name: 'RefreshUnavailableError', status })
  })
})
