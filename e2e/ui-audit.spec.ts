import { expect, test } from '@playwright/test'

// Read-only browser checks: no accounts, applications or database fixtures are created.
for (const width of [1440, 768, 390]) {
  test.describe(`UI audit at ${width}px`, () => {
    test.use({ viewport: { width, height: 900 } })

    test('home has a seamless hero and one verification link', async ({ page }) => {
      await page.goto('/')
      await expect(page.getByRole('link', { name: 'How verification works' })).toHaveCount(1)
      expect(await page.locator('.hero').evaluate((el) => getComputedStyle(el).borderBottomLeftRadius)).toBe('0px')
      await expect(page.locator('.trust-strip a')).toHaveAttribute('href', '/safety')
      await expect(page.locator('.hero-proof')).toContainText('No application fees')
      await expect(page.locator('.trust-strip')).not.toContainText('No application fees')
    })

    test('employer cards, gutters and CTA stay balanced', async ({ page }) => {
      await page.goto('/for-employers')
      const cards = await page.locator('.employer-features .step-card').evaluateAll((els) => els.map((el) => {
        const r = el.getBoundingClientRect()
        return { x: r.x, y: r.y, descriptionY: el.querySelector('p')!.getBoundingClientRect().y }
      }))
      expect(new Set(cards.map((r) => r.x)).size).toBe(width >= 1200 ? 4 : width > 600 ? 2 : 1)
      for (const card of cards) {
        expect(cards.filter((other) => other.y === card.y).every((other) => Math.abs(other.descriptionY - card.descriptionY) < 1)).toBe(true)
      }
      const gutters = await page.evaluate(() => {
        const header = document.querySelector('.header-inner')!.getBoundingClientRect()
        const content = document.querySelector('.marketing')!.getBoundingClientRect()
        return [header.x, content.x, getComputedStyle(document.querySelector('.header-inner')!).paddingLeft, getComputedStyle(document.querySelector('.marketing')!).paddingLeft]
      })
      expect(gutters[0]).toBe(gutters[1])
      expect(gutters[2]).toBe(gutters[3])
      const footerX = await page.locator('.footer-grid').evaluate((el) => el.getBoundingClientRect().x)
      expect(footerX).toBe(Number(gutters[0]) + parseFloat(String(gutters[2])))
      expect(await page.locator('.cta-band p').evaluate((el) => getComputedStyle(el).color)).toBe('rgb(204, 217, 209)')
      const buttons = page.locator('.cta-band .btn')
      await expect(buttons.nth(0)).toHaveAttribute('href', '/register')
      await expect(buttons.nth(1)).toHaveAttribute('href', '/safety')
      if (width >= 768) expect((await buttons.nth(0).boundingBox())!.y).toBe((await buttons.nth(1).boundingBox())!.y)
      await buttons.nth(1).click()
      await expect(page).toHaveURL(/\/safety$/)
      await page.goto('/for-employers')
      await page.getByRole('link', { name: 'Start hiring', exact: true }).click()
      await expect(page).toHaveURL(/\/register$/)
    })

    test('auth fills the viewport and registration controls retain behavior', async ({ page }) => {
      await page.goto('/login')
      expect((await page.locator('.auth-shell').boundingBox())!.height).toBeGreaterThanOrEqual(900)
      await page.goto('/register')
      if (width <= 900) await expect(page.locator('.auth-mobile-brand .logo')).toBeVisible()
      else await expect(page.locator('.auth-aside h1 em')).toHaveText('feature.')
      await expect(page.locator('.password-rules .sr-only').first()).toHaveText('Not met: ')
      if (width > 900) {
        await expect(page.locator('.auth-aside .logo-mark')).toHaveText('R')
        await page.evaluate(() => scrollTo(0, document.body.scrollHeight))
        const aside = await page.locator('.auth-aside-content').boundingBox()
        expect(aside!.y).toBeGreaterThanOrEqual(0)
        expect(aside!.y + aside!.height).toBeLessThanOrEqual(900)
      }
      await page.getByRole('button', { name: /Employer Post/ }).focus()
      await page.keyboard.press('Enter')
      await expect(page.getByRole('button', { name: /Employer Post/ })).toHaveAttribute('aria-pressed', 'true')
      await expect(page.getByText('Use your company domain, not a free email provider.')).toBeVisible()
      await expect(page.locator('.role-option[aria-pressed="true"] .role-selected-icon')).toBeVisible()
      const password = page.getByLabel('Password', { exact: true })
      await password.fill('short')
      await expect(page.getByRole('button', { name: 'Create account', exact: true })).toBeDisabled()
      await password.fill('Strong!Password2026')
      await expect(page.locator('.password-rules li.ok')).toHaveCount(5)
      await expect(page.locator('.password-rules .sr-only').first()).toHaveText('Met: ')
      await expect(page.getByRole('button', { name: 'Create account', exact: true })).toBeEnabled()
      expect(await page.locator('.password-rules li').first().evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(13)
      await expect(page.getByLabel('Full name')).toBeVisible()
    })

    test('job filters keep URLs, real API results and accordions working', async ({ page }) => {
      await page.goto('/jobs')
      const night = page.waitForResponse((res) => res.url().includes('/api/backend/jobs?') && new URL(res.url()).searchParams.get('shift') === 'night')
      await page.getByRole('button', { name: 'Night shift', exact: true }).click()
      expect((await night).status()).toBe(200)
      const updated = page.waitForResponse((res) => res.url().includes('/api/backend/jobs?') && new URL(res.url()).searchParams.get('updatedWithin') === '7')
      await page.getByRole('button', { name: 'Updated this week', exact: true }).click()
      const response = await updated
      expect(response.status()).toBe(200)
      const body = await response.json()
      expect(body.jobs.every((job: { shiftStart: string }) => {
        const hour = Number(job.shiftStart?.split(':')[0])
        return hour >= 22 || hour < 8
      })).toBe(true)
      await expect(page).toHaveURL(/shift=night.*updatedWithin=7/)
      if (width <= 900) await page.getByRole('button', { name: 'Filters', exact: true }).click()
      const panel = width <= 900 ? page.locator('.mobile-filter') : page.locator('.filter-panel').first()
      const process = panel.getByRole('button', { name: 'Process type', exact: true })
      await process.click()
      await expect(process).toHaveAttribute('aria-expanded', 'false')
      await process.click()
      await expect(process).toHaveAttribute('aria-expanded', 'true')
      if (width <= 900) await page.getByRole('button', { name: 'Close filters', exact: true }).click()
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    })
  })
}
