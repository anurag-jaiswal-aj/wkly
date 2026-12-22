import { test, expect } from '@playwright/test'
import { createAndSignInTestUser, dismissOverlays, getBlockedRequests, setupHermeticNetwork } from './utils'

test.describe('Calendar Experience (M129)', () => {
  test.beforeEach(async ({ page }) => {
    await setupHermeticNetwork(page)
  })

  test.afterEach(async ({ page }) => {
    expect(getBlockedRequests(page)).toEqual([])
  })

  test('daily/weekly navigation, scheduling, editing, conflict resolution, Focus Mode, mobile, and reload persistence', async ({ page }) => {
    await createAndSignInTestUser(page)
    await dismissOverlays(page)

    // Create two tasks to schedule
    const quickInput = page.locator('input[placeholder*="Type naturally"]')
    await quickInput.fill('Calendar Task Alpha')
    await quickInput.press('Enter')
    await expect(quickInput).toHaveValue('')
    await expect(page.getByText('Calendar Task Alpha').first()).toBeVisible({ timeout: 5000 })

    await quickInput.fill('Calendar Task Beta')
    await quickInput.press('Enter')
    await expect(quickInput).toHaveValue('')
    await expect(page.getByText('Calendar Task Beta').first()).toBeVisible({ timeout: 5000 })

    // Open Time-Blocked Schedule
    await page.getByRole('button', { name: /open daily time-blocked schedule/i }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()
    await expect(dialog.getByRole('heading', { name: 'Daily Time-Blocked Schedule' })).toBeVisible()

    // 1. Schedule first unscheduled task
    await dialog.getByRole('button', { name: 'Schedule Calendar Task Alpha' }).click()
    await expect(dialog.getByText('Scheduled Blocks (1)')).toBeVisible()

    // 2. Edit start time & duration
    const startInput = dialog.getByLabel('Start time for Calendar Task Alpha')
    await startInput.fill('10:00')
    const durationSelect = dialog.getByLabel('Duration for Calendar Task Alpha')
    await durationSelect.selectOption('60')
    await expect(dialog.getByText('10:00 – 11:00 (60m)')).toBeVisible()

    // 3. Schedule second task at 10:00 to trigger Overlap, then resolve it explicitly
    await dialog.locator('#new-block-start').fill('10:00')
    await dialog.getByRole('button', { name: 'Schedule Calendar Task Beta' }).click()
    await expect(dialog.getByText('Overlap', { exact: true }).first()).toBeVisible()
    await dialog.getByRole('button', { name: 'Next free slot' }).first().click()
    await expect(dialog.getByText('Overlap', { exact: true })).toHaveCount(0)

    // 4. Day navigation (Next -> Prev -> Today)
    await dialog.getByRole('button', { name: 'Next day' }).click()
    await expect(dialog.getByText('Scheduled Blocks (0)')).toBeVisible()
    await dialog.getByRole('button', { name: 'Jump to today' }).click()
    await expect(dialog.getByText('Scheduled Blocks (2)')).toBeVisible()

    // 5. Switch to Week view, navigate weeks, and move a block across days
    await dialog.getByRole('button', { name: 'Week', exact: true }).click()
    await expect(dialog.getByRole('heading', { name: 'Weekly Time-Blocked Schedule' })).toBeVisible()

    await dialog.getByRole('button', { name: 'Next week' }).click()
    await dialog.getByRole('button', { name: 'Jump to current week' }).click()

    const moveSelect = dialog.getByLabel('Move Calendar Task Alpha to day')
    const options = await moveSelect.locator('option').allTextContents()
    expect(options.length).toBe(7)
    const currentVal = await moveSelect.inputValue()
    const targetOption = await moveSelect.locator('option').evaluateAll((opts, cur) => {
      const found = opts.find((o) => (o as HTMLOptionElement).value !== cur)
      return found ? (found as HTMLOptionElement).value : cur
    }, currentVal)
    await moveSelect.selectOption(targetOption)

    // 6. Start Focus Mode from a scheduled block
    await dialog.getByRole('button', { name: 'Focus on Calendar Task Beta' }).click()
    await expect(page.getByRole('heading', { name: 'Daily Time-Blocked Schedule' })).toBeHidden()
    await expect(page.getByRole('button', { name: /exit focus/i })).toBeVisible()

    // 7. Reload persistence
    await page.reload()
    await dismissOverlays(page)
    await page.getByRole('button', { name: /open daily time-blocked schedule/i }).click()
    const reloadedDialog = page.getByRole('dialog')
    await expect(reloadedDialog).toBeVisible()
    await reloadedDialog.getByRole('button', { name: 'Week', exact: true }).click()
    await expect(reloadedDialog.getByText('Calendar Task Alpha').first()).toBeVisible()
    await expect(reloadedDialog.getByText('Calendar Task Beta').first()).toBeVisible()
  })

  test('mobile viewport calendar interaction', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await createAndSignInTestUser(page)
    await dismissOverlays(page)

    const quickInput = page.locator('input[placeholder*="Type naturally"]')
    await quickInput.fill('Mobile Calendar Task')
    await quickInput.press('Enter')
    await expect(page.getByText('Mobile Calendar Task').first()).toBeVisible({ timeout: 5000 })

    await page.getByRole('button', { name: /open daily time-blocked schedule/i }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()
    await dialog.getByRole('button', { name: 'Schedule Mobile Calendar Task' }).click()
    await expect(dialog.getByText('Scheduled Blocks (1)')).toBeVisible()

    await dialog.getByRole('button', { name: 'Week', exact: true }).click()
    await expect(dialog.getByRole('heading', { name: 'Weekly Time-Blocked Schedule' })).toBeVisible()
  })
})
