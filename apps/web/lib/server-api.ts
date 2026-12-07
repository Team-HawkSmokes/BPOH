import { cache } from 'react'
import { cookies, headers } from 'next/headers'
import type { MeResponse } from '@remotebpo/shared'
import { redirect } from 'next/navigation'
import { forwardedHeaders } from './forwarding'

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

/** The signed-in user, or null for guests. Cached per request (header, page and layout share it). */
export const getMe = cache(async (): Promise<MeResponse | null> => {
  const result = await serverApi<MeResponse>('auth/me')
  return result.ok ? result.data : null
})

/** Loads the caller or redirects: unauthenticated to /login, wrong role to their own workspace. */
export async function requireUser(role: 'candidate' | 'employer' | 'admin', next?: string): Promise<MeResponse> {
  const me = await getMe()
  if (!me) redirect(`/login${next ? `?next=${encodeURIComponent(next)}` : ''}`)
  if (me.role !== role) redirect(me.homePath)
  if (me.mfa.enrolled && me.mfa.level !== 'aal2') redirect('/mfa')
  return me
}
