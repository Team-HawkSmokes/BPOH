import { expect, test } from '@playwright/test'
import { openMobileMenu } from './helpers'

test.describe('Public marketplace', () => {
  test('home renders live sections and the primary navigation', async ({ page }) => {
    await page.goto('/')
    await expect(page).toHaveTitle(/RemoteBPO Hub/i)
    // On small screens the primary navigation sits behind the menu button.
    await openMobileMenu(page)
    const nav = page.getByRole('navigation', { name: 'Main navigation' })
    await expect(nav.getByRole('link', { name: 'Find jobs' })).toBeVisible()
    await expect(nav.getByRole('link', { name: 'For employers' })).toBeVisible()
    // The home page is database-driven; a seeded stack shows at least one job card.
    await expect(page.locator('a[href^="/jobs/"]').first()).toBeVisible()
  })

  test('job search writes the query to the URL and returns matching roles', async ({ page }) => {
    await page.goto('/jobs')
    await page.getByLabel('Search jobs').fill('Zendesk')
    await page.getByRole('button', { name: 'Search' }).click()
    await expect(page).toHaveURL(/[?&]q=Zendesk/)
    await expect(page.getByRole('region', { name: 'Job results' })).toBeVisible()
    await expect(page.locator('a[href^="/jobs/"]').first()).toBeVisible()
  })

  test('job detail is server-rendered with JSON-LD structured data', async ({ page }) => {
    await page.goto('/jobs/customer-support-specialist-cloudstaff-pro')
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Customer Support Specialist')
    const jsonLd = page.locator('script[type="application/ld+json"]')
    await expect(jsonLd).toHaveCount(1)
    const data = JSON.parse((await jsonLd.textContent()) ?? '{}')
    expect(data['@type']).toBe('JobPosting')
    expect(data.title).toContain('Customer Support Specialist')
  })

  test('pages use the site title template', async ({ page }) => {
    await page.goto('/')
    await expect(page).toHaveTitle('Verified remote BPO jobs | RemoteBPO Hub')
    await page.goto('/jobs/customer-support-specialist-cloudstaff-pro')
    await expect(page).toHaveTitle('Customer Support Specialist at Cloudstaff Pro | RemoteBPO Hub')
    await page.goto('/about')
    await expect(page).toHaveTitle('About | RemoteBPO Hub')
  })

  test('job detail lists required languages with their minimum level', async ({ page }) => {
    await page.goto('/jobs/customer-support-specialist-cloudstaff-pro')
    const main = page.getByRole('main')
    await expect(main.getByText('English C1', { exact: true })).toBeVisible()
    await expect(main).not.toContainText('undefined')
  })

  test('companies directory opens a verified company page', async ({ page }) => {
    await page.goto('/companies')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await page.getByRole('link', { name: /Cloudstaff Pro/i }).first().click()
    await expect(page).toHaveURL(/\/companies\/cloudstaff-pro/)
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Cloudstaff Pro')
  })
})
