import { defineConfig, devices } from '@playwright/test'

/**
 * End-to-end suite (BUILD_SPEC Phase 12). It runs against a freshly seeded local Supabase stack.
 *
 *   pnpm db:start && pnpm db:reset
 *   pnpm build
 *   pnpm e2e:install     # once per machine: Chromium (desktop) and WebKit (mobile)
 *   pnpm e2e
 *
 * Set E2E_BASE_URL to use an already-running deployment instead of starting local servers.
 */
const baseURL = process.env.E2E_BASE_URL ?? 'http://localhost:3000'

/** Set PLAYWRIGHT_CHROMIUM_CHANNEL (e.g. `chrome`) to use an installed browser instead of the bundled Chromium. */
const channel = process.env.PLAYWRIGHT_CHROMIUM_CHANNEL || undefined

/** A documentation-range (RFC 5737) client address, standing in for the proxy's X-Real-IP. */
const clientAddress = (n: number) => ({ 'x-real-ip': `198.51.100.${n}` })

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
  projects: [
    // Signs each seeded role in once; the other projects reuse the saved sessions (e2e/.auth).
    // Each project presents its own client address (see TRUST_PROXY_HEADERS below), so the API's
    // 10/min/IP sign-in limit applies per project rather than to the whole run.
    { name: 'setup', testMatch: /auth.setup.ts/, use: { ...devices['Desktop Chrome'], channel, extraHTTPHeaders: clientAddress(1) } },
    { name: 'chromium', use: { ...devices['Desktop Chrome'], channel, extraHTTPHeaders: clientAddress(2) }, dependencies: ['setup'] },
    { name: 'mobile', use: { ...devices['iPhone 13'], extraHTTPHeaders: clientAddress(3) }, dependencies: ['setup'] },
  ],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : [
        {
          command: 'pnpm --filter @remotebpo/api start',
          url: 'http://localhost:4000/ready',
          reuseExistingServer: !process.env.CI,
          timeout: 90_000,
        },
        {
          // `next start` does not work with `output: 'standalone'`; serve the built bundle, as deployed.
          command: 'node scripts/serve-web-standalone.mjs',
          url: 'http://localhost:3000',
          // The test runner plays the role of the proxy that sets X-Real-IP.
          env: { TRUST_PROXY_HEADERS: 'true' },
          reuseExistingServer: !process.env.CI,
          timeout: 90_000,
          // The layout previews 404 in production builds unless explicitly enabled.
          env: { ...process.env, UI_KIT_PREVIEW: '1' },
        },
      ],
})
