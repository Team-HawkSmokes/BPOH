/**
 * Input sanitisation shared by the API and the web app.
 *
 * Job descriptions and free-text fields are stored as plain text: every tag, control character and
 * zero-width character is removed before saving, so the web app can render them without
 * dangerouslySetInnerHTML. `sanitizeRichText` is the conservative allow-list used if rich text is
 * ever accepted; it never passes scripts, event handlers or javascript: URLs.
 */

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
}

export function decodeEntities(value: string): string {
  return value.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (match, entity: string) => {
    if (entity.startsWith('#x') || entity.startsWith('#X')) {
      const code = Number.parseInt(entity.slice(2), 16)
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match
    }
    if (entity.startsWith('#')) {
      const code = Number.parseInt(entity.slice(1), 10)
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match
    }
    return ENTITIES[entity.toLowerCase()] ?? match
  })
}

/** Strips every tag, normalises whitespace and caps the length. Safe for plain-text storage. */
export function sanitizePlainText(value: string, maxLength = 10_000): string {
  const withoutBlocks = value
    .replace(/<\s*(script|style|iframe|object|embed)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
  return decodeEntities(withoutBlocks)
    // Control characters are intentionally stripped from stored plain text.
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, ' ')
    .replace(/[\u200b-\u200d\ufeff]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength)
}

const ALLOWED_TAGS = new Set(['p', 'br', 'strong', 'em', 'ul', 'ol', 'li', 'a'])

function sanitizeHref(href: string): string | null {
  const trimmed = href.trim()
  if (/^(https?:|mailto:)/i.test(trimmed)) return trimmed
  return null
}

/**
 * Allow-list sanitiser for the small amount of rich text the product accepts. Unknown tags are
 * dropped (their text is kept), attributes are dropped except a safe href on links, and the whole
 * document is length-capped.
 */
export function sanitizeRichText(value: string, maxLength = 20_000): string {
  const stripped = value
    .replace(/<\s*(script|style|iframe|object|embed|svg|math)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, ' ')
    .replace(/<\/?([a-z][a-z0-9-]*)((?:\s+[^>]*)?)\/?>/gi, (match, rawTag: string, rawAttrs: string) => {
      const tag = rawTag.toLowerCase()
      if (!ALLOWED_TAGS.has(tag)) return ' '
      if (tag === 'a') {
        const href = /href\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(rawAttrs)
        const safe = href ? sanitizeHref(href[2] ?? href[3] ?? href[4] ?? '') : null
        return safe ? `<a href="${safe.replace(/"/g, '&quot;')}" rel="nofollow noopener noreferrer">` : '<a>'
      }
      if (tag === 'br') return '<br>'
      return match.startsWith('</') ? `</${tag}>` : `<${tag}>`
    })
    .replace(/&(?!amp;|lt;|gt;|quot;|#\d+;|#x[0-9a-f]+;)/gi, '&amp;')
  return stripped.slice(0, maxLength)
}

/**
 * Trust promise: employers may never ask candidates for application, training or equipment fees.
 * Matches are a moderation signal (the job is flagged for admin review), not an automatic block.
 */
const FEE_PATTERNS: RegExp[] = [
  /\bapplication\s+fee\b/i,
  /\bregistration\s+fee\b/i,
  /\btraining\s+fee\b/i,
  /\bequipment\s+fee\b/i,
  /\bprocessing\s+fee\b/i,
  /\bplacement\s+fee\b/i,
  /\bpay(?:ment)?\s+(?:a\s+)?(?:fee|deposit)\b/i,
  /\bsecurity\s+deposit\b/i,
  /\bupfront\s+(?:payment|fee|cost)\b/i,
  /\bsend\s+(?:money|payment|funds)\b/i,
  /\bwire\s+transfer\b/i,
  /\bgift\s+card\b/i,
  /\b(?:bitcoin|crypto(?:currency)?|usdt)\b/i,
]

export function detectFeeLanguage(...parts: Array<string | null | undefined>): string[] {
  const text = parts.filter(Boolean).join('\n')
  return FEE_PATTERNS.filter((pattern) => pattern.test(text)).map((pattern) => pattern.source)
}

/** Escapes text for interpolation into HTML (used by email templates and JSON-LD). */
export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
}
