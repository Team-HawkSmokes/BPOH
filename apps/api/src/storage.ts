import type { Config } from './config'

/**
 * Supabase Storage over its REST API with the service-role key. Files live in private buckets and
 * reach browsers only through short-lived signed URLs (BUILD_SPEC §6, §11).
 */
export type StorageClient = {
  createSignedUploadUrl(bucket: string, path: string): Promise<{ uploadUrl: string; token: string }>
  createSignedUrl(bucket: string, path: string, expiresIn?: number): Promise<string>
  download(bucket: string, path: string): Promise<{ body: Uint8Array; contentType: string }>
  downloadHead(bucket: string, path: string, bytes?: number): Promise<Uint8Array>
  remove(bucket: string, paths: string[]): Promise<void>
  upload(bucket: string, path: string, body: Uint8Array | string, contentType: string): Promise<void>
}

type SupabaseStorageConfig = Pick<Config, 'supabaseUrl' | 'supabaseServiceRoleKey'>

export function createStorage(config: SupabaseStorageConfig): StorageClient {
  const base = `${config.supabaseUrl}/storage/v1`
  const headers = {
    apikey: config.supabaseServiceRoleKey,
    Authorization: `Bearer ${config.supabaseServiceRoleKey}`,
  }
  const encodePath = (path: string) => path.split('/').map(encodeURIComponent).join('/')

  async function fail(res: Response, action: string): Promise<never> {
    const body = await res.text().catch(() => '')
    throw new Error(`Storage ${action} failed (${res.status}): ${body.slice(0, 300)}`)
  }

  return {
    async createSignedUploadUrl(bucket, path) {
      const res = await fetch(`${base}/object/upload/sign/${bucket}/${encodePath(path)}`, {
        method: 'POST',
        headers: { ...headers, 'x-upsert': 'false' },
        signal: AbortSignal.timeout(10_000),
      })
      if (!res.ok) await fail(res, 'signed upload URL')
      const json = (await res.json()) as { url?: string; signedUrl?: string; signedURL?: string; token?: string }
      const relative = json.url ?? json.signedUrl ?? json.signedURL
      if (!relative) throw new Error('Storage did not return an upload URL')
      const absolute = relative.startsWith('http') ? relative : `${base}${relative.startsWith('/') ? '' : '/'}${relative}`
      const token = json.token ?? new URL(absolute).searchParams.get('token') ?? ''
      return { uploadUrl: absolute, token }
    },

    async createSignedUrl(bucket, path, expiresIn = 600) {
      const res = await fetch(`${base}/object/sign/${bucket}/${encodePath(path)}`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ expiresIn }),
        signal: AbortSignal.timeout(10_000),
      })
      if (!res.ok) await fail(res, 'signed download URL')
      const json = (await res.json()) as { signedURL?: string; signedUrl?: string }
      const relative = json.signedURL ?? json.signedUrl
      if (!relative) throw new Error('Storage did not return a signed URL')
      return relative.startsWith('http') ? relative : `${base}${relative.startsWith('/') ? '' : '/'}${relative}`
    },

    async download(bucket, path) {
      const res = await fetch(`${base}/object/${bucket}/${encodePath(path)}`, {
        headers,
        signal: AbortSignal.timeout(10_000),
      })
      if (!res.ok) await fail(res, 'download')
      return {
        body: new Uint8Array(await res.arrayBuffer()),
        contentType: res.headers.get('content-type') ?? 'application/octet-stream',
      }
    },

    async downloadHead(bucket, path, bytes = 32) {
      const res = await fetch(`${base}/object/${bucket}/${encodePath(path)}`, {
        headers,
        signal: AbortSignal.timeout(10_000),
      })
      if (!res.ok) await fail(res, 'download')
      const buffer = new Uint8Array(await res.arrayBuffer())
      return buffer.slice(0, bytes)
    },

    async remove(bucket, paths) {
      const res = await fetch(`${base}/object/${bucket}`, {
        method: 'DELETE',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ prefixes: paths }),
        signal: AbortSignal.timeout(10_000),
      })
      if (!res.ok) await fail(res, 'delete')
    },

    async upload(bucket, path, body, contentType) {
      const res = await fetch(`${base}/object/${bucket}/${encodePath(path)}`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': contentType, 'x-upsert': 'true' },
        body,
        signal: AbortSignal.timeout(15_000),
      })
      if (!res.ok) await fail(res, 'upload')
    },
  }
}

/** Detects file types from their first bytes; used to reject renamed executables. */
export function detectMagicBytes(bytes: Uint8Array): string | null {
  const starts = (...signature: number[]) => signature.every((byte, i) => bytes[i] === byte)
  if (bytes.length >= 5 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) return 'application/pdf'
  if (starts(0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1)) return 'application/msword'
  if (starts(0x50, 0x4b, 0x03, 0x04) || starts(0x50, 0x4b, 0x05, 0x06)) {
    return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  }
  if (starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'image/png'
  if (starts(0xff, 0xd8, 0xff)) return 'image/jpeg'
  if (
    bytes.length >= 12 &&
    starts(0x52, 0x49, 0x46, 0x46) &&
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
  ) {
    return 'image/webp'
  }
  return null
}

export function extensionForMime(mime: string): string {
  switch (mime) {
    case 'application/pdf':
      return 'pdf'
    case 'application/msword':
      return 'doc'
    case 'application/vnd.openxmlformats-officedocument.wordprocessingml.document':
      return 'docx'
    case 'image/png':
      return 'png'
    case 'image/jpeg':
      return 'jpg'
    case 'image/webp':
      return 'webp'
    default:
      return 'bin'
  }
}
