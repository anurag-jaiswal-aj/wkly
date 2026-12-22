import { test, expect } from '@playwright/test'
import { createAndSignInTestUser, dismissOverlays, getBlockedRequests, setupHermeticNetwork } from './utils'

test.describe('Time-Blocked Daily Planner', () => {
  test.beforeEach(async ({ page }) => {
    await setupHermeticNetwork(page)
  })

  test.afterEach(async ({ page }) => {
    expect(getBlockedRequests(page)).toEqual([])
  })

  test('schedules tasks, detects overlaps, reschedules, launches Focus Mode, and persists across reload', async ({
    page,
  }) => {
    await createAndSignInTestUser(page)
    await page.goto('/planner')
    await dismissOverlays(page)

    // Create two tasks via QuickAdd
    const quickAdd = page.locator('input[placeholder*="Type naturally"]')
    await quickAdd.fill('Write M127 spec')
    await quickAdd.press('Enter')
    await expect(quickAdd).toHaveValue('')
    await expect(page.getByText('Write M127 spec').first()).toBeVisible()
    await quickAdd.fill('Review PR')
    await quickAdd.press('Enter')
    await expect(quickAdd).toHaveValue('')
    await expect(page.getByText('Review PR').first()).toBeVisible()

    // Open Daily Time-Blocked Schedule
    await page.getByRole('button', { name: 'Open daily time-blocked schedule' }).click()
    const dialog = page.getByRole('dialog', { name: 'Daily Time-Blocked Schedule' })
    await expect(dialog).toBeVisible()

    // Schedule both tasks at 09:00 -> overlap detected
    await dialog.getByRole('button', { name: 'Schedule Write M127 spec' }).click()
    await dialog.getByRole('button', { name: 'Schedule Review PR' }).click()
    await expect(dialog.getByText('Overlap').first()).toBeVisible()

    // Reschedule Review PR to 11:00 -> overlap clears
    await dialog.getByLabel('Start time for Review PR').fill('11:00')
    await expect(dialog.getByText('Overlap')).toHaveCount(0)

    // Reload and verify schedule persists
    await page.reload()
    await dismissOverlays(page)
    await page.getByRole('button', { name: 'Open daily time-blocked schedule' }).click()
    await expect(dialog.getByText('Scheduled Blocks (2)')).toBeVisible()

    // Launch Focus Mode from scheduled block
    await dialog.getByRole('button', { name: 'Focus' }).first().click()
    await expect(page.getByRole('dialog', { name: /Focus Mode/i })).toBeVisible()
  })
})
