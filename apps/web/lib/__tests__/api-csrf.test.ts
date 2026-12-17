import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api, ApiError } from '../api'

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
const rejected = () => json({ error: { code: 'csrf_invalid', message: 'Invalid CSRF' } }, 403)

describe('expired CSRF cookie recovery', () => {
  beforeEach(() => { document.cookie = 'rb_csrf=old-cookie; path=/' })
  afterEach(() => { document.cookie = 'rb_csrf=; Max-Age=0; path=/'; vi.unstubAllGlobals() })

  it('refreshes a stale cookie and retries the original mutation once', async () => {
    const fetch = vi.fn().mockResolvedValueOnce(rejected()).mockImplementationOnce(async () => {
      document.cookie = 'rb_csrf=fresh-cookie; path=/'
      return json({ csrfToken: 'fresh-cookie' })
    }).mockResolvedValueOnce(json({ message: 'accepted' }, 202))
    vi.stubGlobal('fetch', fetch)
    const body = { fullName: 'Development Test', privacyConsent: true }
    await expect(api('auth/register', { method: 'POST', body })).resolves.toEqual({ message: 'accepted' })
    expect(fetch.mock.calls.map(([url]) => url)).toEqual(['/api/backend/auth/register', '/api/backend/csrf', '/api/backend/auth/register'])
    expect(fetch.mock.calls[0]?.[1].body).toBe(fetch.mock.calls[2]?.[1].body)
  })

  it('does not loop when the renewed token is also rejected', async () => {
    const fetch = vi.fn().mockResolvedValueOnce(rejected()).mockResolvedValueOnce(json({ csrfToken: 'fresh' })).mockResolvedValueOnce(rejected())
    vi.stubGlobal('fetch', fetch)
    await expect(api('auth/register', { method: 'POST', body: {} })).rejects.toMatchObject({ status: 403, code: 'csrf_invalid' })
    expect(fetch).toHaveBeenCalledTimes(3)
  })

  it.each([[403, 'forbidden'], [401, 'invalid_credentials'], [500, 'internal_error']])('does not replay other failures (%s %s)', async (status, code) => {
    const fetch = vi.fn().mockResolvedValue(json({ error: { code, message: 'Rejected' } }, status))
    vi.stubGlobal('fetch', fetch)
    await expect(api('auth/register', { method: 'POST', body: {} })).rejects.toMatchObject({ status, code })
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('stops when token renewal fails instead of sending another mutation', async () => {
    const fetch = vi.fn().mockResolvedValueOnce(rejected()).mockResolvedValueOnce(json({}, 503))
    vi.stubGlobal('fetch', fetch)
    await expect(api('auth/register', { method: 'POST', body: {} })).rejects.toBeInstanceOf(ApiError)
    expect(fetch).toHaveBeenCalledTimes(2)
  })
})
