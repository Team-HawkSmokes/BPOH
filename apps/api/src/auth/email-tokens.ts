import { createHash, randomBytes } from 'node:crypto'
import type pg from 'pg'

/**
 * One-time tokens for emailed links (verify email, reset password). The raw token (32 random
 * bytes, base64url) exists only in the link; the database keeps its SHA-256 hash.
 */

export type EmailTokenPurpose = 'verify_email' | 'reset_password'

/** Reset links live 60 minutes (spec §8); verification links 24 hours. */
export const EMAIL_TOKEN_TTL_MS: Record<EmailTokenPurpose, number> = {
  reset_password: 60 * 60_000,
  verify_email: 24 * 60 * 60_000,
}

/** A new verification email is not sent more than once a minute per account. */
export const RESEND_COOLDOWN_MS = 60_000

export function hashEmailToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

export type EmailTokenStore = ReturnType<typeof createEmailTokenStore>

export function createEmailTokenStore(pool: pg.Pool) {
  return {
    /**
     * Issues a token and invalidates the user's earlier unused tokens for the same purpose, so only
     * the newest link works. Returns null when one was issued within the cooldown.
     */
    async issue(userId: string, purpose: EmailTokenPurpose, opts: { cooldownMs?: number } = {}) {
      const token = randomBytes(32).toString('base64url')
      const client = await pool.connect()
      try {
        await client.query('begin')
        // Serializes issuing per user and purpose so the cooldown cannot be raced.
        await client.query('select pg_advisory_xact_lock(hashtext($1))', [`email-token:${purpose}:${userId}`])
        if (opts.cooldownMs) {
          const { rowCount } = await client.query(
            `select 1 from public.auth_email_tokens
             where user_id = $1 and purpose = $2 and created_at > now() - make_interval(secs => $3)`,
            [userId, purpose, opts.cooldownMs / 1000],
          )
          if (rowCount) {
            await client.query('rollback')
            return null
          }
        }
        await client.query(
          `update public.auth_email_tokens set used_at = now()
           where user_id = $1 and purpose = $2 and used_at is null`,
          [userId, purpose],
        )
        await client.query(
          `insert into public.auth_email_tokens (user_id, purpose, token_hash, expires_at)
           values ($1, $2, $3, now() + make_interval(secs => $4))`,
          [userId, purpose, hashEmailToken(token), EMAIL_TOKEN_TTL_MS[purpose] / 1000],
        )
        await client.query('commit')
        return token
      } catch (err) {
        await client.query('rollback').catch(() => {})
        throw err
      } finally {
        client.release()
      }
    },

    /**
     * Consumes a token exactly once. `apply` runs while the token row is locked; the token is marked
     * used only if `apply` succeeds, so a failed password update does not burn the link, and two
     * concurrent uses cannot both succeed. Returns false for unknown, used or expired tokens.
     */
    async consume(token: string, purpose: EmailTokenPurpose, apply: (userId: string) => Promise<void>) {
      const client = await pool.connect()
      try {
        await client.query('begin')
        const { rows } = await client.query<{ id: string; user_id: string }>(
          `select id, user_id from public.auth_email_tokens
           where token_hash = $1 and purpose = $2 and used_at is null and expires_at > now()
           for update`,
          [hashEmailToken(token), purpose],
        )
        const row = rows[0]
        if (!row) {
          await client.query('rollback')
          return false
        }
        await apply(row.user_id)
        await client.query('update public.auth_email_tokens set used_at = now() where id = $1', [row.id])
        await client.query('commit')
        return true
      } catch (err) {
        await client.query('rollback').catch(() => {})
        throw err
      } finally {
        client.release()
      }
    },
  }
}
