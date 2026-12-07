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
    await dialog.getByRole('button', { name: 'Continue' }).click()

    // Step 2: screening questions. The review step stays locked until required answers are given.
    const review = dialog.getByRole('button', { name: 'Review application' })
    await expect(review).toBeDisabled()
    await dialog.getByLabel(/When could you start?/).fill('In two weeks, after my notice period.')
    await expect(review).toBeEnabled()
    await review.click()

    // Step 3: confirm and submit.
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
    // The new application is a row of its own: this candidate, this job, at the Applied stage.
    const row = page.getByRole('table', { name: 'Applicants' }).getByRole('row').filter({ hasText: 'Live Chat Support Agent' })
    await expect(row).toHaveCount(1)
    await expect(row.getByRole('link', { name: 'Alex Rivera' })).toBeVisible()
    await expect(row.getByRole('cell', { name: 'Applied', exact: true })).toBeVisible()
  })
})
