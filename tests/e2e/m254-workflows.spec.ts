import { test, expect } from '@playwright/test'

test.describe('M254 Demo Mode Core Workflows', () => {
  test.skip(Boolean(process.env.CI || process.env.PLAYWRIGHT_PREVIEW), 'Demo Mode is dev-only')

  test('Demo Mode task creation, Knowledge Hub note, and mobile viewport', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto('/login')

    const demoBtn = page.getByRole('button', { name: /try demo|demo mode/i })
    await expect(demoBtn).toBeVisible({ timeout: 10000 })
    await demoBtn.click()

    await expect(page).toHaveURL(/\/planner/, { timeout: 15000 })

    // 1. Create a task via QuickAdd
    const quickAdd = page.getByPlaceholder(/add a task|quick add/i).first()
    await expect(quickAdd).toBeVisible({ timeout: 10000 })
    const taskTitle = 'M254 E2E Demo Task'
    await quickAdd.fill(taskTitle)
    await quickAdd.press('Enter')
    await expect(page.getByText(taskTitle).first()).toBeVisible({ timeout: 10000 })

    // 2. Navigate to Knowledge Hub and create a note
    const knowledgeNav = page.getByRole('button', { name: /knowledge/i }).first()
    await expect(knowledgeNav).toBeVisible({ timeout: 10000 })
    await knowledgeNav.click()

    const newNoteBtn = page.getByRole('button', { name: /new note/i }).first()
    await expect(newNoteBtn).toBeVisible({ timeout: 10000 })
    await newNoteBtn.click()

    const noteTitle = page.getByPlaceholder(/note title|untitled/i).first()
    await expect(noteTitle).toBeVisible({ timeout: 10000 })
    await noteTitle.fill('M254 E2E Note')

    // 3. Mobile viewport check (390x844)
    await page.setViewportSize({ width: 390, height: 844 })
    const hasHorizontalOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 2
    )
    expect(hasHorizontalOverflow).toBe(false)
  })
})
