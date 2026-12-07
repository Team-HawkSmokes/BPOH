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
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile', use: { ...devices['iPhone 13'] } },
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
          // The standalone server, as deployed (apps/web/scripts/start-standalone.mjs).
          command: 'pnpm --filter @remotebpo/web start',
          url: 'http://localhost:3000',
          reuseExistingServer: !process.env.CI,
          timeout: 90_000,
        },
      ],
})
