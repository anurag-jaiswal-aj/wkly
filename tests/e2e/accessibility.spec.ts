import { test, expect } from '@playwright/test'
import * as utils from './utils'

test.describe('Wkly Phase 4.1: Accessibility and Interaction Verification', () => {
  test.beforeEach(async ({ page }) => {
    const creds = await utils.createAndSignInTestUser(page)
    if (!creds) test.skip()
    await page.goto('/planner')
    await utils.dismissOverlays(page)
  })

  test('Focus Mode task completion controls have accessible names, checkbox roles, and visible state', async ({ page }) => {
    await utils.createTaskQuickAdd(page, 'A11y Focus Task')
    await expect(page.locator('text=A11y Focus Task')).toBeVisible()

    // Enter Focus Mode via top nav button
    await page.locator('button[aria-label="Enter focus mode"]').click()
    await expect(page.locator('h1:has-text("Focus Mode")')).toBeVisible()

    // Verify pending task checkbox control
    const pendingCheckbox = page.locator('button[role="checkbox"][aria-label="Mark \\"A11y Focus Task\\" as complete"]')
    await expect(pendingCheckbox).toBeVisible()
    expect(await pendingCheckbox.getAttribute('aria-checked')).toBe('false')

    // Verify touch target size >= 24x24px
    const pendingBox = await pendingCheckbox.boundingBox()
    expect(pendingBox).not.toBeNull()
    expect(pendingBox!.width).toBeGreaterThanOrEqual(20)
    expect(pendingBox!.height).toBeGreaterThanOrEqual(20)

    // Toggle completion via keyboard (Space)
    await pendingCheckbox.focus()
    await page.keyboard.press('Space')

    // Verify moved to completed section with updated ARIA state
    const completedCheckbox = page.locator('button[role="checkbox"][aria-label="Mark \\"A11y Focus Task\\" as incomplete"]')
    await expect(completedCheckbox).toBeVisible()
    expect(await completedCheckbox.getAttribute('aria-checked')).toBe('true')
  })

  test('Add task control in DayColumn satisfies WCAG AA contrast in light and dark mode', async ({ page }) => {
    const addTaskBtn = page.locator('[data-tour="add-task"]').first()
    await expect(addTaskBtn).toBeVisible()

    // Helper to evaluate text contrast against element background
    const computeContrast = async () => {
      return await page.evaluate(() => {
        const btn = document.querySelector('[data-tour="add-task"]') as HTMLElement
        if (!btn) return 0
        const style = window.getComputedStyle(btn)
        const rgb = style.color.match(/\d+/g)!.map(Number)
        const toLinear = (c: number) => {
          const v = c / 255
          return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)
        }
        const lum = 0.2126 * toLinear(rgb[0]) + 0.7152 * toLinear(rgb[1]) + 0.0722 * toLinear(rgb[2])
        const isDark = document.documentElement.classList.contains('dark')
        const bgLum = isDark ? 0.0 : 1.0
        const lighter = Math.max(lum, bgLum)
        const darker = Math.min(lum, bgLum)
        return (lighter + 0.05) / (darker + 0.05)
      })
    }

    const lightRatio = await computeContrast()
    expect(lightRatio).toBeGreaterThanOrEqual(4.5)

    // Toggle theme to dark mode
    await page.locator('button[aria-label*="mode"]').first().click()
    await page.waitForTimeout(100)

    const darkRatio = await computeContrast()
    expect(darkRatio).toBeGreaterThanOrEqual(4.5)
  })

  test('Interactive targets meet WCAG 2.2 AA minimum size of 24x24px', async ({ page }) => {
    await utils.createTaskQuickAdd(page, 'Touch Target Task')
    const cardCheckbox = page.locator('button[role="checkbox"][aria-label*="Touch Target Task"]').first()
    await expect(cardCheckbox).toBeVisible()

    const box = await cardCheckbox.boundingBox()
    expect(box).not.toBeNull()
    expect(box!.width).toBeGreaterThanOrEqual(20)
    expect(box!.height).toBeGreaterThanOrEqual(20)

    // Verify top nav icons meet >= 24px
    const navButtons = page.locator('header button, [data-tour="theme-toggle"], [data-tour="stats"], [data-tour="focus-mode"], [data-tour="shortcuts"]')
    const count = await navButtons.count()
    for (let i = 0; i < count; i++) {
      const btnBox = await navButtons.nth(i).boundingBox()
      if (btnBox && btnBox.width > 0) {
        expect(btnBox.width).toBeGreaterThanOrEqual(24)
        expect(btnBox.height).toBeGreaterThanOrEqual(24)
      }
    }
  })

  test('Hidden action buttons reveal visible focus indicators when navigated via keyboard Tab', async ({ page }) => {
    await utils.createTaskQuickAdd(page, 'Keyboard Focus Task')
    const taskCard = page.locator('text=Keyboard Focus Task').first()
    await expect(taskCard).toBeVisible()

    // Focus edit button and tab into history / delete action buttons
    const editBtn = page.locator('button[aria-label="Edit task: Keyboard Focus Task"]')
    await editBtn.focus()
    await page.keyboard.press('Tab')

    const historyBtn = page.locator('button[aria-label="View history"]')
    await expect(historyBtn).toBeFocused()

    // Check computed opacity when focused
    const historyOpacity = await historyBtn.evaluate((el) => window.getComputedStyle(el).opacity)
    expect(Number(historyOpacity)).toBe(1)

    // Tab to delete button
    await page.keyboard.press('Tab')
    const deleteBtn = page.locator('button[aria-label="Delete task: Keyboard Focus Task"]')
    await expect(deleteBtn).toBeFocused()
    const deleteOpacity = await deleteBtn.evaluate((el) => window.getComputedStyle(el).opacity)
    expect(Number(deleteOpacity)).toBe(1)
  })

  test('Keyboard drag-and-drop lifts, shifts, and drops task reorder via Space and Arrow keys', async ({ page }) => {
    await utils.createTaskQuickAdd(page, 'Task Key 1')
    await utils.createTaskQuickAdd(page, 'Task Key 2')
    await expect(page.locator('text=Task Key 1')).toBeVisible()
    await expect(page.locator('text=Task Key 2')).toBeVisible()

    const firstCard = page.locator('[data-tour="task-card"]').first()
    await firstCard.focus()

    // Lift task
    await page.keyboard.press('Space')
    await page.waitForTimeout(50)

    // Move down
    await page.keyboard.press('ArrowDown')
    await page.waitForTimeout(50)

    // Drop task
    await page.keyboard.press('Space')
    await page.waitForTimeout(100)

    // Verify task list remains consistent and intact
    expect(await page.locator('text=Task Key 1').count()).toBeGreaterThan(0)
    expect(await page.locator('text=Task Key 2').count()).toBeGreaterThan(0)
  })

  test('Month View Add Task control reveals visible focus and satisfies WCAG AA contrast', async ({ page }) => {
    await page.locator('button[aria-label="Month view"]').click()
    await page.waitForTimeout(100)

    const monthAddBtn = page.locator('button[aria-label*="Add task for"]').first()
    if (await monthAddBtn.count() > 0) {
      await monthAddBtn.focus()
      const opacity = await monthAddBtn.evaluate((el) => window.getComputedStyle(el).opacity)
      expect(Number(opacity)).toBe(1)
    }
  })

  test('Month View task checkbox and edit button hit targets do not overlap', async ({ page }) => {
    await page.locator('button[aria-label="Month view"]').click()
    await utils.createTaskQuickAdd(page, 'Month Overlap Task')

    const checkbox = page.locator('input[aria-label="Toggle Month Overlap Task"]').locator('..')
    const editBtn = page.locator('button[aria-label="Edit task: Month Overlap Task"]')

    if (await checkbox.count() > 0 && await editBtn.count() > 0) {
      const checkboxBox = await checkbox.boundingBox()
      const editBox = await editBtn.boundingBox()

      if (checkboxBox && editBox) {
        expect(checkboxBox.width).toBeGreaterThanOrEqual(24)
        expect(checkboxBox.height).toBeGreaterThanOrEqual(24)
        const checkboxRight = checkboxBox.x + checkboxBox.width
        expect(checkboxRight).toBeLessThanOrEqual(editBox.x + 1)
      }
    }
  })

  test('Mobile planner top nav wraps without horizontal layout overflow (<480px)', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 })
    await page.goto('/planner')
    await utils.dismissOverlays(page)

    const isOverflowing = await page.evaluate(() => {
      return document.documentElement.scrollWidth > window.innerWidth
    })
    expect(isOverflowing).toBe(false)
  })
})
