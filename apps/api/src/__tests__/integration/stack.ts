/**
 * Shared harness for integration tests against the LOCAL Supabase stack (`pnpm db:start` +
 * `pnpm db:reset`). Connection details come from `supabase status`; anything non-local is refused.
 */
import { execSync } from 'node:child_process'
import { createHmac, randomInt, randomUUID } from 'node:crypto'
import pg from 'pg'
import request from 'supertest'
import type { Express } from 'express'
import { createApp, type CreateAppOptions } from '../../app'
import { createAccounts } from '../../auth/accounts'
import { createEmailTokenStore } from '../../auth/email-tokens'
import { createGoTrue } from '../../auth/gotrue'
import { createLoginAttemptStore } from '../../auth/lockout'
import { createProfileLookup } from '../../auth/profiles'
import { createTokenVerifier, remoteKeySet } from '../../auth/tokens'
import { loadConfig, type Config } from '../../config'
import { createMailer } from '../../email/mailer'
import { createLogger } from '../../logger'
import { createStorage } from '../../storage'

export const SEED_PASSWORD = 'RemoteBpo!2026'

function readStatus() {
  const out = execSync('pnpm exec supabase status -o json', {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
    cwd: new URL('../../../../../', import.meta.url),
  })
  const json = JSON.parse(out.slice(out.indexOf('{'), out.lastIndexOf('}') + 1)) as Record<string, string>
  const { API_URL: apiUrl, ANON_KEY: anonKey, SERVICE_ROLE_KEY: serviceKey, DB_URL: dbUrl, MAILPIT_URL: mailpitUrl } = json
  if (!apiUrl || !anonKey || !serviceKey || !dbUrl || !mailpitUrl) {
    throw new Error('Local Supabase is not running. Run `pnpm db:start`.')
  }
  for (const url of [apiUrl, dbUrl, mailpitUrl]) {
    const host = new URL(url).hostname
    if (host !== '127.0.0.1' && host !== 'localhost') throw new Error(`Refusing to run against non-local host ${host}`)
  }
  return { apiUrl, anonKey, serviceKey, dbUrl, mailpitUrl }
}

export const stack = readStatus()
export const pool = new pg.Pool({ connectionString: stack.dbUrl, max: 4 })

const adminHeaders = {
  apikey: stack.serviceKey,
  Authorization: `Bearer ${stack.serviceKey}`,
  'Content-Type': 'application/json',
}

/** Builds the API wired to the real local stack: GoTrue, Postgres and Mailpit (SMTP 54325). */
export function buildIntegrationApp(
  opts: Pick<CreateAppOptions, 'extend' | 'authRateLimit'> & {
    sleep?: (ms: number) => Promise<void>
    /** Mount the product routers (public, candidate, employer, ...) exactly as `server.ts` does. */
    features?: boolean
  } = {},
): { app: Express; config: Config } {
  const config = loadConfig({
    NODE_ENV: 'test',
    // IT_LOG_LEVEL=error shows server errors (with their Postgres message) while debugging a failure.
    LOG_LEVEL: process.env.IT_LOG_LEVEL ?? 'silent',
    DATABASE_URL: stack.dbUrl,
    SUPABASE_URL: stack.apiUrl,
    SUPABASE_ANON_KEY: stack.anonKey,
    SUPABASE_SERVICE_ROLE_KEY: stack.serviceKey,
    COOKIE_SECRET: randomUUID() + randomUUID(),
    WEB_URL: 'http://localhost:3000',
    EMAIL_PROVIDER: 'smtp',
    SMTP_HOST: '127.0.0.1',
    SMTP_PORT: '54325',
  })
  const logger = createLogger(config)
  const mailer = createMailer(config.email, logger)
  const app = createApp(config, logger, {
    ...(opts.features ? { features: { pool, config, storage: createStorage(config), mailer, logger } } : {}),
    checkReady: async () => {
      await pool.query('select 1')
    },
    verifyToken: createTokenVerifier({ keySet: remoteKeySet(config.jwksUrl), issuer: config.jwtIssuer }),
    findProfile: createProfileLookup(pool),
    authRoutes: {
      gotrue: createGoTrue({ url: stack.apiUrl, anonKey: stack.anonKey, serviceRoleKey: stack.serviceKey }),
      accounts: createAccounts(pool),
      attempts: createLoginAttemptStore(pool),
      emailTokens: createEmailTokenStore(pool),
      mailer,
      ...(opts.sleep ? { sleep: opts.sleep } : {}),
    },
    ...(opts.extend ? { extend: opts.extend } : {}),
    ...(opts.authRateLimit ? { authRateLimit: opts.authRateLimit } : {}),
  })
  return { app, config }
}

/** Seeded local accounts (supabase/seed.sql). */
export const SEED_ACCOUNTS = {
  admin: 'admin@remotebpo.test',
  employer: 'employer.cloudstaff@remotebpo.test',
  candidate: 'candidate01@remotebpo.test',
} as const

