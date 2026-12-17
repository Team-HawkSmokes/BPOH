import type { AuthSession } from '@remotebpo/shared'
import { AppError } from '../errors'

/**
 * Minimal client for Supabase Auth (GoTrue). User-level calls carry the anon key (and the user's
 * access token where needed); admin calls carry the server-only service-role key.
 *
 * GoTrue error messages never leave the API: callers get a typed `GoTrueError` with GoTrue's
 * `error_code` and map it to their own generic responses.
 */

export type GoTrueUser = {
  id: string
  email?: string
  email_confirmed_at?: string | null
  factors?: Array<{ id: string; factor_type: string; status: 'verified' | 'unverified' }>
}

export type GoTrueSession = AuthSession & { user: GoTrueUser }

export type TotpEnrollment = { id: string; totp: { qr_code: string; secret: string; uri: string } }

export class GoTrueError extends Error {
  constructor(
    public readonly status: number,
    /** GoTrue's machine-readable `error_code`, e.g. `invalid_credentials`, `email_exists`. */
    public readonly errorCode: string,
  ) {
    super(`GoTrue request failed: ${status} ${errorCode}`)
    this.name = 'GoTrueError'
  }
}

export type GoTrue = ReturnType<typeof createGoTrue>

const TIMEOUT_MS = 5_000

type RawSession = {
  access_token: string
  refresh_token: string
  expires_at?: number
  expires_in: number
  user: GoTrueUser
}

function toSession(raw: RawSession): GoTrueSession {
  return {
    accessToken: raw.access_token,
    refreshToken: raw.refresh_token,
    expiresAt: raw.expires_at ?? Math.floor(Date.now() / 1000) + raw.expires_in,
    user: raw.user,
  }
}

export function createGoTrue(opts: { url: string; anonKey: string; serviceRoleKey: string; timeoutMs?: number }) {
  const base = `${opts.url}/auth/v1`

  async function call<T>(
    method: string,
    path: string,
    init: { body?: unknown; token?: string; admin?: boolean } = {},
  ): Promise<T> {
    const key = init.admin ? opts.serviceRoleKey : opts.anonKey
    const headers: Record<string, string> = { apikey: key, Authorization: `Bearer ${init.token ?? key}` }
    if (init.body !== undefined) headers['Content-Type'] = 'application/json'

    let res: Response
    try {
      res = await fetch(`${base}${path}`, {
        method,
        headers,
        body: init.body === undefined ? undefined : JSON.stringify(init.body),
        signal: AbortSignal.timeout(opts.timeoutMs ?? TIMEOUT_MS),
      })
    } catch {
      throw new AppError(503, 'service_unavailable', 'Sign-in is temporarily unavailable. Please try again.')
    }

    if (res.status >= 500) {
      throw new AppError(503, 'service_unavailable', 'Sign-in is temporarily unavailable. Please try again.')
    }
    const text = await res.text()
    const body = text ? (JSON.parse(text) as Record<string, unknown>) : {}
    if (!res.ok) {
      const code = typeof body.error_code === 'string' ? body.error_code : typeof body.error === 'string' ? body.error : 'unknown'
      throw new GoTrueError(res.status, code)
    }
    return body as T
  }

  return {
    async passwordGrant(email: string, password: string) {
      return toSession(await call<RawSession>('POST', '/token?grant_type=password', { body: { email, password } }))
    },

    async refreshGrant(refreshToken: string) {
      return toSession(
        await call<RawSession>('POST', '/token?grant_type=refresh_token', { body: { refresh_token: refreshToken } }),
      )
    },

    /** `local` ends this session; `global` ends every session of the user. */
    async logout(accessToken: string, scope: 'local' | 'global') {
      await call('POST', `/logout?scope=${scope}`, { token: accessToken })
    },

    async adminCreateUser(input: { email: string; password: string; metadata: Record<string, unknown> }) {
      return call<GoTrueUser>('POST', '/admin/users', {
        admin: true,
        body: { email: input.email, password: input.password, email_confirm: false, user_metadata: input.metadata },
      })
    },

    async adminUpdateUser(userId: string, attrs: { password?: string; email_confirm?: boolean }) {
      return call<GoTrueUser>('PUT', `/admin/users/${userId}`, { admin: true, body: attrs })
    },

    async adminDeleteFactor(userId: string, factorId: string) {
      await call('DELETE', `/admin/users/${userId}/factors/${factorId}`, { admin: true })
    },

    async getUser(accessToken: string) {
      return call<GoTrueUser>('GET', '/user', { token: accessToken })
    },

    async enrollTotp(accessToken: string, friendlyName: string) {
      return call<TotpEnrollment>('POST', '/factors', {
        token: accessToken,
        body: { factor_type: 'totp', friendly_name: friendlyName },
      })
    },

    async unenrollFactor(accessToken: string, factorId: string) {
      await call('DELETE', `/factors/${factorId}`, { token: accessToken })
    },

    /** Challenge + verify in one step; returns the upgraded (aal2) session. */
    async verifyTotp(accessToken: string, factorId: string, code: string) {
      const challenge = await call<{ id: string }>('POST', `/factors/${factorId}/challenge`, { token: accessToken, body: {} })
      return toSession(
        await call<RawSession>('POST', `/factors/${factorId}/verify`, {
          token: accessToken,
          body: { challenge_id: challenge.id, code },
        }),
      )
    },
  }
}
