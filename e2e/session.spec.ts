import { expect, test, type Page } from '@playwright/test'
import { openMobileMenu, sessionFile, signInAs } from './helpers'

/** Header links in both the desktop actions and the (possibly collapsed) mobile menu. */
const headerLink = (page: Page, name: string) =>
  page.getByRole('banner').getByRole('link', { name, exact: true, includeHidden: true })

/** Signed-in visitors on public pages: header state, job match and expired access cookies. */
test.describe('Session on public pages', () => {
  test.describe('with a saved candidate session', () => {
    test.use({ storageState: sessionFile('candidate') })

    test('the public header reflects a signed-in user', async ({ page }) => {
      await page.goto('/jobs')
      await expect(headerLink(page, 'Sign in')).toHaveCount(0)
      await expect(headerLink(page, 'Create account')).toHaveCount(0)
      await expect(headerLink(page, 'Dashboard').first()).toHaveAttribute('href', '/candidate/dashboard')
    })

    test('a signed-in candidate sees a real job match on job detail', async ({ page }) => {
      await page.goto('/jobs/live-chat-support-agent-cloudstaff-pro')
      const ring = page.getByRole('img', { name: /% profile match$/ })
      await expect(ring).toBeVisible()
      const score = Number((await ring.getAttribute('aria-label'))?.match(/^(\d+)%/)?.[1])
      expect(score).toBeGreaterThan(0)
    })
  })

  // These two rotate or revoke the session, so each signs in on its own instead of sharing one.
  test('an expired access cookie is refreshed instead of signing the user out', async ({ page, context }) => {
    await signInAs(page, 'candidate')
    const before = await context.cookies()
    expect(before.some((c) => c.name === 'rb_refresh')).toBe(true)
    // The access cookie expires after an hour while the refresh cookie lasts 30 days.
    await context.clearCookies({ name: 'rb_access' })

    await page.goto('/jobs')
    await expect(headerLink(page, 'Dashboard').first()).toHaveAttribute('href', '/candidate/dashboard')
    await expect(headerLink(page, 'Sign in')).toHaveCount(0)
    expect((await context.cookies()).some((c) => c.name === 'rb_access')).toBe(true)

    await page.goto('/candidate/applications')
    await expect(page).toHaveURL(/\/candidate\/applications$/)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  })

  test('signing out from the public header returns to the guest view', async ({ page, context }) => {
    await signInAs(page, 'candidate')
    await page.goto('/jobs')
    await openMobileMenu(page)
    await page.getByRole('banner').getByRole('button', { name: 'Sign out' }).click()
    await expect(headerLink(page, 'Sign in').first()).toBeAttached()
    await expect(headerLink(page, 'Dashboard')).toHaveCount(0)
    const names = (await context.cookies()).map((c) => c.name)
    expect(names).not.toContain('rb_access')
    expect(names).not.toContain('rb_refresh')
  })
})
