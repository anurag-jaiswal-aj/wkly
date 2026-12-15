import { test, expect } from '@playwright/test'
import { createAndSignInTestUser, getBlockedRequests, setupHermeticNetwork } from './utils'

test.afterEach(async ({ page }) => {
  expect(getBlockedRequests(page)).toEqual([])
})

test('signs up and signs in with temporary credentials', async ({ page }) => {
  const creds = await createAndSignInTestUser(page)
  expect(creds).toBeTruthy()
  await page.goto('/planner')
  await expect(page).toHaveURL(/.*\/planner/)

  const stored = await page.evaluate(() => {
    try {
      const authKey = Object.keys(localStorage).find(
        (key) => key.startsWith('sb-') && key.endsWith('-auth-token'),
      )
      return authKey ? localStorage.getItem(authKey) : null
    } catch {
      return null
    }
  })
  expect(stored).toBeTruthy()
  expect(String(stored)).toContain(creds.email)
})

test('unauthenticated user visiting /planner is redirected to /login', async ({ page }) => {
  await setupHermeticNetwork(page)
  const taskRequests: string[] = []
  page.on('request', (req) => {
    if (req.url().includes('/rest/v1/tasks')) taskRequests.push(req.url())
  })

  await page.goto('/planner')
  await expect(page).toHaveURL(/.*\/login/)
  expect(taskRequests).toEqual([])
})

test('authenticated user visiting /login is redirected to /planner', async ({ page }) => {
  const creds = await createAndSignInTestUser(page)
  expect(creds).toBeTruthy()

  // After sign in, navigate to login
  await page.goto('/login')

  // Should redirect back to planner
  await expect(page).toHaveURL(/.*\/planner/)
})

test('authenticated user visiting /register is redirected to /planner', async ({ page }) => {
  const creds = await createAndSignInTestUser(page)
  expect(creds).toBeTruthy()

  // After sign in, navigate to register
  await page.goto('/register')

  // Should redirect back to planner
  await expect(page).toHaveURL(/.*\/planner/)
})

test('login page exposes forgot password entry point and rejects invalid credentials', async ({ page }) => {
  await setupHermeticNetwork(page)
  await page.route('**/auth/v1/token*', (route) => {
    route.fulfill({
      status: 400,
      contentType: 'application/json',
      body: JSON.stringify({ error: 'invalid_grant', error_description: 'Invalid login credentials' }),
    })
  })

  await page.goto('/login')
  await expect(page.locator('text=Forgot password?')).toBeVisible()

  await page.fill('input#email', 'wrong@example.com')
  await page.fill('input#password', 'wrongpass')
  await page.click('button[type="submit"]')

  await expect(page.locator('form').getByRole('alert')).toContainText('Invalid login credentials')
  await expect(page).toHaveURL(/.*\/login/)
})

test('register page validates password rules and signs in on valid signup', async ({ page }) => {
  await setupHermeticNetwork(page)
  await page.route('**/auth/v1/signup*', async (route) => {
    const postData = route.request().postDataJSON() as { email?: string } | null
    const email = postData?.email || 'newuser@example.com'
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        access_token: 'hermetic-signup-token',
        token_type: 'bearer',
        expires_in: 3600,
        refresh_token: 'hermetic-signup-refresh',
        user: {
          id: 'e2e-signup-user',
          aud: 'authenticated',
          role: 'authenticated',
          email,
          identities: [{ id: 'e2e-signup-identity', provider: 'email' }],
        },
        session: {
          access_token: 'hermetic-signup-token',
          token_type: 'bearer',
          expires_in: 3600,
          refresh_token: 'hermetic-signup-refresh',
          user: {
            id: 'e2e-signup-user',
            aud: 'authenticated',
            role: 'authenticated',
            email,
          },
        },
      }),
    })
  })

  await page.goto('/register')

  await page.fill('input#email', 'newuser@example.com')
  await page.fill('input#password', 'password123')
  await page.fill('input#confirmPassword', 'mismatch123')
  await page.click('button[type="submit"]')
  await expect(page.locator('form').getByRole('alert')).toContainText('Passwords do not match')

  await page.fill('input#password', '12345')
  await page.fill('input#confirmPassword', '12345')
  await page.click('button[type="submit"]')
  await expect(page.locator('form').getByRole('alert')).toContainText('Password must be at least 6 characters')

  await page.fill('input#password', 'password123')
  await page.fill('input#confirmPassword', 'password123')
  await page.click('button[type="submit"]')
  await expect(page).toHaveURL(/.*\/planner/)
})

