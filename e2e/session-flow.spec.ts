import { expect, test, type Page } from '@playwright/test'
import { openMobileMenu } from './helpers'

// Safe for an existing development database: no seeds, resets, registrations or privilege changes.
// Supply only authorized test accounts through environment variables. Never record login secrets.
test.use({ trace: 'off', video: 'off', screenshot: 'off' })
const roles = ['candidate', 'employer', 'admin'] as const
const homes = { candidate: '/candidate/dashboard', employer: '/employer/dashboard', admin: '/admin/overview' }

async function noOverflow(page: Page, width: number) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
}

for (const width of [375, 768, 1440]) {
  test.describe(`${width}px navigation`, () => {
    test.use({ viewport: { width, height: 1000 } })
    test('public header supports the guest navigation', async ({ page }) => {
      await page.goto('/')
      if (width <= 900) await page.getByRole('button', { name: 'Open menu', exact: true }).click()
      await expect(page.getByRole('link', { name: 'Sign in', exact: true })).toBeVisible()
      await expect(page.getByRole('link', { name: 'Find jobs', exact: true }).first()).toBeVisible()
      await noOverflow(page, width)
    })
    for (const role of roles) {
      test(`${role} layout preview exposes navigation and Logout`, async ({ page }) => {
        const response = await page.goto(`/ui-kit/layouts/${role}`)
        test.skip(response?.status() === 404, 'Layout previews are dev-only (404 in production builds). Run against `pnpm dev` with E2E_BASE_URL.')
        if (width <= 900) {
          await page.getByRole('button', { name: 'Open navigation menu' }).click()
          await expect(page.getByRole('dialog').getByRole('button', { name: 'Logout', exact: true })).toBeVisible()
          await page.keyboard.press('Escape')
          await expect(page.getByRole('dialog')).toHaveCount(0)
        } else {
          await expect(page.getByRole('button', { name: 'Logout', exact: true })).toBeVisible()
        }
        await noOverflow(page, width)
      })
    }
  })
}

for (const [index, role] of roles.entries()) {
  test.describe(() => {
  // Each run signs in and refreshes several times: give it its own client address (RFC 5737, see
  // playwright.config.ts) so it does not share the API's 10/min/IP auth limit with other tests.
  test.use({
    // eslint-disable-next-line no-empty-pattern -- Playwright requires a destructured first argument
    extraHTTPHeaders: async ({}, use, testInfo) => {
      await use({ 'x-real-ip': `198.51.100.${(testInfo.project.name === 'mobile' ? 20 : 10) + index}` })
    },
  })
    test(`${role}: real login, navigation, refresh, role guard and logout`, async ({ page, context }) => {
      test.setTimeout(180_000)
      const prefix = `BPOH_E2E_${role.toUpperCase()}`
      const email = process.env[`${prefix}_EMAIL`]
      const password = process.env[`${prefix}_PASSWORD`]
      test.skip(!email || !password, `Requires an authorized ${role} test account; layout previews do not verify role authentication.`)
      const runtimeErrors: string[] = []
      page.on('pageerror', (error) => runtimeErrors.push(error.name))
      await page.goto('/login')
      await page.getByLabel('Email address', { exact: true }).fill(email!)
      await page.getByLabel('Password', { exact: true }).fill(password!)
      await page.getByRole('button', { name: 'Sign in', exact: true }).click()
      // MFA must be completed normally; these automated accounts must have an authorized test flow.
      await expect(page).toHaveURL(new RegExp(`${homes[role]}$`))
      for (let i = 0; i < 16; i++) expect((await page.request.get('/api/backend/auth/me')).status()).toBe(200)
      await page.goto('/')
      await openMobileMenu(page)
      await expect(page.getByRole('link', { name: 'Dashboard', exact: true }).filter({ visible: true }).first()).toBeVisible()
      await page.goto('/login')
      await expect(page).toHaveURL(new RegExp(`${homes[role]}$`))
      await page.goto('/register')
      await expect(page).toHaveURL(new RegExp(`${homes[role]}$`))
      const other = roles.find((item) => item !== role)!
      await page.goto(homes[other])
      await expect(page).toHaveURL(new RegExp(`${homes[role]}$`))

      const previousRefresh = (await context.cookies()).find((cookie) => cookie.name === 'rb_refresh')?.value
      await context.clearCookies({ name: 'rb_access' })
      await page.goto(homes[role])
      await expect(page).toHaveURL(new RegExp(`${homes[role]}$`))
      const renewed = await context.cookies()
      expect(renewed.some((cookie) => cookie.name === 'rb_access' && cookie.httpOnly)).toBe(true)
      expect(renewed.some((cookie) => cookie.name === 'rb_refresh' && cookie.httpOnly && cookie.value !== previousRefresh)).toBe(true)
      await context.clearCookies({ name: 'rb_access' })
      expect((await page.request.get('/api/backend/auth/me')).status()).toBe(200)
      expect((await context.cookies()).some((cookie) => cookie.name === 'rb_access' && cookie.httpOnly)).toBe(true)

      const paths = role === 'candidate'
        ? ['/candidate/dashboard', '/candidate/applications', '/candidate/profile', '/candidate/settings']
        : role === 'employer' ? ['/employer/dashboard', '/employer/jobs', '/employer/applicants']
          : ['/admin/overview', '/admin/reports', '/admin/audit-log']
      for (const width of [375, 768, 1440]) {
        await page.setViewportSize({ width, height: 1000 })
        for (const path of paths) {
          await page.goto(path)
          await expect(page).toHaveURL(new RegExp(`${path}$`))
          await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
          if (path === '/candidate/profile') await expect(page.getByRole('list', { name: 'Profile sections' })).toBeVisible()
          await noOverflow(page, width)
        }
      }
      if (role === 'candidate') {
        await expect(page.getByText('New applications', { exact: true })).toHaveCount(0)
        await page.goto('/candidate/profile')
        await expect(page.getByRole('list', { name: 'Profile sections' })).toHaveCount(1)
        await expect(page.getByRole('progressbar', { name: 'Profile progress' })).toHaveCount(0)
      }
      const logout = page.waitForResponse((response) => response.url().endsWith('/auth/logout') && response.request().method() === 'POST')
      await page.getByRole('button', { name: 'Logout', exact: true }).click()
      expect((await logout).status()).toBe(204)
      await expect(page).toHaveURL(/\/login$/)
      expect((await context.cookies()).some((cookie) => ['rb_access', 'rb_refresh', 'rb_csrf'].includes(cookie.name))).toBe(false)
      expect((await page.request.get('/api/backend/auth/me')).status()).toBe(401)
      await page.goto(homes[role])
      await expect(page).toHaveURL(/\/login\?next=/)
      expect(runtimeErrors).toEqual([])
    })
  })
}
