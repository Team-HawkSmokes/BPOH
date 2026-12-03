import type pg from 'pg'
import type { AccountStatus, UserRole } from '@remotebpo/shared'

/** The authorization-relevant state of the caller, loaded on every authenticated request. */
export type AuthProfile = {
  id: string
  role: UserRole
  status: AccountStatus
  emailVerifiedAt: Date | null
  /** The token's session still exists (not logged out, not revoked by logout-all or a reset). */
  sessionActive: boolean
  /** The user has a verified TOTP factor, so protected routes need an aal2 session. */
  mfaEnrolled: boolean
}

export type FindProfile = (userId: string, sessionId: string) => Promise<AuthProfile | null>

/** Loads the caller's profile, session and MFA state from Postgres in one query (server connection). */
export function createProfileLookup(pool: pg.Pool): FindProfile {
  return async (userId, sessionId) => {
    const { rows } = await pool.query<{
      id: string
      role: UserRole
      status: AccountStatus
      email_verified_at: Date | null
      session_active: boolean
      mfa_enrolled: boolean
    }>(
      `select p.id, p.role, p.status, p.email_verified_at,
         exists (select 1 from auth.sessions s
                 where s.id = $2 and s.user_id = p.id and (s.not_after is null or s.not_after > now())) as session_active,
         exists (select 1 from auth.mfa_factors f
                 where f.user_id = p.id and f.factor_type = 'totp' and f.status = 'verified') as mfa_enrolled
       from public.profiles p where p.id = $1`,
      [userId, sessionId],
    )
    const row = rows[0]
    if (!row) return null
    return {
      id: row.id,
      role: row.role,
      status: row.status,
      emailVerifiedAt: row.email_verified_at,
      sessionActive: row.session_active,
      mfaEnrolled: row.mfa_enrolled,
    }
  }
}
