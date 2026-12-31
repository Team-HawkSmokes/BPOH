import 'dotenv/config'
import { z } from 'zod'

/** Optional URL; an empty value (e.g. `KEY=` copied from .env.example) counts as unset. */
const optionalUrl = z.preprocess((v) => (v === '' ? undefined : v), z.url({ protocol: /^https?$/ }).optional())

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_CONNECT_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60000).default(2000),
  AUTH_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60000).default(5000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  /** Public base URL of this API (used in the OpenAPI document). Defaults to http://localhost:PORT. */
  API_URL: optionalUrl,
  /** Comma-separated list of browser origins allowed to call the API. */
  CORS_ORIGIN: z.string().min(1).default('http://localhost:3000'),
  /** Server-only Postgres connection string (local Supabase: port 54322). */
  DATABASE_URL: z
    .string()
    .min(1)
    .refine((v) => /^postgres(ql)?:\/\//.test(v), 'must be a postgres:// or postgresql:// URL'),
  /** Supabase API URL (local stack: http://127.0.0.1:54321). Access tokens are verified against its JWKS. */
  SUPABASE_URL: z.url({ protocol: /^https?$/ }),
  /** Expected `iss` claim of access tokens. Defaults to `${SUPABASE_URL}/auth/v1`. */
  SUPABASE_JWT_ISSUER: optionalUrl,
  /** Public (anon) key: sent to GoTrue for user-level calls (password grant, refresh, MFA). */
  SUPABASE_ANON_KEY: z.string().min(1),
  /** Server-only service-role key for the GoTrue admin API. Never sent to browsers or logged. */
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),
  /** HMAC key for signed cookies, CSRF tokens and login-attempt email hashes. At least 32 characters. */
  COOKIE_SECRET: z.string().min(32, 'must be at least 32 characters'),
  /** Public base URL of the web app; emailed links point here. */
  WEB_URL: z.url({ protocol: /^https?$/ }).default('http://localhost:3000'),
  /** Transactional email provider. `smtp` locally (the Supabase stack's Mailpit). `none` = email off (nothing sent, SMTP settings kept). */
  EMAIL_PROVIDER: z.enum(['smtp', 'resend', 'none']).default('smtp'),
  /** `false` lets people sign in without the emailed link. Addresses are then unproven: test/demo use only. */
  REQUIRE_EMAIL_VERIFICATION: z.enum(['true', 'false']).default('true'),
  EMAIL_FROM: z.string().min(3).default('RemoteBPO Hub <no-reply@remotebpo.test>'),
  SMTP_HOST: z.string().min(1).default('127.0.0.1'),
  SMTP_PORT: z.coerce.number().int().positive().default(54325),
  /** `true` for implicit TLS (port 465); STARTTLS is used automatically when the server offers it. */
  SMTP_SECURE: z.enum(['true', 'false']).default('false'),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  RESEND_API_KEY: z.string().optional(),
}).superRefine((e, ctx) => {
  if (e.EMAIL_PROVIDER === 'resend' && !e.RESEND_API_KEY) {
    ctx.addIssue({ code: 'custom', path: ['RESEND_API_KEY'], message: 'is required when EMAIL_PROVIDER=resend' })
  }
})

export type EmailConfig = {
  from: string
  provider:
    | { kind: 'smtp'; host: string; port: number; secure: boolean; user?: string; pass?: string }
    | { kind: 'resend'; apiKey: string }
    | { kind: 'none' }
}

export type Config = {
  nodeEnv: 'development' | 'test' | 'production'
  port: number
  databaseConnectTimeoutMs: number
  authTimeoutMs: number
  apiUrl: string
  logLevel: z.infer<typeof envSchema>['LOG_LEVEL']
  corsOrigins: string[]
  databaseUrl: string
  supabaseUrl: string
  jwtIssuer: string
  jwksUrl: string
  supabaseAnonKey: string
  supabaseServiceRoleKey: string
  cookieSecret: string
  webUrl: string
  email: EmailConfig
  requireEmailVerification: boolean
  /** Cookies get the Secure flag outside local development and tests. */
  cookieSecure: boolean
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = envSchema.safeParse(env)
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')
    throw new Error(`Invalid environment configuration: ${issues}`)
  }
  const e = parsed.data
  const supabaseUrl = e.SUPABASE_URL.replace(/\/+$/, '')
  const jwtIssuer = e.SUPABASE_JWT_ISSUER ?? `${supabaseUrl}/auth/v1`
  return {
    nodeEnv: e.NODE_ENV,
    port: e.PORT,
    databaseConnectTimeoutMs: e.DATABASE_CONNECT_TIMEOUT_MS,
    authTimeoutMs: e.AUTH_TIMEOUT_MS,
    apiUrl: (e.API_URL ?? `http://localhost:${e.PORT}`).replace(/\/+$/, ''),
    logLevel: e.LOG_LEVEL,
    corsOrigins: e.CORS_ORIGIN.split(',')
      .map((o) => o.trim())
      .filter(Boolean),
    databaseUrl: e.DATABASE_URL,
    supabaseUrl,
    jwtIssuer,
    jwksUrl: `${supabaseUrl}/auth/v1/.well-known/jwks.json`,
    supabaseAnonKey: e.SUPABASE_ANON_KEY,
    supabaseServiceRoleKey: e.SUPABASE_SERVICE_ROLE_KEY,
    cookieSecret: e.COOKIE_SECRET,
    webUrl: e.WEB_URL.replace(/\/+$/, ''),
    email: {
      from: e.EMAIL_FROM,
      provider:
        e.EMAIL_PROVIDER === 'resend'
          ? { kind: 'resend', apiKey: e.RESEND_API_KEY ?? '' }
          : e.EMAIL_PROVIDER === 'none'
            ? { kind: 'none' }
            : {
              kind: 'smtp',
              host: e.SMTP_HOST,
              port: e.SMTP_PORT,
              secure: e.SMTP_SECURE === 'true',
              ...(e.SMTP_USER ? { user: e.SMTP_USER, pass: e.SMTP_PASS ?? '' } : {}),
            },
    },
    requireEmailVerification: e.REQUIRE_EMAIL_VERIFICATION === 'true',
    cookieSecure: e.NODE_ENV === 'production',
  }
}
