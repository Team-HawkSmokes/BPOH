import { expect, test } from '@playwright/test'

test('real job API, listing, home and detail display stored proficiency', async ({ page, request }) => {
  const response = await request.get('/api/backend/jobs?pageSize=12')
  expect(response.status()).toBe(200)
  const body = await response.json()
  expect(body.jobs.length).toBeGreaterThan(0)
  const job = body.jobs.find((job: { requiredLanguages: Array<{ code: string; minProficiency?: string }> }) => job.requiredLanguages.some((l) => l.code === 'en' && l.minProficiency))
  expect(job).toBeTruthy()
  for (const language of job.requiredLanguages) expect(language).not.toHaveProperty('min_proficiency')
  for (const path of ['/jobs', '/', `/jobs/${job.slug}`]) {
    await page.goto(path)
    const facts = path.startsWith('/jobs/') ? page.locator('.job-hero-facts') : page.locator('.job-facts').first()
    await expect(facts).toContainText(/English (A1|A2|B1|B2|C1|C2|Native)/)
    await expect(page.locator('main')).not.toContainText(/\b(undefined|null)\b/)
  }
})

test('listing handles missing and native proficiency without inventing levels', async ({ page }) => {
  await page.route('**/api/backend/jobs?**', async (route) => {
    const response = await route.fetch()
    const body = await response.json()
    body.jobs = body.jobs.slice(0, 3).map((job: object, i: number) => ({ ...job, requiredLanguages: [
      i === 0 ? { code: 'en' } : i === 1 ? { code: 'en', minProficiency: null } : { code: 'en', minProficiency: 'native' },
    ] }))
    await route.fulfill({ response, json: body })
  })
  await page.goto('/jobs')
  const facts = page.locator('.job-facts > span:first-child')
  await expect(facts).toHaveCount(3)
  await expect(facts.nth(0)).toHaveText('Language: English')
  await expect(facts.nth(1)).toHaveText('Language: English')
  await expect(facts.nth(2)).toHaveText('Language: English Native')
})