test('forgot password validates email, surfaces errors, and shows generic success message', async ({ page }) => {
  await setupHermeticNetwork(page)
  let recoverMode: 'fail' | 'succeed' = 'fail'
  await page.route('**/auth/v1/recover*', (route) => {
    if (recoverMode === 'fail') {
      return route.fulfill({
        status: 429,
        contentType: 'application/json',
        body: JSON.stringify({
          error: 'over_email_send_rate_limit',
          error_description: 'Unable to send recovery email',
          msg: 'Unable to send recovery email',
        }),
      })
    }
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({}),
    })
  })

  await page.goto('/forgot-password')

  // Native HTML5 constraint blocks empty email submission
  const emailInput = page.locator('input#email')
  await page.click('button[type="submit"]')
  expect(await emailInput.evaluate((el: HTMLInputElement) => el.validity.valueMissing)).toBe(true)
  await expect(page).toHaveURL(/.*\/forgot-password/)

  // Native HTML5 constraint blocks malformed email format
  await emailInput.fill('not-an-email')
  await page.click('button[type="submit"]')
  expect(await emailInput.evaluate((el: HTMLInputElement) => el.validity.typeMismatch)).toBe(true)
  await expect(page).toHaveURL(/.*\/forgot-password/)

  // Server failure surfaces alert and stays on form
  const testEmail = `nonexistent-${Date.now()}@example.com`
  await emailInput.fill(testEmail)
  await page.click('button[type="submit"]')
  await expect(page.locator('form').getByRole('alert')).toContainText('Unable to send recovery email')
  await expect(page).toHaveURL(/.*\/forgot-password/)

  // Valid submission after recovery succeeds
  recoverMode = 'succeed'
  await page.click('button[type="submit"]')

  // Should show generic success message
  await expect(page.locator('text=Check your email')).toBeVisible()
  await expect(page.locator(`text=If an account exists for ${testEmail}`)).toBeVisible()
})

test('update password validates password confirmation and length', async ({ page }) => {
  const creds = await createAndSignInTestUser(page)
  expect(creds).toBeTruthy()

  await page.goto('/update-password')

  await page.fill('input#password', 'newpassword123')
  await page.fill('input#confirmPassword', 'different123')
  await page.click('button[type="submit"]')

  await expect(page.locator('form').getByRole('alert')).toContainText('Passwords do not match')

  await page.fill('input#password', '12345')
  await page.fill('input#confirmPassword', '12345')
  await page.click('button[type="submit"]')

  await expect(page.locator('form').getByRole('alert')).toContainText('Password must be at least 6 characters')
})

test('update password successfully updates and navigates to planner', async ({ page }) => {
  const creds = await createAndSignInTestUser(page)
  expect(creds).toBeTruthy()

  await page.goto('/update-password')

  await page.fill('input#password', 'newpassword123')
  await page.fill('input#confirmPassword', 'newpassword123')
  await page.click('button[type="submit"]')

  await expect(page.locator('text=Password updated successfully!')).toBeVisible()
  await expect(page).toHaveURL(/.*\/planner/)
})

test('update password handles expired recovery link and unauthenticated direct visits', async ({ page }) => {
  await setupHermeticNetwork(page)

  // Unauthenticated visit without recovery error redirects to /login
  await page.goto('/update-password')
  await expect(page).toHaveURL(/.*\/login/)

  // Navigate to update password unauthenticated with an error hash
  await page.goto('/update-password#error=unauthorized_client&error_description=Email+link+is+invalid+or+has+expired')

  await expect(page.locator('text=Invalid Link')).toBeVisible()
  await expect(page.locator('text=Email link is invalid or has expired')).toBeVisible()
})

test('unauthenticated user cannot access /settings', async ({ page }) => {
  await setupHermeticNetwork(page)
  await page.goto('/settings')
  await expect(page).toHaveURL(/.*\/login/)
})

test('authenticated user can access /settings and see their email', async ({ page }) => {
  const creds = await createAndSignInTestUser(page)
  expect(creds).toBeTruthy()

  await page.goto('/settings')
  await expect(page).toHaveURL(/.*\/settings/)
  await expect(page.locator(`text=${creds.email}`)).toBeVisible()
})

