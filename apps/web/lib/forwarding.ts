/**
 * Headers the web server forwards to the API on the browser's behalf (edge- and Node-safe).
 *
 * Every API call from this server would otherwise come from one address, so the API's per-IP auth
 * rate limit and sign-in lockout would count all users together. The client address comes from the
 * platform in front of this server (`x-real-ip`, or the last `x-forwarded-for` hop it appended);
 * the API trusts exactly one proxy hop (this server) and re-validates the value.
 */
const IP_CHARS = /^[0-9A-Fa-f:.]{2,45}$/

export function clientIp(headers: Headers): string | null {
  const real = headers.get('x-real-ip')?.trim()
  if (real && IP_CHARS.test(real)) return real
  const hops = headers.get('x-forwarded-for')?.split(',').map((h) => h.trim()).filter(Boolean) ?? []
  const last = hops[hops.length - 1]
  return last && IP_CHARS.test(last) ? last : null
}

/** The scheme the browser used: `x-forwarded-proto` from the platform, else the request URL. */
export function isHttps(headers: Headers, url?: string): boolean {
  const forwarded = headers.get('x-forwarded-proto')?.split(',')[0]?.trim().toLowerCase()
  if (forwarded) return forwarded === 'https'
  return url ? url.startsWith('https:') : false
}

/** Adds `x-forwarded-for` / `x-forwarded-proto` for the API, describing the browser's request. */
export function forwardedHeaders(incoming: Headers, url?: string): Record<string, string> {
  const ip = clientIp(incoming)
  return {
    ...(ip ? { 'x-forwarded-for': ip } : {}),
    'x-forwarded-proto': isHttps(incoming, url) ? 'https' : 'http',
  }
}
