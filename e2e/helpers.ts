import { expect, type Page } from '@playwright/test'

export const SEED_PASSWORD = 'RemoteBpo!2026'

export const SEED_USERS = {
  candidate: 'candidate01@remotebpo.test',
  employer: 'employer.cloudstaff@remotebpo.test',
  admin: 'admin@remotebpo.test',
} as const

/** Sign in through the real form and land on the role's home page. */
export async function signIn(page: Page, email: string, password = SEED_PASSWORD) {
  await page.goto('/login')
  await page.getByLabel('Email address').fill(email)
  await page.getByLabel('Password').fill(password)
  await page.getByRole('button', { name: 'Sign in' }).click()
}

/**
 * Opens the header menu on small screens (no-op on desktop). The menu is client-side, so a tap that
 * lands before the page has hydrated does nothing: keep tapping until the menu reports it is open.
 */
export async function openMobileMenu(page: Page) {
  // Pages with a loading.tsx first show a skeleton without the header. Wait for the header, or the
  // check below sees no menu button on a phone and wrongly treats it as desktop.
  await expect(page.getByRole('banner')).toBeVisible()
  const open = page.getByRole('button', { name: 'Open menu' })
  if (!(await open.isVisible())) return
  await expect(async () => {
    if (await open.isVisible()) await open.click()
    await expect(page.getByRole('button', { name: 'Close menu' })).toHaveAttribute('aria-expanded', 'true', { timeout: 1_000 })
  }).toPass({ timeout: 15_000 })
}

export async function signInAs(page: Page, role: keyof typeof SEED_USERS) {
  await signIn(page, SEED_USERS[role])
  const home = { candidate: '/candidate/dashboard', employer: '/employer/dashboard', admin: '/admin/overview' } as const
  await expect(page).toHaveURL(new RegExp(`${home[role]}(\\?|$)`))
}

/** Roles whose signed-in state auth.setup.ts saves for reuse. */
export const SAVED_SESSION_ROLES = ['candidate', 'employer'] as const

/** Saved browser state for a seeded role, written by auth.setup.ts. */
export function sessionFile(role: (typeof SAVED_SESSION_ROLES)[number]) {
  return `e2e/.auth/${role}.json`
}
