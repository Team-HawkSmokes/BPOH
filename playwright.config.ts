import { defineConfig, devices } from '@playwright/test'

/**
 * End-to-end suite (BUILD_SPEC Phase 12). It runs against a freshly seeded local Supabase stack.
 *
 *   pnpm db:start && pnpm db:reset
 *   pnpm build
 *   pnpm e2e:install     # once per machine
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
    { name: 'chromium', use: { ...devices['Desktop Chrome'], channel: process.env.PLAYWRIGHT_CHROMIUM_CHANNEL } },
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
          // `next start` does not work with `output: 'standalone'`; serve the built bundle instead.
          command: 'node scripts/serve-web-standalone.mjs',
          url: 'http://localhost:3000',
          reuseExistingServer: !process.env.CI,
          timeout: 90_000,
          // The layout previews 404 in production builds unless explicitly enabled.
          env: { ...process.env, UI_KIT_PREVIEW: '1' },
        },
      ],
})
