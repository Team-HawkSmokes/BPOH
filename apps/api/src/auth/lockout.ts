import { createHmac } from 'node:crypto'
import type pg from 'pg'

/**
 * Login lockout (BUILD_SPEC §8, FR-006): after 5 failed attempts for an email address or from an
 * IP within 15 minutes, further attempts are refused for 15 minutes, with a progressively longer
 * delay on each failure. State lives in `public.login_attempts`, so every API replica shares it.
 *
 * The email is stored only as an HMAC, and unknown addresses are counted exactly like known ones,
 * so neither the responses nor the table reveal which accounts exist.
 */

export const LOCKOUT_THRESHOLD = 5
export const LOCKOUT_WINDOW_MS = 15 * 60_000
const DELAY_BASE_MS = 250
const DELAY_MAX_MS = 4_000

export type LockoutState = {
  locked: boolean
  /** When the lock ends (only when locked). */
  until: Date | null
  /** Failures inside the window for the worse of the two keys (email, IP). */
  failures: number
}

/** HMAC of the normalized email, so the table never holds addresses. */
export function hashEmail(email: string, secret: string): string {
  return createHmac('sha256', secret).update(`login-email:${email.trim().toLowerCase()}`).digest('hex')
}

/**
 * Decides the lock for one key from its recent failure times (newest first, already limited to the
 * window). Locked while the 5th most recent failure is less than 15 minutes old.
 */
export function evaluateLockout(failuresNewestFirst: Date[], now: Date): LockoutState {
  const recent = failuresNewestFirst.filter((t) => now.getTime() - t.getTime() < LOCKOUT_WINDOW_MS)
  const fifth = recent[LOCKOUT_THRESHOLD - 1]
  if (!fifth) return { locked: false, until: null, failures: recent.length }
  return { locked: true, until: new Date(fifth.getTime() + LOCKOUT_WINDOW_MS), failures: recent.length }
}

/** Combines the email and IP states: locked if either is, until the later of the two. */
export function combineLockout(a: LockoutState, b: LockoutState): LockoutState {
  const locked = a.locked || b.locked
  const untils = [a.until, b.until].filter((d): d is Date => d !== null)
  const until = locked ? new Date(Math.max(...untils.map((d) => d.getTime()))) : null
  return { locked, until, failures: Math.max(a.failures, b.failures) }
}

/** Delay before answering the n-th failed attempt in the window: 250 ms, 500 ms, 1 s, 2 s, 4 s. */
export function progressiveDelayMs(failures: number): number {
  if (failures <= 0) return 0
  return Math.min(DELAY_BASE_MS * 2 ** (failures - 1), DELAY_MAX_MS)
}

export type LoginAttemptStore = {
  /** Current lock state for this email hash and IP (database clock). */
  check(emailHash: string, ip: string | null): Promise<LockoutState & { now: Date }>
  /**
   * Records an attempt. For an existing account the profile mirror (`failed_login_count`,
   * `locked_until`, `last_login_at`) is updated in the same statement batch; for an unknown email
   * the update simply matches no row.
   */
  record(input: { email: string; emailHash: string; ip: string | null; success: boolean }): Promise<LockoutState>
}

export function createLoginAttemptStore(pool: pg.Pool): LoginAttemptStore {
  async function check(emailHash: string, ip: string | null) {
    const { rows } = await pool.query<{ now: Date; email_failures: Date[] | null; ip_failures: Date[] | null }>(
      `select now() as now,
         (select array_agg(created_at order by created_at desc) from (
            select created_at from public.login_attempts
            where email_hash = $1 and not success
              and created_at > now() - make_interval(secs => $3)
              and created_at > coalesce(
                (select max(created_at) from public.login_attempts where email_hash = $1 and success), '-infinity')
            order by created_at desc limit $4) e) as email_failures,
         (select array_agg(created_at order by created_at desc) from (
            select created_at from public.login_attempts
            where $2::inet is not null and ip = $2::inet and not success
              and created_at > now() - make_interval(secs => $3)
            order by created_at desc limit $4) i) as ip_failures`,
      [emailHash, ip, LOCKOUT_WINDOW_MS / 1000, LOCKOUT_THRESHOLD],
    )
    const row = rows[0]!
    const state = combineLockout(
      evaluateLockout(row.email_failures ?? [], row.now),
      evaluateLockout(row.ip_failures ?? [], row.now),
    )
    return { ...state, now: row.now }
  }

  return {
    check,
    async record({ email, emailHash, ip, success }) {
      await pool.query('insert into public.login_attempts (email_hash, ip, success) values ($1, $2::inet, $3)', [
        emailHash,
        ip,
        success,
      ])
      const state = success ? { locked: false, until: null, failures: 0 } : await check(emailHash, ip)
      // Mirror for admins (spec §6 profiles columns). Matches no row for unknown emails.
      await pool.query(
        `update public.profiles p set
           failed_login_count = case when $2 then 0 else p.failed_login_count + 1 end,
           locked_until = $3,
           last_login_at = case when $2 then now() else p.last_login_at end
         from auth.users u
         where u.id = p.id and lower(u.email) = $1`,
        [email.trim().toLowerCase(), success, state.until],
      )
      return state
    },
  }
}
