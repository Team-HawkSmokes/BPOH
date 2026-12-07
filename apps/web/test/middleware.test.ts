// @vitest-environment node
import { NextRequest } from 'next/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { middleware } from '../middleware'
import { clientIp, forwardedHeaders, isHttps, trustProxyHeaders } from '../lib/forwarding'

const session = { accessToken: 'new-access', refreshToken: 'new-refresh', expiresAt: Math.floor(Date.now() / 1000) + 3600 }

function requestTo(path: string, cookies: Record<string, string>, headers: Record<string, string> = {}) {
  const cookie = Object.entries(cookies)
    .map(([k, v]) => `${k}=${v}`)
    .join('; ')
  return new NextRequest(`http://localhost:3000${path}`, { headers: { ...headers, ...(cookie ? { cookie } : {}) } })
}

function stubApi(status: number, body: unknown = null) {
  const fetchMock = vi.fn().mockResolvedValue(new Response(body === null ? null : JSON.stringify(body), { status }))
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

/** The Cookie header middleware forwards to the page (Next passes overridden request headers this way). */
function forwardedCookie(res: Response) {
  return res.headers.get('x-middleware-request-cookie') ?? ''
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('middleware session refresh', () => {
  it('exchanges the refresh cookie when the access cookie has expired and passes the new token on', async () => {
    vi.stubEnv('TRUST_PROXY_HEADERS', 'true')
    const fetchMock = stubApi(200, { session })
    const res = await middleware(requestTo('/jobs', { rb_refresh: 'old-refresh', rb_csrf: 'c' }, { 'x-forwarded-for': '198.51.100.7' }))

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0]!
    expect(url).toBe('http://localhost:4000/api/v1/auth/refresh')
    expect(JSON.parse(init.body)).toEqual({ refreshToken: 'old-refresh' })
    expect(init.headers['x-forwarded-for']).toBe('198.51.100.7')

    expect(forwardedCookie(res)).toContain('rb_access=new-access')
    expect(res.cookies.get('rb_access')?.value).toBe('new-access')
    expect(res.cookies.get('rb_refresh')?.value).toBe('new-refresh')
    // Plain http: the browser would drop Secure cookies.
    expect(res.cookies.get('rb_access')?.secure).toBe(false)
    expect(res.cookies.get('rb_access')?.httpOnly).toBe(true)
  })

  it('refreshes once for the parallel requests of one page load and gives them all the new session', async () => {
    const fetchMock = stubApi(200, { session })
    const paths = ['/jobs', '/jobs?_rsc=1', '/companies?_rsc=2', '/api/backend/notifications']
    const responses = await Promise.all(paths.map((p) => middleware(requestTo(p, { rb_refresh: 'shared-refresh' }))))
    expect(fetchMock).toHaveBeenCalledTimes(1)
    for (const res of responses) {
      expect(res.cookies.get('rb_access')?.value).toBe('new-access')
      expect(forwardedCookie(res)).toContain('rb_access=new-access')
    }
    // A request that arrives a moment later with the old cookie reuses the result too.
    await middleware(requestTo('/about', { rb_refresh: 'shared-refresh' }))
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('marks refreshed cookies Secure behind https', async () => {
    stubApi(200, { session })
    const res = await middleware(requestTo('/jobs', { rb_refresh: 'old' }, { 'x-forwarded-proto': 'https' }))
    expect(res.cookies.get('rb_access')?.secure).toBe(true)
    expect(res.cookies.get('rb_refresh')?.secure).toBe(true)
  })

  it('does not call the API while the access cookie is present', async () => {
    const fetchMock = stubApi(200, { session })
    const res = await middleware(requestTo('/jobs', { rb_access: 'a', rb_refresh: 'r' }))
    expect(fetchMock).not.toHaveBeenCalled()
    expect(res.cookies.get('rb_access')).toBeUndefined()
  })

  it('clears the cookies and redirects protected pages to sign-in when the refresh token is rejected', async () => {
    stubApi(401, { error: { code: 'unauthenticated' } })
    const res = await middleware(requestTo('/candidate/applications', { rb_refresh: 'revoked' }))
    expect(res.status).toBe(307)
    expect(new URL(res.headers.get('location')!).pathname).toBe('/login')
    expect(new URL(res.headers.get('location')!).searchParams.get('next')).toBe('/candidate/applications')
    expect(res.cookies.get('rb_refresh')?.value).toBe('')
  })

  it('keeps the cookies and lets the page render when the API is unreachable', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fetch failed')))
    const res = await middleware(requestTo('/candidate', { rb_refresh: 'r' }))
    expect(res.headers.get('location')).toBeNull()
    expect(res.cookies.get('rb_refresh')).toBeUndefined()
  })

  it('redirects guests away from workspaces without calling the API', async () => {
    const fetchMock = stubApi(200, { session })
    const res = await middleware(requestTo('/employer/jobs?x=1', {}))
    expect(fetchMock).not.toHaveBeenCalled()
    expect(new URL(res.headers.get('location')!).searchParams.get('next')).toBe('/employer/jobs?x=1')
  })
})

describe('forwarding helpers', () => {
  it('takes the client address from x-real-ip, else the last x-forwarded-for hop', () => {
    expect(clientIp(new Headers({ 'x-real-ip': '203.0.113.5', 'x-forwarded-for': '10.0.0.1' }))).toBe('203.0.113.5')
    expect(clientIp(new Headers({ 'x-forwarded-for': 'spoofed, 203.0.113.9' }))).toBe('203.0.113.9')
    expect(clientIp(new Headers({ 'x-forwarded-for': '::1' }))).toBe('::1')
    expect(clientIp(new Headers({ 'x-forwarded-for': 'not an ip' }))).toBeNull()
    expect(clientIp(new Headers())).toBeNull()
  })

  it('reports the browser scheme from x-forwarded-proto, else the URL', () => {
    expect(isHttps(new Headers({ 'x-forwarded-proto': 'https' }))).toBe(true)
    expect(isHttps(new Headers({ 'x-forwarded-proto': 'http' }), 'https://x')).toBe(false)
    expect(isHttps(new Headers(), 'https://example.com/')).toBe(true)
    expect(isHttps(new Headers(), 'http://localhost:3000/')).toBe(false)
  })

  it('forwards the client address only behind a trusted proxy', () => {
    expect(trustProxyHeaders({})).toBe(false)
    expect(trustProxyHeaders({ TRUST_PROXY_HEADERS: 'true' })).toBe(true)
    // Without a proxy the header is whatever the client sent, so it is not passed on.
    expect(forwardedHeaders(new Headers({ 'x-forwarded-for': '203.0.113.1' }), 'http://localhost/', false)).toEqual({
      'x-forwarded-proto': 'http',
    })
  })

  it('builds the headers sent to the API', () => {
    expect(forwardedHeaders(new Headers({ 'x-forwarded-for': '203.0.113.1' }), 'http://localhost/', true)).toEqual({
      'x-forwarded-for': '203.0.113.1',
      'x-forwarded-proto': 'http',
    })
    expect(forwardedHeaders(new Headers(), 'https://site/', true)).toEqual({ 'x-forwarded-proto': 'https' })
  })
})
