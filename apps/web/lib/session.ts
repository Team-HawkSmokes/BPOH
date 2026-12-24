export const ACCESS_COOKIE = 'rb_access'
export const REFRESH_COOKIE = 'rb_refresh'
export type Session = { accessToken: string; refreshToken: string; expiresAt: number }

export function safeNext(path: string | null | undefined, fallback = '/') {
  if (!path?.startsWith('/')) return fallback
  try { return new URL(path, 'https://bpoh.invalid').origin === 'https://bpoh.invalid' ? path : fallback } catch { return fallback }
}

/** Only a refresh hint. The API still verifies the signature, session, role and account status. */
export function needsRefresh(token: string | undefined) {
  if (!token) return true
  try {
    const payload = JSON.parse(atob(token.split('.')[1]!.replace(/-/g, '+').replace(/_/g, '/'))) as { exp?: number }
    return typeof payload.exp !== 'number' || payload.exp <= Date.now() / 1000 + 15
  } catch { return true }
}

export function mergeCookies(header: string, values: Record<string, string>) {
  const cookies = new Map(header.split(';').filter(Boolean).map((part) => {
    const index = part.indexOf('=')
    return [part.slice(0, index).trim(), part.slice(index + 1)]
  }))
  for (const [key, value] of Object.entries(values)) cookies.set(key, value)
  return [...cookies].map(([key, value]) => `${key}=${value}`).join('; ')
}

export function cookieOptions() {
  return { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax' as const, path: '/' }
}
