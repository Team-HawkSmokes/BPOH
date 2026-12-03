import type { ErrorRequestHandler, RequestHandler } from 'express'
import { ZodError } from 'zod'
import type { ErrorResponse } from '@remotebpo/shared'

/** An expected, client-facing error. Anything else becomes a generic 500. */
export class AppError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly fields?: Record<string, string[]>,
  ) {
    super(message)
    this.name = 'AppError'
  }
}

export const notFoundHandler: RequestHandler = (req, _res, next) => {
  next(new AppError(404, 'not_found', `Route ${req.method} ${req.path} not found`))
}

function zodFields(error: ZodError): Record<string, string[]> {
  const fields: Record<string, string[]> = {}
  for (const issue of error.issues) {
    const key = issue.path.join('.') || '_root'
    ;(fields[key] ??= []).push(issue.message)
  }
  return fields
}

/** Central error handler: every error leaves the API as `{ error: { code, message, fields? } }`. */
export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  let status = 500
  let body: ErrorResponse = { error: { code: 'internal_error', message: 'Something went wrong. Please try again.' } }

  if (err instanceof AppError) {
    status = err.status
    body = { error: { code: err.code, message: err.message, ...(err.fields ? { fields: err.fields } : {}) } }
  } else if (err instanceof ZodError) {
    status = 400
    body = { error: { code: 'validation_error', message: 'Invalid request', fields: zodFields(err) } }
  } else if (typeof err === 'object' && err !== null && 'type' in err && err.type === 'entity.parse.failed') {
    status = 400
    body = { error: { code: 'invalid_json', message: 'Request body is not valid JSON' } }
  } else if (typeof err === 'object' && err !== null && 'type' in err && err.type === 'entity.too.large') {
    status = 413
    body = { error: { code: 'payload_too_large', message: 'Request body is too large' } }
  }

  if (status >= 500) req.log.error({ err }, 'unhandled error')
  // `errorCode`, not `code`: `code` keys are redacted from logs (MFA and reset codes).
  else req.log.warn({ errorCode: body.error.code, status }, 'request failed')

  res.status(status).json(body)
}
