import { test, expect } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'

function getStorageKey(): string {
  const envPath = path.resolve(process.cwd(), '.env')
  let url = process.env.VITE_SUPABASE_URL || ''
  if (!url && fs.existsSync(envPath)) {
    const m = fs.readFileSync(envPath, 'utf8').match(/^VITE_SUPABASE_URL=(.+)$/m)
    if (m) url = m[1].trim()
  }
  try {
    return `sb-${new URL(url).hostname.split('.')[0]}-auth-token`
  } catch {
    return 'sb-placeholder-auth-token'
  }
}

test.describe('Demo Auth & Stale Session Recovery (M129.5)', () => {
  test('stale Supabase session does not block Local Demo Mode or clear unrelated storage', async ({ page }) => {
    const isPreviewOrCi = Boolean(process.env.CI) || process.env.E2E_SERVER_MODE === 'preview'
    test.skip(isPreviewOrCi, 'Local Demo Mode is dev-only and disabled in production/preview builds')

    const storageKey = getStorageKey()

    await page.route('**/*', (route) => {
      const url = route.request().url()
      if (url.startsWith('http://localhost:') || url.startsWith('http://127.0.0.1:') || url.startsWith('data:') || url.startsWith('blob:')) {
        return route.continue()
      }
      return route.abort('failed')
    })

    await page.goto('/')
    await page.evaluate((key) => {
      window.localStorage.setItem(
        key,
        JSON.stringify({
          access_token: 'expired.access.token',
          refresh_token: 'stale-refresh-token',
          expires_at: 1000,
          expires_in: 3600,
          token_type: 'bearer',
          user: { id: 'stale-user', email: 'stale@example.com' },
        })
      )
      window.localStorage.setItem('wkly_unrelated_pref', 'keep-me')
    }, storageKey)

    await page.goto('/login')
    await expect(page.getByText('Failed to fetch')).toHaveCount(0)

    await page.getByRole('button', { name: /autofill demo credentials/i }).click()
    await page.getByRole('button', { name: /sign in/i }).click()
    await page.waitForURL('**/planner')

    const preserved = await page.evaluate(() => window.localStorage.getItem('wkly_unrelated_pref'))
    expect(preserved).toBe('keep-me')

    const clearedToken = await page.evaluate((key) => window.localStorage.getItem(key), storageKey)
    expect(clearedToken).toBeNull()
  })
})
