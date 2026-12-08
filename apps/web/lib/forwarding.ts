/**
 * Headers the web server forwards to the API on the browser's behalf (edge- and Node-safe).
 *
 * Every API call from this server would otherwise come from one address, so the API's per-IP auth
 * rate limit and sign-in lockout would count all users together. The client address can only come
 * from a proxy in front of this server (`x-real-ip`, or the last `x-forwarded-for` hop it appended).
 * Next.js keeps an `x-forwarded-for` header the client sent, so without such a proxy the value is
 * whatever the client chose: forwarding is therefore off unless TRUST_PROXY_HEADERS=true (set it on
 * Vercel or behind a proxy that overwrites these headers). The API trusts one hop (this server) and
 * re-validates the value.
 */
const IP_CHARS = /^[0-9A-Fa-f:.]{2,45}$/

/** Whether the deployment sits behind a proxy that sets the client address headers. */
export function trustProxyHeaders(env: Record<string, string | undefined> = process.env): boolean {
  return env.TRUST_PROXY_HEADERS === 'true'
}

export function clientIp(headers: Headers): string | null {
  const real = headers.get('x-real-ip')?.trim()
  if (real && IP_CHARS.test(real)) return real
  const hops = headers.get('x-forwarded-for')?.split(',').map((h) => h.trim()).filter(Boolean) ?? []
  const last = hops[hops.length - 1]
  return last && IP_CHARS.test(last) ? last : null
}

/**
 * The scheme the browser used: `x-forwarded-proto` from the platform, else the request URL. A client
 * that fakes it only changes the Secure flag on its own cookies.
 */
export function isHttps(headers: Headers, url?: string): boolean {
  const forwarded = headers.get('x-forwarded-proto')?.split(',')[0]?.trim().toLowerCase()
  if (forwarded) return forwarded === 'https'
  return url ? url.startsWith('https:') : false
}

/** Adds `x-forwarded-proto` (and, behind a trusted proxy, `x-forwarded-for`) for the API. */
export function forwardedHeaders(incoming: Headers, url?: string, trusted = trustProxyHeaders()): Record<string, string> {
  const ip = trusted ? clientIp(incoming) : null
  return {
    ...(ip ? { 'x-forwarded-for': ip } : {}),
    'x-forwarded-proto': isHttps(incoming, url) ? 'https' : 'http',
  }
}
