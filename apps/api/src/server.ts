import { createApp } from './app'
import { createAccounts } from './auth/accounts'
import { createEmailTokenStore } from './auth/email-tokens'
import { createGoTrue } from './auth/gotrue'
import { createLoginAttemptStore } from './auth/lockout'
import { createProfileLookup } from './auth/profiles'
import { createTokenVerifier, remoteKeySet } from './auth/tokens'
import { loadConfig } from './config'
import { createDbPool, databaseReadyCheck } from './db'
import { createMailer } from './email/mailer'
import { createLogger } from './logger'
import { createStorage } from './storage'

const config = loadConfig()
const logger = createLogger(config)
const pool = createDbPool(config)
pool.on('error', (err) => logger.error({ err }, 'idle database client error'))
const mailer = createMailer(config.email, logger)
const app = createApp(config, logger, {
  checkReady: databaseReadyCheck(pool),
  verifyToken: createTokenVerifier({ keySet: remoteKeySet(config.jwksUrl), issuer: config.jwtIssuer }),
  findProfile: createProfileLookup(pool),
  features: { pool, config, storage: createStorage(config), mailer, logger },
  authRoutes: {
    gotrue: createGoTrue({
      url: config.supabaseUrl,
      anonKey: config.supabaseAnonKey,
      serviceRoleKey: config.supabaseServiceRoleKey,
      timeoutMs: config.authTimeoutMs,
    }),
    accounts: createAccounts(pool),
    attempts: createLoginAttemptStore(pool),
    emailTokens: createEmailTokenStore(pool),
    mailer,
  },
})

// Express 5 passes bind errors (EADDRINUSE, EACCES on reserved ports) to this callback.
const server = app.listen(config.port, (err?: Error) => {
  if (err) {
    logger.fatal({ err, port: config.port }, 'API could not listen on the port')
    process.exit(1)
  }
  logger.info({ port: config.port, env: config.nodeEnv }, `API listening on http://localhost:${config.port}`)
})

function shutdown(signal: string) {
  logger.info({ signal }, 'shutting down')
  server.close((err) => {
    pool
      .end()
      .catch((poolErr: unknown) => logger.error({ err: poolErr }, 'error closing database pool'))
      .finally(() => {
        if (err) {
          logger.error({ err }, 'error during shutdown')
          process.exit(1)
        }
        process.exit(0)
      })
  })
  setTimeout(() => process.exit(1), 10_000).unref()
}

process.on('SIGTERM', () => shutdown('SIGTERM'))
process.on('SIGINT', () => shutdown('SIGINT'))
