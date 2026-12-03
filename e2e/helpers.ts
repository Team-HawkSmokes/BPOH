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

export async function signInAs(page: Page, role: keyof typeof SEED_USERS) {
  await signIn(page, SEED_USERS[role])
  const home = { candidate: '/candidate/dashboard', employer: '/employer/dashboard', admin: '/admin/overview' } as const
  await expect(page).toHaveURL(new RegExp(home[role].replace('/', '\\/')))
}