/** Signs a seeded account in through the API and returns its access token. */
export async function signInSeeded(app: Express, email: string): Promise<string> {
  const res = await request(app)
    .post('/api/v1/auth/login')
    .set('X-Forwarded-For', randomIp())
    .send({ email, password: SEED_PASSWORD })
  if (res.status !== 200) throw new Error(`seeded sign-in failed with ${res.status}`)
  const token = (res.body as { session?: { accessToken?: string } }).session?.accessToken
  if (!token) throw new Error('seeded sign-in returned no session')
  return token
}

/** A fresh, unique @remotebpo.test address (cleaned up by `deleteTestUsers`). */
export function testEmail(prefix = 'it') {
  return `${prefix}-${randomUUID()}@remotebpo.test`
}

/** A random private client IP, so lockout rows from one test (or an earlier run) never affect another. */
export function randomIp() {
  return `10.${randomInt(1, 255)}.${randomInt(1, 255)}.${randomInt(1, 255)}`
}

/** Creates a confirmed user directly through the admin API (for tests that are not about registration). */
export async function createConfirmedUser(role: 'candidate' | 'employer') {
  const email = testEmail(role)
  const password = `It!${randomUUID().slice(0, 8)}Aa1`
  const res = await fetch(`${stack.apiUrl}/auth/v1/admin/users`, {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({ email, password, email_confirm: true, user_metadata: { role, full_name: 'Integration User' } }),
  })
  if (!res.ok) throw new Error(`creating a test user failed with ${res.status}`)
  const user = (await res.json()) as { id: string }
  return { id: user.id, email, password }
}

/** Deletes every user created by these tests (addresses from `testEmail`). */
export async function deleteTestUsers(prefixes: string[]) {
  const { rows } = await pool.query<{ id: string }>(
    `select id from auth.users where email like any ($1::text[])`,
    [prefixes.map((p) => `${p}-%@remotebpo.test`)],
  )
  for (const { id } of rows) {
    await fetch(`${stack.apiUrl}/auth/v1/admin/users/${id}`, { method: 'DELETE', headers: adminHeaders })
  }
}

// Mailpit -----------------------------------------------------------------------------------------

type MailpitMessage = { ID: string; Subject: string; HTML: string; Text: string; To: Array<{ Address: string }> }

/**
 * Waits for the newest email to `to` (optionally with a subject), as delivered to Mailpit.
 * `count` waits until at least that many matching emails exist (Mailpit lists newest first).
 */
export async function waitForEmail(to: string, opts: { subject?: string; count?: number; timeoutMs?: number } = {}) {
  const deadline = Date.now() + (opts.timeoutMs ?? 10_000)
  while (Date.now() < deadline) {
    const res = await fetch(`${stack.mailpitUrl}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`)
    const { messages } = (await res.json()) as { messages: Array<{ ID: string; Subject: string }> }
    const matching = messages.filter((m) => !opts.subject || m.Subject === opts.subject)
    const match = matching.length >= (opts.count ?? 1) ? matching[0] : undefined
    if (match) {
      return (await (await fetch(`${stack.mailpitUrl}/api/v1/message/${match.ID}`)).json()) as MailpitMessage
    }
    await new Promise((r) => setTimeout(r, 200))
  }
  throw new Error(`no email arrived in Mailpit within the timeout${opts.subject ? ` (${opts.subject})` : ''}`)
}

/** Number of emails Mailpit holds for an address. */
export async function countEmails(to: string) {
  const res = await fetch(`${stack.mailpitUrl}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`)
  return ((await res.json()) as { messages_count: number }).messages_count
}

/** The `token` query parameter of the first link to `path` in an email's HTML. */
export function tokenFromEmail(message: MailpitMessage, path: string) {
  const match = new RegExp(`href="http://localhost:3000${path}\\?token=([A-Za-z0-9_-]+)"`).exec(message.HTML)
  if (!match?.[1]) throw new Error(`no ${path} link in the email`)
  return match[1]
}

// TOTP (RFC 6238) ---------------------------------------------------------------------------------

function base32Decode(input: string) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
  let bits = ''
  for (const c of input.replace(/=+$/, '').toUpperCase()) bits += alphabet.indexOf(c).toString(2).padStart(5, '0')
  const bytes = []
  for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8), 2))
  return Buffer.from(bytes)
}

/** The 6-digit TOTP code for a base32 secret at the given time (30-second steps, SHA-1). */
export function totp(secret: string, at = Date.now()) {
  const counter = Buffer.alloc(8)
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 1000 / 30)))
  const hmac = createHmac('sha1', base32Decode(secret)).update(counter).digest()
  const offset = hmac[hmac.length - 1]! & 0x0f
  const value = (hmac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000
  return value.toString().padStart(6, '0')
}
