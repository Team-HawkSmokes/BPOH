import { Router } from 'express'
import helmet from 'helmet'
import swaggerUi from 'swagger-ui-express'
import type { OpenApiRegistry } from '../openapi'

/**
 * `GET /openapi.json` (OpenAPI 3.1, built from the registry at request time so every mounted route
 * is included) and `GET /docs` (Swagger UI, assets served locally; no CDN).
 */
export function docsRouter(registry: OpenApiRegistry, opts: { apiUrl: string; secure: boolean }) {
  const router = Router()

  router.get('/openapi.json', (_req, res) => {
    res.json(
      registry.build({
        title: 'RemoteBPO Hub API',
        version: '1.0.0',
        description:
          'REST API for RemoteBPO Hub. Every error is returned as `{ "error": { "code", "message", "fields?" } }`.',
        serverUrl: opts.apiUrl,
      }),
    )
  })

  router.use(
    '/docs',
    // Swagger UI assets are same-origin; outside production the API runs on plain http, where
    // upgrade-insecure-requests would rewrite those asset URLs to https and break the page.
    helmet.contentSecurityPolicy({ directives: { upgradeInsecureRequests: opts.secure ? [] : null } }),
    swaggerUi.serve,
    swaggerUi.setup(undefined, {
      customSiteTitle: 'RemoteBPO Hub API docs',
      swaggerOptions: { url: '/api/v1/openapi.json' },
    }),
  )

  return router
}
