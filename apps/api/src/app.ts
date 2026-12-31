import { randomUUID } from 'node:crypto'
import { isIP } from 'node:net'
import cookieParser from 'cookie-parser'
import cors from 'cors'
import express, { Router, type Express, type Request } from 'express'
import helmet from 'helmet'
import { pinoHttp } from 'pino-http'
import { healthResponseSchema, notReadyResponseSchema, readyResponseSchema } from '@remotebpo/shared'
import { createAuthMiddleware, type AuthDeps, type AuthMiddleware } from './auth/middleware'
import type { Config } from './config'
import { AppError, errorHandler, notFoundHandler } from './errors'
import { logSerializers, type Logger } from './logger'
import { csrfProtection } from './middleware/csrf'
import { createRateLimiter, rateLimitPresets } from './middleware/rate-limit'
import { OpenApiRegistry } from './openapi'
import { authRouter, type AuthRouteDeps } from './routes/auth'
import { csrfRouter } from './routes/csrf'
import { docsRouter } from './routes/docs'
import { adminRouter } from './routes/admin'
import { applicationsRouter } from './routes/applications'
import { candidateRouter } from './routes/candidate'
import { employerRouter } from './routes/employer'
import { messagingRouter } from './routes/messaging'
import { privacyRouter } from './routes/privacy'
import { publicRouter } from './routes/public'
import { trustRouter } from './routes/trust'
import { typingRouter } from './routes/typing'
import type { FeatureDeps } from './features/context'

const REQUEST_ID_PATTERN = /^[A-Za-z0-9-]{8,64}$/

export type AppContext = {
  auth: AuthMiddleware
  registry: OpenApiRegistry
  /** The `/api/v1` router; feature routers are mounted on it. */
  v1: Router
}

export type CreateAppOptions = AuthDeps & {
  /** Resolves when dependencies (the database) are reachable; rejects otherwise. */
  checkReady: () => Promise<void>
  /** Supabase Auth client, account/lockout/token stores and the mailer behind `/api/v1/auth`. */
  authRoutes: AuthRouteDeps
  /** Product routes (jobs, applications, messaging, admin, privacy). Omitted in unit tests. */
  features?: FeatureDeps
  /** Overrides the auth rate limit (10/min/IP). Integration tests raise it; production never sets it. */
  authRateLimit?: number
  /** Registers extra routes on `/api/v1` before the 404 and error handlers (used by tests). */
  extend?: (ctx: AppContext & { app: Express }) => void
}

export function createApp(config: Config, logger: Logger, options: CreateAppOptions) {
  const app = express()
  app.disable('x-powered-by')
  // One proxy hop (the platform load balancer) so req.ip, and the per-IP rate limits, see the client.
  app.set('trust proxy', 1)
  // req.ip comes from X-Forwarded-For verbatim, and it is stored in `inet` columns (lockout, audit).
  // A header that is not a list of IP addresses is ignored so req.ip falls back to the socket peer.
  app.use((req, _res, next) => {
    const forwarded = req.headers['x-forwarded-for']
    const hops = (Array.isArray(forwarded) ? forwarded.join(',') : (forwarded ?? '')).split(',').map((h) => h.trim())
    if (forwarded !== undefined && hops.some((hop) => isIP(hop) === 0)) delete req.headers['x-forwarded-for']
    next()
  })

  app.use(helmet())
  // Logger first so every later middleware (including CORS rejections) has req.log and a request id.
  app.use(
    pinoHttp({
      logger,
      serializers: logSerializers,
      genReqId(req, res) {
        const incoming = req.headers['x-request-id']
        const id = typeof incoming === 'string' && REQUEST_ID_PATTERN.test(incoming) ? incoming : randomUUID()
        res.setHeader('x-request-id', id)
        return id
      },
      autoLogging: { ignore: (req) => req.url === '/health' || req.url === '/ready' },
    }),
  )
  app.use(
    cors({
      origin(origin, callback) {
        // Non-browser clients (curl, health probes) send no Origin header.
        if (!origin || config.corsOrigins.includes(origin)) return callback(null, true)
        return callback(new AppError(403, 'cors_forbidden', 'Origin not allowed'))
      },
      credentials: true,
    }),
  )
  app.use(cookieParser())
  app.use(express.json({ limit: '100kb' }))

  const registry = new OpenApiRegistry()

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok' })
  })
  registry.document({
    method: 'get',
    path: '/health',
    summary: 'Liveness probe',
    tags: ['System'],
    responses: { 200: { description: 'The process is up', schema: healthResponseSchema } },
  })

  // Readiness: the database answers. Load balancers stop routing traffic while this returns 503.
  app.get('/ready', async (req, res) => {
    try {
      await options.checkReady()
      res.json({ status: 'ready' })
    } catch (err) {
      req.log.warn({ err }, 'readiness check failed')
      res.status(503).json({ status: 'unavailable' })
    }
  })
  registry.document({
    method: 'get',
    path: '/ready',
    summary: 'Readiness probe (database reachable)',
    tags: ['System'],
    responses: {
      200: { description: 'Ready to serve traffic', schema: readyResponseSchema },
      503: { description: 'The database is unreachable', schema: notReadyResponseSchema },
    },
  })

  const auth = createAuthMiddleware({ verifyToken: options.verifyToken, findProfile: options.findProfile })
  const v1 = Router()
  v1.use(docsRouter(registry, { apiUrl: config.apiUrl, secure: config.cookieSecure }))
  v1.use(csrfRouter(registry, { secret: config.cookieSecret }))
  // Every state-changing request below this line that is authenticated by cookie needs a CSRF token.
  v1.use(csrfProtection(config.cookieSecret))
  // Credential endpoints are limited per client IP (10/min). Routes that only act on the caller's
  // existing session get their own, higher limit: GET /auth/me runs on every page render, and signing
  // out must work even when others behind the same address have used up the sign-in budget.
  const authLimiter = createRateLimiter({ ...rateLimitPresets.auth, limit: options.authRateLimit ?? rateLimitPresets.auth.limit })
  const sessionLimiter = createRateLimiter(rateLimitPresets.session)
  const sessionOnly = (req: Request) =>
    (req.method === 'GET' && req.path === '/me') || (req.method === 'POST' && (req.path === '/logout' || req.path === '/logout-all'))
  v1.use('/auth', (req, res, next) => (sessionOnly(req) ? sessionLimiter : authLimiter)(req, res, next))
  v1.use('/auth', authRouter(registry, auth, options.authRoutes, {
    cookieSecret: config.cookieSecret,
    webUrl: config.webUrl,
    requireEmailVerification: config.requireEmailVerification,
  }))

  if (options.features) {
    const features = options.features
    v1.use(candidateRouter(registry, auth, features))
    v1.use(employerRouter(registry, auth, features))
    v1.use(publicRouter(registry, auth, features))
    v1.use(applicationsRouter(registry, auth, features))
    v1.use(typingRouter(registry, auth, features))
    v1.use(messagingRouter(registry, auth, features))
    v1.use(trustRouter(registry, auth, features))
    v1.use(adminRouter(registry, auth, features))
    v1.use(privacyRouter(registry, auth, features))
  }

  app.use('/api/v1', v1)

  options.extend?.({ app, auth, registry, v1 })

  app.use(notFoundHandler)
  app.use(errorHandler)

  return app
}
