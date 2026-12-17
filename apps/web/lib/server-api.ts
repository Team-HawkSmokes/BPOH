import { cookies, headers } from 'next/headers'
import { cache } from 'react'
import { safeNext } from './session'
import type { MeResponse } from '@remotebpo/shared'
import { redirect } from 'next/navigation'

const API_URL = (process.env.API_URL ?? 'http://localhost:4000').replace(/\/+$/, '')

export type ServerResult<T> = { ok: true; data: T; status: number } | { ok: false; status: number; error: unknown }

/** Server-side API call that forwards the browser's session cookies. Never used in client components. */
export async function serverApi<T>(path: string, options: { method?: string; body?: unknown } = {}): Promise<ServerResult<T>> {
  const store = await cookies()
  const cookieHeader = store
    .getAll()
    .map((cookie) => `${cookie.name}=${cookie.value}`)
    .join('; ')
  try {
    const response = await fetch(`${API_URL}/api/v1/${path.replace(/^\/+/, '')}`, {
      method: options.method ?? 'GET',
      headers: {
        accept: 'application/json',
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

export const getMe = cache(async (): Promise<MeResponse | null> => {
  const store = await cookies()
  if (!store.get('rb_access') && !store.get('rb_refresh')) return null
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
    redirect(`/login?next=${encodeURIComponent(returnTo)}`)
  }
  if (me.role !== role) redirect(me.homePath)
  if (me.mfa.enrolled && me.mfa.level !== 'aal2') redirect('/mfa')
  return me
}