test('settings validates email input', async ({ page }) => {
  const creds = await createAndSignInTestUser(page)
  expect(creds).toBeTruthy()

  await page.goto('/settings')

  // Same email
  await page.fill('input#email', creds.email)
  await page.click('button:has-text("Update Email")')
  await expect(page.locator('text=Please enter a new email address')).toBeVisible()
})

test('settings validates password confirmation', async ({ page }) => {
  const creds = await createAndSignInTestUser(page)
  expect(creds).toBeTruthy()

  await page.goto('/settings')

  await page.fill('input#newPassword', 'newpassword123')
  await page.fill('input#confirmPassword', 'different123')
  await page.click('button:has-text("Update Password")')

  await expect(page.locator('text=Passwords do not match')).toBeVisible()
})

test('settings updates email successfully', async ({ page }) => {
  const creds = await createAndSignInTestUser(page)
  expect(creds).toBeTruthy()

  await page.goto('/settings')

  await page.fill('input#email', `new-${creds.email}`)
  await page.click('button:has-text("Update Email")')

  // Supabase mock might return success
  await expect(page.locator('text=Check your new email address to confirm the change')).toBeVisible()
})

test('settings updates password successfully and clears fields', async ({ page }) => {
  const creds = await createAndSignInTestUser(page)
  expect(creds).toBeTruthy()

  await page.goto('/settings')

  await page.fill('input#newPassword', 'newpassword123')
  await page.fill('input#confirmPassword', 'newpassword123')
  await page.click('button:has-text("Update Password")')

  await expect(page.locator('text=Password updated successfully!')).toBeVisible()

  // Check if fields are cleared
  await expect(page.locator('input#newPassword')).toHaveValue('')
  await expect(page.locator('input#confirmPassword')).toHaveValue('')
})

test('settings displays danger zone and requires explicit confirmation for deletion', async ({ page }) => {
  const creds = await createAndSignInTestUser(page)
  expect(creds).toBeTruthy()

  await page.goto('/settings')

  await expect(page.locator('text=Danger Zone')).toBeVisible()
  await page.click('button:has-text("Delete Account")')

  await expect(page.locator('text=Are you sure you want to permanently delete your account?')).toBeVisible()

  // Cancel leaves it unchanged
  await page.click('button:has-text("Cancel")')
  await expect(page.locator('text=Are you sure you want to permanently delete your account?')).not.toBeVisible()
})

test('failed deletion does not falsely show success', async ({ page }) => {
  const creds = await createAndSignInTestUser(page)
  expect(creds).toBeTruthy()

  // Mock the edge function to fail
  await page.route('**/functions/v1/delete-account', route => {
    route.fulfill({
      status: 400,
      contentType: 'application/json',
      body: JSON.stringify({ error: 'Failed to delete account' })
    })
  })

  await page.goto('/settings')

  await page.click('button:has-text("Delete Account")')
  await page.click('button:has-text("Delete my account")')

  await expect(page.locator('text=Failed to delete account')).toBeVisible()
  await expect(page).toHaveURL(/.*\/settings/) // stays on settings
})

test('successful deletion produces logged-out state and clears user-scoped storage', async ({ page }) => {
  const creds = await createAndSignInTestUser(page)
  expect(creds).toBeTruthy()

  // Seed user-scoped localStorage data to confirm cleanup
  await page.evaluate((uid) => {
    localStorage.setItem(`wkly_offline_queue_${uid}`, JSON.stringify([{ id: 'stale' }]))
  }, creds.userId)

  // Mock the edge function to succeed
  await page.route('**/functions/v1/delete-account', route => {
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true })
    })
  })

  await page.goto('/settings')

  await page.click('button:has-text("Delete Account")')
  await page.click('button:has-text("Delete my account")')

  await expect(page.locator('text=Account successfully deleted')).toBeVisible()
  await expect(page).toHaveURL(/.*\/login/)

  const remainingSensitiveKeys = await page.evaluate((uid) => {
    return Object.keys(localStorage).filter(
      (key) => key.includes(uid) || (key.startsWith('sb-') && key.endsWith('-auth-token')),
    )
  }, creds.userId)
  expect(remainingSensitiveKeys).toEqual([])

  // Navigating to /planner afterwards must stay logged out and redirect back to /login
  await page.goto('/planner')
  await expect(page).toHaveURL(/.*\/login/)
})
