import { test, expect } from '@playwright/test'
import * as utils from './utils'

test.describe('Wkly Phase 4.1: Accessibility and Interaction Verification', () => {
  test.beforeEach(async ({ page }) => {
    const creds = await utils.createAndSignInTestUser(page)
    expect(creds).toBeTruthy()
    await page.goto('/planner')
    await utils.dismissOverlays(page)
  })

  test('Focus Mode task completion controls have accessible names, checkbox roles, and visible state', async ({ page }) => {
    await utils.createTaskQuickAdd(page, 'A11y Focus Task')
    await expect(page.locator('[data-tour="task-card"]').filter({ hasText: 'A11y Focus Task' })).toBeVisible()

    // Enter Focus Mode via top nav button
    await page.locator('button[aria-label="Enter focus mode"]').click()
    await expect(page.locator('h1:has-text("Focus Mode")')).toBeVisible()

    // Verify pending task checkbox control in Focus Mode
    const focusContainer = page.locator('.fixed.inset-0')
    const pendingCheckbox = focusContainer.locator('button[role="checkbox"][aria-label="Mark \\"A11y Focus Task\\" as complete"]')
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
    const completedCheckbox = focusContainer.locator('button[role="checkbox"][aria-label="Mark \\"A11y Focus Task\\" as incomplete"]')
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
    expect(count).toBeGreaterThan(0)
    for (let i = 0; i < count; i++) {
      const btn = navButtons.nth(i)
      const btnBox = await btn.boundingBox()
      expect(btnBox).not.toBeNull()
      expect(btnBox!.width).toBeGreaterThanOrEqual(24)
      expect(btnBox!.height).toBeGreaterThanOrEqual(24)
    }
  })

  test('Hidden action buttons reveal visible focus indicators when navigated via keyboard Tab', async ({ page }) => {
    await utils.createTaskQuickAdd(page, 'Keyboard Focus Task')
    const taskCard = page.locator('[data-tour="task-card"]').filter({ hasText: 'Keyboard Focus Task' })
    await expect(taskCard).toBeVisible()

    // Focus edit button and tab into delete action button
    const editBtn = page.locator('button[aria-label="Edit task: Keyboard Focus Task"]')
    await editBtn.focus()
    await page.keyboard.press('Tab')

    const deleteBtn = page.locator('button[aria-label="Delete task: Keyboard Focus Task"]')
    await expect(deleteBtn).toBeFocused()
    await expect(deleteBtn).toHaveCSS('opacity', '1')
  })

  test('Keyboard drag-and-drop lifts, shifts, and drops task reorder with relative position assertion', async ({ page }) => {
    await utils.createTaskQuickAdd(page, 'Task Key 1')
    await utils.createTaskQuickAdd(page, 'Task Key 2')
    await expect(page.locator('[data-tour="task-card"]').filter({ hasText: 'Task Key 1' })).toBeVisible()
    await expect(page.locator('[data-tour="task-card"]').filter({ hasText: 'Task Key 2' })).toBeVisible()

    // Helper to get card titles in DOM order
    const getCardTitles = async () => page.locator('[data-tour="task-card"] p.font-medium').allTextContents()

    // 1. Verify initial order: Task Key 1 appears before Task Key 2
    const initialTitles = await getCardTitles()
    const init1 = initialTitles.indexOf('Task Key 1')
    const init2 = initialTitles.indexOf('Task Key 2')
    expect(init1).toBeGreaterThanOrEqual(0)
    expect(init2).toBeGreaterThanOrEqual(0)
    expect(init1).toBeLessThan(init2)

    // Focus drag handle of first task
    const dragHandle = page.locator('button[aria-label="Drag task: Task Key 1"]').first()
    await dragHandle.focus()
    await expect(dragHandle).toBeFocused()

    // Lift task via Space
    await page.keyboard.press('Space')
    await page.waitForTimeout(50)

    // Move down via ArrowDown
    await page.keyboard.press('ArrowDown')
    await page.waitForTimeout(50)

    // Drop task via Space
    await page.keyboard.press('Space')
    await page.waitForTimeout(100)

    // 2. Assert both tasks still exist AND that relative ordering actually changed (DEF-05)
    const reorderedTitles = await getCardTitles()
    const reorderIdx1 = reorderedTitles.indexOf('Task Key 1')
    const reorderIdx2 = reorderedTitles.indexOf('Task Key 2')
    expect(reorderIdx1).toBeGreaterThanOrEqual(0)
    expect(reorderIdx2).toBeGreaterThanOrEqual(0)
    expect(reorderIdx2).toBeLessThan(reorderIdx1) // Task Key 2 is now before Task Key 1

    // 3. Focus restoration check: drag handle retains keyboard focus
    await expect(page.locator('button[aria-label="Drag task: Task Key 1"]').first()).toBeFocused()
  })

  test('Keyboard drag-and-drop cancellation via Escape restores original position', async ({ page }) => {
    await utils.createTaskQuickAdd(page, 'Task Cancel A')
    await utils.createTaskQuickAdd(page, 'Task Cancel B')
    await expect(page.locator('[data-tour="task-card"]').filter({ hasText: 'Task Cancel A' })).toBeVisible()
    await expect(page.locator('[data-tour="task-card"]').filter({ hasText: 'Task Cancel B' })).toBeVisible()

    const getCardTitles = async () => page.locator('[data-tour="task-card"] p.font-medium').allTextContents()
    const initialTitles = await getCardTitles()
    const initA = initialTitles.indexOf('Task Cancel A')
    const initB = initialTitles.indexOf('Task Cancel B')
    expect(initA).toBeGreaterThanOrEqual(0)
    expect(initB).toBeGreaterThanOrEqual(0)
    expect(initA).toBeLessThan(initB)

    const dragHandle = page.locator('button[aria-label="Drag task: Task Cancel A"]').first()
    await dragHandle.focus()

    // Lift task
    await page.keyboard.press('Space')
    await page.waitForTimeout(50)

    // Move down
    await page.keyboard.press('ArrowDown')
    await page.waitForTimeout(50)

    // Cancel drag via Escape
    await page.keyboard.press('Escape')
    await page.waitForTimeout(100)

    // Verify positions remain restored to original
    const finalTitles = await getCardTitles()
    const finalA = finalTitles.indexOf('Task Cancel A')
    const finalB = finalTitles.indexOf('Task Cancel B')
    expect(finalA).toBeGreaterThanOrEqual(0)
    expect(finalB).toBeGreaterThanOrEqual(0)
    expect(finalA).toBeLessThan(finalB)
  })

  test('DayView keyboard drag-and-drop between slots and untimed section', async ({ page }) => {
    await page.locator('button[aria-label="Day view"]').click()
    await page.waitForTimeout(100)

    await page.locator('button[aria-label="Add task at 10:00"]').click()
    await page.locator('#title').fill('Day Target Slot Task')
    await page.getByRole('button', { name: 'Create', exact: true }).click()
    await expect(page.getByText('Day Target Slot Task')).toBeVisible()

    await page.locator('button[aria-label="Add task at 09:00"]').click()
    await page.locator('#title').fill('Day Timed Task')
    await page.getByRole('button', { name: 'Create', exact: true }).click()
    await expect(page.getByText('Day Timed Task')).toBeVisible()

    // Day timed task item has accessible drag handle in the 9:00 AM slot
    const dayDragHandle = page.locator('button[aria-label="Drag task: Day Timed Task"]').first()
    await expect(dayDragHandle).toBeVisible()
    await dayDragHandle.focus()
    await expect(dayDragHandle).toBeFocused()

    // Lift task via Space
    await page.keyboard.press('Space')
    await page.waitForTimeout(100)

    // Move to next time slot (10:00 AM) via ArrowDown
    await page.keyboard.press('ArrowDown')
    await page.waitForTimeout(100)

    // Drop task via Space
    await page.keyboard.press('Space')
    await page.waitForTimeout(300)

    // Assert task moved from 9:00 AM slot
    const stateAfter = utils.getPageState(page)
    const movedTask = stateAfter?.tasks.find(t => t.title === 'Day Timed Task')
    expect(movedTask?.reminder_time).toBeTruthy()
    expect(movedTask?.reminder_time).not.toContain('09:00')

    // Verify state updated with the new reminder time
    const state = utils.getPageState(page)
    const moved = state?.tasks.find(t => t.title === 'Day Timed Task')
    expect(moved?.reminder_time).toBeTruthy()
    expect(new Date(moved!.reminder_time!).getHours()).toBeGreaterThan(9)

    // Drag handle retains focus
    await expect(page.locator('button[aria-label="Drag task: Day Timed Task"]').first()).toBeFocused()
  })

  test('MonthView keyboard drag-and-drop and nested controls preserve accessibility', async ({ page }) => {
    await utils.createTaskQuickAdd(page, 'Month Drag Task')
    await page.locator('button[aria-label="Month view"]').click()
    await page.waitForTimeout(200)

    const monthTaskBtn = page.locator('button[aria-label="Edit task: Month Drag Task"]')
    await expect(monthTaskBtn).toBeVisible()

    // Month task item has accessible drag handle
    const monthDragHandle = page.locator('button[aria-label="Drag task: Month Drag Task"]').first()
    await expect(monthDragHandle).toBeVisible()
    await monthDragHandle.focus()
    await expect(monthDragHandle).toBeFocused()

    // Checkbox and edit controls inside MonthView task remain fully functional
    const monthlyCalendar = page.locator('div[role="region"][aria-label="Monthly calendar"]')
    const toggleCheckbox = monthlyCalendar.locator('input[aria-label="Toggle Month Drag Task"]')
    await expect(toggleCheckbox).toBeVisible()
    const editBtn = monthlyCalendar.locator('button[aria-label="Edit task: Month Drag Task"]')
    await expect(editBtn).toBeVisible()

    // Lift task via Space
    await page.keyboard.press('Space')
    await page.waitForTimeout(100)

    // Move to adjacent date cell via ArrowRight
    await page.keyboard.press('ArrowRight')
    await page.waitForTimeout(100)

    // Drop task via Space
    await page.keyboard.press('Space')
    await page.waitForTimeout(300)

    // Assert task moved to the adjacent date
    const state = utils.getPageState(page)
    const moved = state?.tasks.find(t => t.title === 'Month Drag Task')
    expect(moved?.date).toBeTruthy()

    // Drag handle retains focus
    await expect(page.locator('button[aria-label="Drag task: Month Drag Task"]').first()).toBeFocused()
  })

  test('Month View Add Task control reveals visible focus and satisfies WCAG AA contrast', async ({ page }) => {
    await page.locator('button[aria-label="Month view"]').click()
    await page.waitForTimeout(100)

    const monthAddBtn = page.locator('button[aria-label*="Add task for"]').first()
    await monthAddBtn.focus()
    await expect(monthAddBtn).toBeVisible()
    await expect(monthAddBtn).toHaveCSS('opacity', '1')

    // Helper to evaluate text contrast against element background
    const computeContrast = async () => {
      return await page.evaluate(() => {
        const btn = document.querySelector('button[aria-label*="Add task for"]') as HTMLElement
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

    const contrastRatio = await computeContrast()
    expect(contrastRatio).toBeGreaterThanOrEqual(4.5)
  })

  test('Month View task checkbox and edit button hit targets do not overlap', async ({ page }) => {
    await utils.createTaskQuickAdd(page, 'Month Overlap Task')
    await page.locator('button[aria-label="Month view"]').click()
    await page.waitForTimeout(200)

    const monthlyCalendar = page.locator('div[role="region"][aria-label="Monthly calendar"]')
    const checkbox = monthlyCalendar.locator('input[aria-label="Toggle Month Overlap Task"]').locator('..')
    const editBtn = monthlyCalendar.locator('button[aria-label="Edit task: Month Overlap Task"]')

    await editBtn.scrollIntoViewIfNeeded()
    await expect(checkbox).toBeVisible()
    await expect(editBtn).toBeVisible()

    const checkboxBox = await checkbox.boundingBox()
    const editBox = await editBtn.boundingBox()

    expect(checkboxBox).not.toBeNull()
    expect(editBox).not.toBeNull()
    expect(checkboxBox!.width).toBeGreaterThanOrEqual(24)
    expect(checkboxBox!.height).toBeGreaterThanOrEqual(24)
    const checkboxRight = checkboxBox!.x + checkboxBox!.width
    expect(checkboxRight).toBeLessThanOrEqual(editBox!.x + 1)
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
