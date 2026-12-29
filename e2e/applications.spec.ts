import { expect, test } from '@playwright/test'
import { signInAs } from './helpers'

/**
 * The candidate apply journey and the employer view of the same application. Serial so the second
 * test sees the row created by the first, and the fixed candidate/job pair is unique in the seed.
 */
test.describe.configure({ mode: 'serial' })

test.describe('Applications journey', () => {
  test('candidate applies to a published job from the detail page', async ({ page }) => {
    await signInAs(page, 'candidate')
    await page.goto('/jobs/live-chat-support-agent-cloudstaff-pro')
    await page.getByRole('button', { name: /Apply now/i }).first().click()

    const dialog = page.getByRole('dialog')
    await expect(dialog.getByText('Applying to Cloudstaff Pro')).toBeVisible()
    // Step 1 (profile) -> step 2 (screening questions).
    await dialog.getByRole('button', { name: 'Continue' }).click()
    // The seeded job asks one required screening question; it gates the next step.
    await dialog.getByLabel(/When could you start/i).fill('Immediately.')
    await dialog.getByRole('button', { name: 'Review application' }).click()
    await dialog.getByLabel(/I confirm the information/i).check()
    await dialog.getByRole('button', { name: /Submit application/i }).click()

    await expect(dialog.getByText('Application sent')).toBeVisible()
    await dialog.getByRole('link', { name: 'Track application' }).click()
    await expect(page).toHaveURL(/\/candidate\/applications\//)
    await expect(page.getByText('Live Chat Support Agent').first()).toBeVisible()
  })

  test('employer sees the new applicant in the pipeline', async ({ page }) => {
    await signInAs(page, 'employer')
    await page.goto('/employer/applicants')
    await page.getByLabel('Search applicants').fill('Alex Rivera')
    await expect(page.getByRole('link', { name: 'Alex Rivera' }).first()).toBeVisible()
    await expect(page.getByText('Live Chat Support Agent').first()).toBeVisible()
  })
})
