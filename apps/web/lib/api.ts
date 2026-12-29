/** Browser API client. All calls go through the same-origin proxy at /api/backend. */

export class ApiError extends Error {
  status: number
  code: string
  fields: Record<string, string | string[]>

  constructor(status: number, code: string, message: string, fields: Record<string, string | string[]> = {}) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.fields = fields
  }
}

let csrfPromise: Promise<void> | null = null

function hasCsrfCookie() {
  return typeof document !== 'undefined' && document.cookie.split('; ').some((entry) => entry.startsWith('rb_csrf='))
}

export async function ensureCsrf(refresh = false): Promise<void> {
  if (!refresh && hasCsrfCookie()) return
  csrfPromise ??= fetch('/api/backend/csrf', { credentials: 'same-origin', cache: 'no-store' })
    .then((response) => {
      if (!response.ok) throw new ApiError(response.status, 'csrf_unavailable', 'Your session could not be refreshed. Please try again.')
    })
    .finally(() => {
      csrfPromise = null
    })
  await csrfPromise
}

type Options = {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  body?: unknown
  signal?: AbortSignal
}

export async function api<T = unknown>(path: string, options: Options = {}): Promise<T> {
  return requestApi<T>(path, options, true)
}

async function requestApi<T>(path: string, options: Options, retryCsrf: boolean): Promise<T> {
  const method = options.method ?? 'GET'
  if (method !== 'GET') await ensureCsrf()
  const response = await fetch(`/api/backend/${path.replace(/^\/+/, '')}`, {
    method,
    credentials: 'same-origin',
    headers: {
      accept: 'application/json',
      ...(options.body === undefined ? {} : { 'content-type': 'application/json' }),
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    signal: options.signal,
    cache: 'no-store',
  })
  if (response.status === 204) return undefined as T
  const data = (await response.json().catch(() => null)) as
    | { error?: { code?: string; message?: string; fields?: Record<string, string | string[]> } }
    | null
  // The API rejects invalid CSRF before executing the handler, so this specific rejection
  // can be retried once after renewing cookies left by an old session or signing secret.
  if (retryCsrf && method !== 'GET' && response.status === 403 && data?.error?.code === 'csrf_invalid') {
    await ensureCsrf(true)
    return requestApi<T>(path, options, false)
  }
  if (!response.ok) {
    const error = data?.error
    throw new ApiError(
      response.status,
      error?.code ?? 'request_failed',
      error?.message ?? 'Something went wrong. Please try again.',
      error?.fields ?? {},
    )
  }
  return data as T
}

export function fieldError(error: unknown, field: string): string | undefined {
  if (!(error instanceof ApiError)) return undefined
  const value = error.fields[field]
  return Array.isArray(value) ? value[0] : value
}

export function messageOf(error: unknown): string {
  if (error instanceof ApiError) return error.message
  if (error instanceof Error) return error.message
  return 'Something went wrong. Please try again.'
}

/** Loads a file from the browser with client-side checks before requesting a signed upload URL. */
export async function uploadFile(
  file: File,
  endpoint: string,
  options: { maxBytes: number; mimeTypes: readonly string[] },
): Promise<unknown> {
  if (file.size > options.maxBytes) {
    throw new ApiError(400, 'file_too_large', `Files must be ${Math.round(options.maxBytes / 1024 / 1024)} MB or smaller.`)
  }
  if (!options.mimeTypes.includes(file.type)) {
    throw new ApiError(400, 'invalid_file', 'That file type is not supported.')
  }
  const signed = await api<{ path: string; uploadUrl: string; token: string }>(endpoint, {
    method: 'POST',
    body: { fileName: file.name, contentType: file.type, size: file.size },
  })
  const upload = await fetch(signed.uploadUrl, {
    method: 'PUT',
    headers: { 'content-type': file.type, 'x-upsert': 'false' },
    body: file,
  })
  if (!upload.ok) throw new ApiError(502, 'upload_failed', 'The upload failed. Please try again.')
  return signed
}
