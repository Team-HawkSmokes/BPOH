/**
 * PII and secret scrubbing for log output (spec §11: no secrets in logs, PII redaction).
 * Passwords, tokens, cookies, auth headers and email addresses must never reach a log line.
 */

export const REDACTED = '[redacted]'
export const EMAIL_MASK = '[email]'

/** Object keys whose values are always removed, at any depth. */
const SENSITIVE_KEY =
  /pass(word|wd|phrase)?|secret|token|cookie|authori[sz]ation|csrf|otp|totp|recovery|api[-_]?key|private[-_]?key|email|^code$/i

/** Query-string parameters whose values are removed from logged URLs. */
const SENSITIVE_QUERY_KEY = /pass|secret|token|code|email|key|otp|signature|sig$/i

const EMAIL_PATTERN = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g
/** Bearer tokens and bare JWTs that slip into free text (e.g. error messages). */
const BEARER_PATTERN = /Bearer\s+[A-Za-z0-9._~+/=-]+/gi
const JWT_PATTERN = /eyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]*/g

export function scrubString(value: string): string {
  return value.replace(BEARER_PATTERN, `Bearer ${REDACTED}`).replace(JWT_PATTERN, REDACTED).replace(EMAIL_PATTERN, EMAIL_MASK)
}

/** Strips values of sensitive query parameters from a URL or path, keeping the parameter names. */
export function scrubUrl(url: string): string {
  const q = url.indexOf('?')
  if (q === -1) return scrubString(url)
  const path = url.slice(0, q)
  const params = url
    .slice(q + 1)
    .split('&')
    .map((pair) => {
      const eq = pair.indexOf('=')
      const key = eq === -1 ? pair : pair.slice(0, eq)
      let decoded = key
      try {
        decoded = decodeURIComponent(key)
      } catch {
        // keep the raw key
      }
      return eq !== -1 && SENSITIVE_QUERY_KEY.test(decoded) ? `${key}=${REDACTED}` : pair
    })
  return scrubString(`${path}?${params.join('&')}`)
}

const MAX_DEPTH = 8

/**
 * Returns a copy of `value` with sensitive keys replaced and emails/tokens masked inside strings.
 * Errors are flattened to their enumerable fields plus message/stack so they can be scrubbed too.
 */
export function redactDeep(value: unknown, depth = 0, seen = new WeakSet<object>()): unknown {
  if (typeof value === 'string') return scrubString(value)
  if (value === null || typeof value !== 'object') return value
  if (seen.has(value)) return '[circular]'
  if (depth >= MAX_DEPTH) return '[truncated]'
  seen.add(value)

  if (Array.isArray(value)) return value.map((v) => redactDeep(v, depth + 1, seen))

  const source: Record<string, unknown> =
    value instanceof Error
      ? { ...value, type: value.name, message: value.message, stack: value.stack }
      : (value as Record<string, unknown>)

  const out: Record<string, unknown> = {}
  for (const [key, v] of Object.entries(source)) {
    if (v === undefined) continue
    if (SENSITIVE_KEY.test(key)) out[key] = REDACTED
    else if (key === 'url' && typeof v === 'string') out[key] = scrubUrl(v)
    else out[key] = redactDeep(v, depth + 1, seen)
  }
  return out
}
