import { test as setup } from '@playwright/test'
import { SAVED_SESSION_ROLES, sessionFile, signInAs } from './helpers'

/**
 * Signs each seeded role in once through the real form and saves the browser state. Tests that are
 * not about signing in reuse it (`test.use({ storageState: sessionFile(role) })`), which keeps the
 * suite inside the API's per-IP sign-in rate limit; every request comes from this one machine.
 */
for (const role of SAVED_SESSION_ROLES) {
  setup(`sign in as ${role}`, async ({ page }) => {
    await signInAs(page, role)
    await page.context().storageState({ path: sessionFile(role) })
  })
}
