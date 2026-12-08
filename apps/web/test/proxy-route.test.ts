// @vitest-environment node
import { NextRequest } from 'next/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { POST } from '../app/api/backend/[...path]/route'

afterEach(() => vi.unstubAllGlobals())

function call(path: string, upstream: Response) {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(upstream))
  const req = new NextRequest(`http://localhost:3000/api/backend/${path}`, {
    method: 'POST',
    headers: { cookie: 'rb_access=a; rb_refresh=r; rb_csrf=c' },
  })
  return POST(req, { params: Promise.resolve({ path: path.split('/') }) })
}

describe('API proxy sign-out', () => {
  for (const path of ['auth/logout', 'auth/logout-all']) {
    it(`clears the session cookies when ${path} succeeds with 204`, async () => {
      const res = await call(path, new Response(null, { status: 204 }))
      expect(res.status).toBe(204)
      expect(res.cookies.get('rb_access')).toMatchObject({ value: '', maxAge: 0 })
      expect(res.cookies.get('rb_refresh')).toMatchObject({ value: '', maxAge: 0 })
    })
  }

  it('clears them too when the API says the session is already gone', async () => {
    const body = JSON.stringify({ error: { code: 'unauthenticated', message: 'Sign in' } })
    const res = await call('auth/logout', new Response(body, { status: 401, headers: { 'content-type': 'application/json' } }))
    expect(res.status).toBe(401)
    expect(res.cookies.get('rb_access')).toMatchObject({ value: '', maxAge: 0 })
  })

  it('leaves the session cookies alone on other empty responses', async () => {
    const res = await call('notifications/read-all', new Response(null, { status: 204 }))
    expect(res.cookies.get('rb_access')).toBeUndefined()
  })
})
