import { createRemoteJWKSet, errors, jwtVerify, type JWTVerifyGetKey } from 'jose'
import { AppError } from '../errors'

export type VerifiedToken = {
  userId: string
  /** Supabase session id (`session_id` claim); revoked sessions are rejected by requireAuth. */
  sessionId: string
  /** Authenticator assurance level: `aal2` after a TOTP challenge in this session. */
  aal: 'aal1' | 'aal2'
}

export type VerifyToken = (token: string) => Promise<VerifiedToken>

/** Supabase Auth issues user access tokens with this audience. */
const AUDIENCE = 'authenticated'
/**
 * Asymmetric algorithms only. Supabase signs user sessions with ES256 (published in its JWKS);
 * the legacy HS256 anon/service-role keys are therefore never accepted as a user identity.
 */
const ALGORITHMS = ['ES256', 'RS256']
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Key resolver for the Supabase JWKS endpoint. Keys are cached and refetched on unknown `kid`. */
export function remoteKeySet(jwksUrl: string): JWTVerifyGetKey {
  return createRemoteJWKSet(new URL(jwksUrl), { timeoutDuration: 3_000, cooldownDuration: 30_000 })
}

/**
 * Verifies a Supabase access token: signature (JWKS), issuer, audience, expiry and a UUID `sub`.
 * Only the identity is taken from the token. Role and status are always read from `profiles`.
 */
export function createTokenVerifier(opts: { keySet: JWTVerifyGetKey; issuer: string }): VerifyToken {
  return async (token) => {
    try {
      const { payload } = await jwtVerify(token, opts.keySet, {
        issuer: opts.issuer,
        audience: AUDIENCE,
        algorithms: ALGORITHMS,
        requiredClaims: ['sub', 'exp', 'session_id'],
        clockTolerance: 30,
      })
      if (typeof payload.sub !== 'string' || !UUID.test(payload.sub)) throw new errors.JWTClaimValidationFailed('invalid sub', payload, 'sub')
      if (typeof payload.session_id !== 'string' || !UUID.test(payload.session_id)) {
        throw new errors.JWTClaimValidationFailed('invalid session_id', payload, 'session_id')
      }
      const aal = payload.aal === 'aal2' ? 'aal2' : 'aal1'
      return { userId: payload.sub, sessionId: payload.session_id, aal }
    } catch (err) {
      if (err instanceof errors.JWKSTimeout) {
        throw new AppError(503, 'service_unavailable', 'Sign-in is temporarily unavailable. Please try again.')
      }
      if (err instanceof errors.JOSEError) {
        throw new AppError(401, 'invalid_token', 'Your session is invalid or has expired. Please sign in again.')
      }
      throw err
    }
  }
}
