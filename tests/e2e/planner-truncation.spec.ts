import { test, expect } from '@playwright/test'
import { createAndSignInTestUser, dismissOverlays } from './utils'

function buildMockTasks(count: number, dateStr: string, prefix: string) {
  return Array.from({ length: count }, (_, i) => ({
    id: `00000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`,
    user_id: '00000000-0000-0000-0000-000000000001',
    title: `${prefix} ${i + 1}`,
    description: null,
    completed: false,
    date: dateStr,
    order_index: i,
    priority: null,
    reminder_time: null,
    recurrence: 'none',
    recurrence_parent_id: null,
    version: 1,
    created_at: '2026-12-15T00:00:00Z',
    updated_at: '2026-12-15T00:00:00Z',
    task_tags: [],
    subtasks: [],
  }))
}

test.describe('Planner range-fetch and search truncation UX', () => {
  test('displays range truncation warning when capped, clears on complete fetch, search, and preserves searchTruncated', async ({ page }) => {
    await createAndSignInTestUser(page)

    const now = new Date()
    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
    let mode: 'truncated-range' | 'complete-range' | 'truncated-search' = 'truncated-range'

    await page.route('**/rest/v1/tasks*', async (route) => {
      const url = route.request().url()
      // Only intercept paginated task list queries (those with Range header or limit/offset)
      const rangeHeader = route.request().headers()['range']
      if (!rangeHeader && !url.includes('select=')) {
        await route.continue()
        return
      }
      if (mode === 'truncated-range') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(buildMockTasks(500, todayStr, 'Truncated Task')),
        })
        return
      }
      if (mode === 'truncated-search') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(buildMockTasks(500, todayStr, 'Search Match')),
        })
        return
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(buildMockTasks(2, todayStr, 'Complete Task')),
      })
    })

    await page.goto('/planner')
    await dismissOverlays(page)

    const rangeBanner = page.getByRole('status').filter({ hasText: /Showing the first batch of tasks for this date range/i })
    await expect(rangeBanner).toBeVisible()

    // Switching between Week, Day, and Month preserves consistent warning when truncated
    await page.locator('button[aria-label="Day view"]').click()
    await expect(rangeBanner).toBeVisible()
    await page.locator('button[aria-label="Month view"]').click()
    await expect(rangeBanner).toBeVisible()

    // Switching to search mode does not retain range warning; searchTruncated works
    mode = 'truncated-search'
    const searchInput = page.getByPlaceholder(/Search tasks/i)
    await searchInput.fill('Search')
    await expect(rangeBanner).toHaveCount(0)
    await expect(
      page.getByRole('status').filter({ hasText: /Showing the first batch of matching results/i })
    ).toBeVisible()

    // Clearing search and returning a complete range removes the warning
    mode = 'complete-range'
    await searchInput.fill('')
    await page.locator('button[aria-label="Week view"]').click()
    await expect(rangeBanner).toHaveCount(0)
  })
})
