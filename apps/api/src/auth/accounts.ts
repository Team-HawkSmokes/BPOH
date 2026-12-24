import { createHash, randomInt } from 'node:crypto'
import type pg from 'pg'
import type { AccountStatus, UserRole } from '@remotebpo/shared'

/** Server-side account queries (service connection; auth.* and server-only tables). */

export type Account = {
  id: string
  email: string
  role: UserRole
  status: AccountStatus
  fullName: string
  emailVerified: boolean
  mfaEnrolled: boolean
}

const RECOVERY_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789'
export const RECOVERY_CODE_COUNT = 10

/** A recovery code like `k3t9q-x7mfa` (no 0/o/1/l/i to avoid misreading). */
export function generateRecoveryCode(): string {
  const pick = () => RECOVERY_ALPHABET[randomInt(RECOVERY_ALPHABET.length)]
  const part = () => Array.from({ length: 5 }, pick).join('')
  return `${part()}-${part()}`
}

export function hashRecoveryCode(code: string): string {
  return createHash('sha256').update(`mfa-recovery:${code.trim().toLowerCase()}`).digest('hex')
}

const ACCOUNT_COLUMNS = `
  u.id, u.email, p.role, p.status, p.full_name, p.email_verified_at,
  exists (select 1 from auth.mfa_factors f
          where f.user_id = u.id and f.factor_type = 'totp' and f.status = 'verified') as mfa_enrolled`

type AccountRow = {
  id: string
  email: string
  role: UserRole
  status: AccountStatus
  full_name: string
  email_verified_at: Date | null
  mfa_enrolled: boolean
}

const toAccount = (r: AccountRow): Account => ({
  id: r.id,
  email: r.email,
  role: r.role,
  status: r.status,
  fullName: r.full_name,
  emailVerified: r.email_verified_at !== null,
  mfaEnrolled: r.mfa_enrolled,
})

export type Accounts = ReturnType<typeof createAccounts>

export function createAccounts(pool: pg.Pool) {
  return {
    async findByEmail(email: string): Promise<Account | null> {
      const { rows } = await pool.query<AccountRow>(
        `select ${ACCOUNT_COLUMNS} from auth.users u join public.profiles p on p.id = u.id
         where lower(u.email) = $1`,
        [email.trim().toLowerCase()],
      )
      return rows[0] ? toAccount(rows[0]) : null
    },

    async findById(id: string): Promise<Account | null> {
      const { rows } = await pool.query<AccountRow>(
        `select ${ACCOUNT_COLUMNS} from auth.users u join public.profiles p on p.id = u.id where u.id = $1`,
        [id],
      )
      return rows[0] ? toAccount(rows[0]) : null
    },

    async recordPrivacyConsent(userId: string) {
      await pool.query('update public.profiles set privacy_consented_at = coalesce(privacy_consented_at, now()) where id = $1', [userId])
    },

    /** Ends every session (and with it every refresh token) of the user. */
    async revokeAllSessions(userId: string) {
      await pool.query('delete from auth.sessions where user_id = $1', [userId])
    },

    async totpFactors(userId: string) {
      const { rows } = await pool.query<{ id: string; status: 'verified' | 'unverified' }>(
        `select id, status::text as status from auth.mfa_factors where user_id = $1 and factor_type = 'totp'`,
        [userId],
      )
      return rows
    },

    /** Replaces the user's recovery codes with new ones; returns the plaintext codes (shown once). */
    async replaceRecoveryCodes(userId: string): Promise<string[]> {
      const codes = Array.from({ length: RECOVERY_CODE_COUNT }, generateRecoveryCode)
      const client = await pool.connect()
      try {
        await client.query('begin')
        await client.query('delete from public.mfa_recovery_codes where user_id = $1', [userId])
        await client.query(
          'insert into public.mfa_recovery_codes (user_id, code_hash) select $1, unnest($2::text[])',
          [userId, codes.map(hashRecoveryCode)],
        )
        await client.query('commit')
        return codes
      } catch (err) {
        await client.query('rollback').catch(() => {})
        throw err
      } finally {
        client.release()
      }
    },

    /** Marks an unused recovery code of this user as used; false when there is none. */
    async useRecoveryCode(userId: string, code: string): Promise<boolean> {
      const { rowCount } = await pool.query(
        `update public.mfa_recovery_codes set used_at = now()
         where user_id = $1 and code_hash = $2 and used_at is null`,
        [userId, hashRecoveryCode(code)],
      )
      return rowCount === 1
    },

    async audit(entry: {
      actorId: string
      action: string
      targetType: string
      targetId: string
      metadata?: Record<string, unknown>
      ip: string | null
    }) {
      await pool.query(
        `insert into public.audit_log (actor_id, action, target_type, target_id, metadata, ip)
         values ($1, $2, $3, $4, $5, $6::inet)`,
        [entry.actorId, entry.action, entry.targetType, entry.targetId, entry.metadata ?? {}, entry.ip],
      )
    },
  }
}
