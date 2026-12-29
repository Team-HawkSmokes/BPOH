/** Two-letter initials from a person or company name ("Cloudstaff Pro" -> "CP"). */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  const first = parts[0]?.[0] ?? ''
  const second = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : (parts[0]?.[1] ?? '')
  return (first + second).toUpperCase()
}

/** The export's three company-logo tints, picked deterministically from the name. */
const LOGO_TINTS = ['#e5efe2', '#edf1df', '#e2eddf'] as const

export function logoTint(name: string): string {
  let hash = 0
  for (const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0
  return LOGO_TINTS[hash % LOGO_TINTS.length] ?? LOGO_TINTS[0]
}

/** Human-readable file size ("1.2 MB"). */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

/**
 * Browser URL for a stored company logo. Logos live in a private bucket, so the bytes are
 * streamed by the API's public logo route through the same-origin backend proxy.
 */
export function logoUrl(path?: string | null): string | null {
  return path ? `/api/backend/public/logo?path=${encodeURIComponent(path)}` : null
}
