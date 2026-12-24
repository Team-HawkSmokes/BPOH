import { afterEach, describe, expect, it, vi } from 'vitest'
import { needsRefresh, safeNext } from '../session'
import { refreshSession } from '../session-server'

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
  it('shares concurrent refreshes and sends valid double-submit CSRF to the backend', async () => {
    const session = { accessToken: 'private-access', refreshToken: 'private-refresh', expiresAt: Math.floor(Date.now() / 1000) + 3600 }
    const fetch = vi.fn().mockResolvedValueOnce(json({ csrfToken: 'signed-csrf' })).mockResolvedValueOnce(json({ session }))
    vi.stubGlobal('fetch', fetch)
    const a = refreshSession('rb_refresh=old; rb_csrf=stale')
    const b = refreshSession('rb_refresh=old; rb_csrf=stale')
    expect(a).toBe(b)
    expect(await a).toEqual({ ok: true, session, csrfToken: 'signed-csrf' })
    expect(fetch).toHaveBeenCalledTimes(2)
    expect(fetch.mock.calls[1]?.[1].headers).toMatchObject({ 'x-csrf-token': 'signed-csrf', cookie: 'rb_refresh=old; rb_csrf=signed-csrf' })
  })
  it('preserves a temporary service failure as unavailable, not signed out', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({}, 503)))
    expect(await refreshSession('rb_refresh=temporary')).toEqual({ ok: false, status: 503 })
  })
})
