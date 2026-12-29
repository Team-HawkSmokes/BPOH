import { NextRequest } from 'next/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { GET, POST } from '../../app/api/backend/[...path]/route'

const session = () => ({ accessToken: 'new-access', refreshToken: 'new-refresh', expiresAt: Math.floor(Date.now() / 1000) + 3600 })
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } })
const context = (path: string) => ({ params: Promise.resolve({ path: path.split('/') }) })
afterEach(() => vi.unstubAllGlobals())

describe('same-origin session proxy', () => {
  it('rejects cross-origin mutations before adding a CSRF header or calling the backend', async () => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    const response = await POST(new NextRequest('http://localhost:3000/api/backend/auth/logout', {
      method: 'POST', headers: { origin: 'https://untrusted.example', cookie: 'rb_access=private; rb_csrf=signed' },
    }), context('auth/logout'))
    expect(response.status).toBe(403)
    expect(fetch).not.toHaveBeenCalled()
    expect(response.cookies.get('rb_access')).toBeUndefined()
  })
  it('clears all session cookies on a successful bodyless logout', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 204 })))
    const response = await POST(new NextRequest('http://localhost:3000/api/backend/auth/logout', { method: 'POST' }), context('auth/logout'))
    expect(response.status).toBe(204)
    expect(await response.text()).toBe('')
    expect(response.cookies.get('rb_access')?.value).toBe('')
    expect(response.cookies.get('rb_refresh')?.value).toBe('')
    expect(response.headers.get('set-cookie')).toContain('Max-Age=0')
  })
  it('stores tokens in HTTP-only cookies and strips them from login JSON', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({ session: session(), user: { role: 'candidate' }, status: 'ok' })))
    const response = await POST(new NextRequest('http://localhost:3000/api/backend/auth/login', { method: 'POST' }), context('auth/login'))
    expect(await response.json()).toEqual({ user: { role: 'candidate' }, status: 'ok' })
    expect(response.cookies.get('rb_access')?.httpOnly).toBe(true)
    expect(response.cookies.get('rb_refresh')?.httpOnly).toBe(true)
  })
  it('restores a session once before replaying a request rejected by authentication', async () => {
    const fetch = vi.fn().mockResolvedValueOnce(json({}, 401)).mockResolvedValueOnce(json({ session: session() })).mockResolvedValueOnce(json({ fullName: 'Candidate' }))
    vi.stubGlobal('fetch', fetch)
    const response = await GET(new NextRequest('http://localhost:3000/api/backend/candidate/profile', { headers: { cookie: 'rb_refresh=old' } }), context('candidate/profile'))
    expect(response.status).toBe(200)
    expect(response.cookies.get('rb_access')?.value).toBe('new-access')
    expect(fetch).toHaveBeenCalledTimes(3)
    expect((fetch.mock.calls[2]?.[1].headers as Headers).get('cookie')).toContain('rb_access=new-access')
  })
  it.each([403, 500])('never replays business or role failures (%s)', async (status) => {
    const fetch = vi.fn().mockResolvedValue(json({}, status))
    vi.stubGlobal('fetch', fetch)
    const response = await GET(new NextRequest('http://localhost:3000/api/backend/candidate/profile', { headers: { cookie: 'rb_refresh=keep' } }), context('candidate/profile'))
    expect(response.status).toBe(status)
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(response.cookies.get('rb_refresh')).toBeUndefined()
  })
  it('does not treat a login password error as an expired session', async () => {
    const fetch = vi.fn().mockResolvedValue(json({ error: { code: 'invalid_credentials' } }, 401))
    vi.stubGlobal('fetch', fetch)
    await POST(new NextRequest('http://localhost:3000/api/backend/auth/login', { method: 'POST', headers: { cookie: 'rb_refresh=keep' } }), context('auth/login'))
    expect(fetch).toHaveBeenCalledTimes(1)
  })
  it('keeps browser credentials when refresh is temporarily unavailable', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(json({}, 401)).mockResolvedValueOnce(json({}, 503)))
    const response = await GET(new NextRequest('http://localhost:3000/api/backend/auth/me', { headers: { cookie: 'rb_refresh=temporary' } }), context('auth/me'))
    expect(response.status).toBe(503)
    expect(response.cookies.get('rb_refresh')).toBeUndefined()
  })
  it('keeps the cookies when signing out fails, because the session still exists', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({}, 503)))
    const response = await POST(new NextRequest('http://localhost:3000/api/backend/auth/logout', { method: 'POST', headers: { cookie: 'rb_access=a; rb_refresh=r' } }), context('auth/logout'))
    expect(response.status).toBe(503)
    expect(response.cookies.get('rb_refresh')).toBeUndefined()
  })
  it('preserves binary downloads', async () => {
    const bytes = new Uint8Array([0, 255, 128, 10])
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(bytes, { headers: { 'content-type': 'application/pdf', 'content-disposition': 'attachment; filename="resume.pdf"' } })))
    const response = await GET(new NextRequest('http://localhost:3000/api/backend/candidate/resume'), context('candidate/resume'))
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(bytes)
    expect(response.headers.get('content-disposition')).toContain('resume.pdf')
  })
})
