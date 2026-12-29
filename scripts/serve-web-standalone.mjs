/**
 * Serves the web app from its Next.js standalone bundle (`next start` does not work with
 * `output: 'standalone'`). Used as the Playwright `webServer` command; run `pnpm build` first.
 *
 * One implementation: this is `pnpm --filter @remotebpo/web start`, which copies the runtime assets,
 * repairs Windows symlinks, loads `apps/web/.env.local` and binds to localhost.
 */
import '../apps/web/scripts/start-standalone.mjs'
