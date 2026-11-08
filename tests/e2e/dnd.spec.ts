import { test, expect } from '@playwright/test'

test.describe('Drag and drop', () => {
  test('reorders two tasks', async ({ page }) => {
    const utils = await import('./utils')
    const creds = await utils.createAndSignInTestUser(page)
    if (!creds) test.skip()

    await page.goto('/planner')
    await utils.dismissOverlays(page)

    // Create or seed tasks
    let createdA = false
    let createdB = false
    if (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.VITE_SUPABASE_SERVICE_ROLE_KEY) {
      createdA = await utils.seedTask(page, creds.userId || null, 'dnd-task-a')
      createdB = await utils.seedTask(page, creds.userId || null, 'dnd-task-b')
    }
    if (!createdA) createdA = await utils.createTaskQuickAdd(page, 'dnd-task-a')
    if (!createdB) createdB = await utils.createTaskQuickAdd(page, 'dnd-task-b')
    if (!createdA || !createdB) return test.skip()
    await expect(page.locator('text=dnd-task-a')).toBeVisible()
    await expect(page.locator('text=dnd-task-b')).toBeVisible()

    // Locate target card
    const secondCard = page.locator('text=dnd-task-b').first()

    // Helper to read current task card titles in DOM order
    const getTaskTitles = async () => {
      return page.locator('[data-tour="task-card"] p.font-medium').allTextContents()
    }

    // 1. Verify initial order: dnd-task-a appears before dnd-task-b
    const initialTitles = await getTaskTitles()
    const indexA = initialTitles.indexOf('dnd-task-a')
    const indexB = initialTitles.indexOf('dnd-task-b')
    expect(indexA).toBeGreaterThanOrEqual(0)
    expect(indexB).toBeGreaterThanOrEqual(0)
    expect(indexA).toBeLessThan(indexB)

    // 2. Perform single drag operation: drag first card's handle over second card
    const firstHandle = page.locator('button[aria-label="Drag task: dnd-task-a"]').first()
    await firstHandle.dragTo(secondCard)

    // 3. Verify order swapped: dnd-task-b appears before dnd-task-a
    await expect(async () => {
      const currentTitles = await getTaskTitles()
      const newIndexA = currentTitles.indexOf('dnd-task-a')
      const newIndexB = currentTitles.indexOf('dnd-task-b')
      expect(newIndexA).toBeGreaterThanOrEqual(0)
      expect(newIndexB).toBeGreaterThanOrEqual(0)
      expect(newIndexB).toBeLessThan(newIndexA)
    }).toPass({ timeout: 5000 })

    // 4. Verify persisted order remains deterministic after page reload
    await page.reload()
    await utils.dismissOverlays(page)
    const titlesAfterReload = await getTaskTitles()
    const reloadIndexA = titlesAfterReload.indexOf('dnd-task-a')
    const reloadIndexB = titlesAfterReload.indexOf('dnd-task-b')
    expect(reloadIndexA).toBeGreaterThanOrEqual(0)
    expect(reloadIndexB).toBeGreaterThanOrEqual(0)
    expect(reloadIndexB).toBeLessThan(reloadIndexA)
  })
})
