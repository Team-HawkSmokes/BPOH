import type { RequestHandler, Router } from 'express'
import { z } from 'zod'
import { ACCESS_TOKEN_COOKIE, CSRF_HEADER, errorResponseSchema } from '@remotebpo/shared'
import { validate, type RequestSchemas } from './middleware/validate'

type Method = 'get' | 'post' | 'put' | 'patch' | 'delete'

export type RouteDoc = {
  method: Method
  /** Express path relative to the router's mount point, e.g. `/jobs/:id`. */
  path: string
  summary: string
  description?: string
  tags: string[]
  /** Route sits behind `requireAuth`: documents bearer/cookie auth and the 401/403 responses. */
  auth?: boolean
  /** Route sits behind the auth rate limiter or another limiter: documents 429. */
  rateLimited?: boolean
  request?: RequestSchemas
  responses: Record<number, { description: string; schema?: z.ZodType }>
}

type JsonSchema = Record<string, unknown>

const ERROR_REF = { $ref: '#/components/schemas/ErrorResponse' }
const MUTATING = new Set<Method>(['post', 'put', 'patch', 'delete'])

function toSchema(schema: z.ZodType, io: 'input' | 'output'): JsonSchema {
  const { $schema: _ignored, ...rest } = z.toJSONSchema(schema, { io, unrepresentable: 'any' }) as JsonSchema
  return rest
}

/** Express `:param` segments become OpenAPI `{param}`. */
function openApiPath(path: string) {
  return path.replace(/:([A-Za-z0-9_]+)/g, '{$1}')
}

function parameters(location: 'query' | 'path', schema: z.ZodType | undefined) {
  if (!schema) return []
  const json = toSchema(schema, 'input')
  const props = (json.properties ?? {}) as Record<string, JsonSchema>
  const required = new Set((json.required ?? []) as string[])
  return Object.entries(props).map(([name, s]) => ({
    name,
    in: location,
    required: location === 'path' || required.has(name),
    schema: s,
  }))
}

const errorResponse = (description: string) => ({
  description,
  content: { 'application/json': { schema: ERROR_REF } },
})

/**
 * Collects route documentation as routes are registered, so `/api/v1/openapi.json` always matches
 * what the server actually mounts. Request schemas double as the runtime validators.
 */
export class OpenApiRegistry {
  private readonly operations: Array<RouteDoc & { fullPath: string }> = []

  /**
   * Returns a helper that mounts routes on `router` (mounted at `mountPath`) and documents them.
   * Pass guards first and the route handler last: `route(doc, ...auth.protect('employer'), handler)`.
   */
  for(router: Router, mountPath = '') {
    return (doc: RouteDoc, ...handlers: RequestHandler[]) => {
      this.operations.push({ ...doc, fullPath: `${mountPath}${doc.path}` })
      // Validation runs after the guards (auth, roles) and right before the final handler, so
      // unauthenticated callers get 401/403 and never learn the request schema from a 400.
      const chain = doc.request ? [...handlers.slice(0, -1), validate(doc.request), ...handlers.slice(-1)] : handlers
      router[doc.method](doc.path, ...chain)
    }
  }

  /** Documents a route that is mounted elsewhere (e.g. `/health` on the app itself). */
  document(doc: RouteDoc) {
    this.operations.push({ ...doc, fullPath: doc.path })
  }

  build(info: { title: string; version: string; description: string; serverUrl: string }) {
    const paths: Record<string, Record<string, unknown>> = {}

    for (const op of this.operations) {
      const responses: Record<string, unknown> = {}
      for (const [status, r] of Object.entries(op.responses)) {
        responses[status] = r.schema
          ? { description: r.description, content: { 'application/json': { schema: toSchema(r.schema, 'output') } } }
          : { description: r.description }
      }
      if (op.request) responses['400'] ??= errorResponse('Validation failed (`validation_error`); see `error.fields`')
      if (op.auth) {
        responses['401'] ??= errorResponse('Missing or invalid access token (`unauthenticated`, `invalid_token`)')
        responses['403'] ??= errorResponse(
          'Not allowed (`forbidden`, `account_suspended`, `account_inactive`, `email_not_verified`, `csrf_invalid`)',
        )
      }
      if (op.rateLimited) responses['429'] ??= errorResponse('Rate limit exceeded (`rate_limited`)')
      responses['500'] ??= errorResponse('Unexpected error (`internal_error`)')

      const operation: Record<string, unknown> = {
        summary: op.summary,
        ...(op.description ? { description: op.description } : {}),
        tags: op.tags,
        parameters: [...parameters('path', op.request?.params), ...parameters('query', op.request?.query)],
        responses,
        security: op.auth ? [{ bearerAuth: [] }, { cookieAuth: [], csrfHeader: [] }] : [],
      }
      if (op.request?.body) {
        operation.requestBody = {
          required: true,
          content: { 'application/json': { schema: toSchema(op.request.body, 'input') } },
        }
      }
      if (op.auth && MUTATING.has(op.method)) {
        operation.description = [
          op.description,
          `Cookie-authenticated calls must send the \`${CSRF_HEADER}\` header (see \`GET /api/v1/csrf\`).`,
        ]
          .filter(Boolean)
          .join('\n\n')
      }
      ;(paths[openApiPath(op.fullPath)] ??= {})[op.method] = operation
    }

    return {
      openapi: '3.1.0',
      info: { title: info.title, version: info.version, description: info.description },
      servers: [{ url: info.serverUrl }],
      paths,
      components: {
        schemas: { ErrorResponse: toSchema(errorResponseSchema, 'output') },
        securitySchemes: {
          bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT', description: 'Supabase access token' },
          cookieAuth: { type: 'apiKey', in: 'cookie', name: ACCESS_TOKEN_COOKIE },
          csrfHeader: { type: 'apiKey', in: 'header', name: CSRF_HEADER },
        },
      },
    }
  }
}
