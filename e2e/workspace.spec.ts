import { expect, test } from '@playwright/test'
import axe from 'axe-core'
import { signInAs } from './helpers'

/** Basic auth and workspace smoke coverage for the three roles. */
test.describe('Workspace smoke', () => {
  test('candidate dashboard, applications and profile load for a seeded candidate', async ({ page }) => {
    await signInAs(page, 'candidate')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await page.goto('/candidate/applications')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await page.goto('/candidate/profile')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  })

  test('employer dashboard, jobs and applicants load', async ({ page }) => {
    await signInAs(page, 'employer')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await page.goto('/employer/jobs')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await page.goto('/employer/applicants')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  })

  test('admin trust desk and audit log load', async ({ page }) => {
    await signInAs(page, 'admin')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await page.goto('/admin/reports')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await page.goto('/admin/audit-log')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  })
})

const PAGES = ['/', '/jobs', '/jobs/customer-support-specialist-cloudstaff-pro', '/companies/cloudstaff-pro']

for (const viewport of [
  { name: 'mobile', width: 375, height: 812 },
  { name: 'desktop', width: 1440, height: 900 },
]) {
  test.describe(`axe ${viewport.name}`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } })

    for (const path of PAGES) {
      test(`${path} has no WCAG A/AA violations`, async ({ page }) => {
        await page.goto(path)
        await page.addScriptTag({ content: axe.source })
        const results = await page.evaluate(async () => {
          // @ts-expect-error injected at runtime by addScriptTag
          return await window.axe.run(document, {
            runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
          })
        })
        const violations = results.violations.map(
          (violation: { id: string; nodes: Array<{ target: string[] }> }) =>
            `${violation.id}: ${violation.nodes.map((node) => node.target.join(' ')).join(', ')}`,
        )
        expect(violations).toEqual([])
      })
    }
  })
}
