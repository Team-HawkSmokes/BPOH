import type { Request, RequestHandler } from 'express'
import type { z } from 'zod'
import { AppError } from '../errors'

export type RequestSchemas = {
  body?: z.ZodType
  query?: z.ZodType
  params?: z.ZodType
}

type Part = keyof RequestSchemas
const PARTS: Part[] = ['params', 'query', 'body']

/**
 * Validates request parts with Zod. On failure every issue from every part is reported at once as
 * `400 validation_error` with `fields`. Body issues use their plain path (`email`) so forms can map
 * them to inputs; query and params issues are prefixed (`query.page`, `params.id`).
 * Parsed values (with defaults and coercions applied) are available as `req.valid.<part>`.
 */
export function validate(schemas: RequestSchemas): RequestHandler {
  return (req, _res, next) => {
    const fields: Record<string, string[]> = {}
    const valid: NonNullable<Request['valid']> = {}

    for (const part of PARTS) {
      const schema = schemas[part]
      if (!schema) continue
      const input = part === 'body' ? (req.body ?? {}) : req[part]
      const result = schema.safeParse(input)
      if (result.success) {
        valid[part] = result.data
        continue
      }
      for (const issue of result.error.issues) {
        const path = issue.path.map(String).join('.')
        const key = part === 'body' ? path || '_root' : path ? `${part}.${path}` : part
        ;(fields[key] ??= []).push(issue.message)
      }
    }

    if (Object.keys(fields).length > 0) {
      return next(new AppError(400, 'validation_error', 'Invalid request', fields))
    }
    req.valid = { ...req.valid, ...valid }
    next()
  }
}

/** Typed accessor for a validated part, for use inside handlers behind `validate()`. */
export function validated<T extends z.ZodType>(req: Request, part: Part, _schema: T): z.infer<T> {
  const value = req.valid?.[part]
  if (value === undefined) throw new Error(`validate() did not run for req.${part}`)
  return value as z.infer<T>
}
