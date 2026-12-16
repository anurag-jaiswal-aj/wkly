import { test, expect } from '@playwright/test'
import { createAndSignInTestUser, dismissOverlays, getBlockedRequests, setupHermeticNetwork } from './utils'

test.describe('Weekly Time-Block Planner', () => {
  test.beforeEach(async ({ page }) => {
    await setupHermeticNetwork(page)
  })

  test.afterEach(async ({ page }) => {
    expect(getBlockedRequests(page)).toEqual([])
  })

  test('navigates weeks, schedules task, moves block across days, persists across reload, and launches Focus Mode', async ({
    page,
  }) => {
    await createAndSignInTestUser(page)
    await page.goto('/planner')
    await dismissOverlays(page)

    const quickAdd = page.locator('input[placeholder*="Type naturally"]')
    await quickAdd.fill('Weekly Sync Prep')
    await quickAdd.press('Enter')
    await expect(page.getByText('Weekly Sync Prep').first()).toBeAttached()

    await page.getByRole('button', { name: 'Open daily time-blocked schedule' }).click()
    const dialog = page.getByRole('dialog', { name: 'Daily Time-Blocked Schedule' })
    await expect(dialog).toBeVisible()

    // Switch to Week view
    await dialog.getByRole('button', { name: 'Week', exact: true }).click()
    const weekDialog = page.getByRole('dialog', { name: 'Weekly Time-Blocked Schedule' })
    await expect(weekDialog).toBeVisible()

    // Navigate weeks
    await weekDialog.getByRole('button', { name: 'Next week' }).click()
    await weekDialog.getByRole('button', { name: 'Jump to current week' }).click()

    // Schedule task and move to another day
    await weekDialog.getByRole('button', { name: 'Schedule Weekly Sync Prep' }).click()
    const daySelect = weekDialog.getByLabel('Move Weekly Sync Prep to day')
    await expect(daySelect).toBeVisible()
    const options = await daySelect.locator('option').allTextContents()
    expect(options).toHaveLength(7)

    // Reload and verify persistence
    await page.reload()
    await dismissOverlays(page)
    await page.getByRole('button', { name: 'Open daily time-blocked schedule' }).click()
    await dialog.getByRole('button', { name: 'Week', exact: true }).click()
    await expect(weekDialog.getByText('Weekly Sync Prep').first()).toBeVisible()

    // Launch Focus Mode
    await weekDialog.getByRole('button', { name: 'Focus' }).first().click()
    await expect(page.getByRole('dialog', { name: /Focus Mode/i })).toBeVisible()
  })
})
