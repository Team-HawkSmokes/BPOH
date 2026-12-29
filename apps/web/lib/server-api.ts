import { cache } from 'react'
import { cookies, headers } from 'next/headers'
import type { MeResponse } from '@remotebpo/shared'
import { redirect } from 'next/navigation'
import { forwardedHeaders } from './forwarding'
import { needsRefresh, safeNext } from './session'
import { ACCESS_COOKIE, REFRESH_COOKIE } from './session-cookies'

const API_URL = (process.env.API_URL ?? 'http://localhost:4000').replace(/\/+$/, '')

export type ServerResult<T> = { ok: true; data: T; status: number } | { ok: false; status: number; error: unknown }

/**
 * Server-side API call that forwards the browser's session cookies, address and scheme. Never used
 * in client components. An expired access token has already been refreshed by middleware.ts.
 */
export async function serverApi<T>(path: string, options: { method?: string; body?: unknown } = {}): Promise<ServerResult<T>> {
  const [store, incoming] = await Promise.all([cookies(), headers()])
  const cookieHeader = store
    .getAll()
    .map((cookie) => `${cookie.name}=${cookie.value}`)
    .join('; ')
  try {
    const response = await fetch(`${API_URL}/api/v1/${path.replace(/^\/+/, '')}`, {
      method: options.method ?? 'GET',
      headers: {
        accept: 'application/json',
        ...forwardedHeaders(incoming),
        ...(cookieHeader ? { cookie: cookieHeader } : {}),
        ...(options.body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      cache: 'no-store',
    })
    if (response.status === 204) return { ok: true, data: undefined as T, status: 204 }
    const data = await response.json().catch(() => null)
    if (!response.ok) return { ok: false, status: response.status, error: data }
    return { ok: true, data: data as T, status: response.status }
  } catch {
    return { ok: false, status: 503, error: null }
  }
}

/**
 * The signed-in user, or null for guests (no session cookies, or the API answers 401). Any other
 * failure throws, so a busy or unreachable API is never mistaken for a signed-out user. Cached per
 * request (header, page and layout share it).
 */
export const getMe = cache(async (): Promise<MeResponse | null> => {
  const store = await cookies()
  if (!store.get(ACCESS_COOKIE) && !store.get(REFRESH_COOKIE)) return null
  const result = await serverApi<MeResponse>('auth/me')
  if (result.ok) return result.data
  if (result.status === 401) return null
  throw new Error('Your account could not be checked. Please try again in a moment.')
})

/** Loads the caller or redirects: unauthenticated to /login, wrong role to their own workspace. */
export async function requireUser(role: 'candidate' | 'employer' | 'admin', next?: string): Promise<MeResponse> {
  const me = await getMe()
  if (!me) {
    const returnTo = safeNext(next ?? (await headers()).get('x-bpoh-return-to'))
    // middleware.ts replaces or removes these cookies unless the refresh could not be answered (API
    // busy or down). The session may still be valid then, so offer a retry instead of a sign-in form.
    const store = await cookies()
    if (store.get(REFRESH_COOKIE) && needsRefresh(store.get(ACCESS_COOKIE)?.value)) {
      redirect(`/session-unavailable?next=${encodeURIComponent(returnTo)}`)
    }
    redirect(`/login?next=${encodeURIComponent(returnTo)}`)
  }
  if (me.role !== role) redirect(me.homePath)
  if (me.mfa.enrolled && me.mfa.level !== 'aal2') redirect('/mfa')
  return me
}
