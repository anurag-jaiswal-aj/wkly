import { test, expect, Page } from '@playwright/test'
import { format, startOfWeek, addDays } from 'date-fns'
import type { Task } from '@/types'
import { createAndSignInTestUser, type InMemTask } from './utils'

interface TestSetupOptions {
  initialTasks: Task[]
  failReorderRpc?: boolean
}

async function setupTestEnvironment(page: Page, options: TestSetupOptions) {
  const userId = 'e2e-user-123'
  const inMemTasks: InMemTask[] = options.initialTasks.map((t, idx) => ({
    id: t.id,
    user_id: t.user_id || userId,
    title: t.title,
    description: t.description ?? null,
    date: t.date,
    completed: Boolean(t.completed),
    order_index: t.order_index ?? idx,
    created_at: t.created_at || new Date().toISOString(),
    reminder_time: t.reminder_time ?? null,
    reminder_enabled: t.reminder_enabled ?? false,
    recurrence: t.recurrence ?? null,
    recurrence_parent_id: t.recurrence_parent_id ?? null,
    priority: t.priority ?? null,
  }))

  await createAndSignInTestUser(page, {
    userId,
    initialTasks: inMemTasks,
  })

  if (options.failReorderRpc) {
    await page.route('**/rest/v1/rpc/reorder_tasks_occ', async (route) => {
      return route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ message: 'Internal Server Error: transaction deadlock', code: '500' }),
      })
    })
  }

  return {
    setFailRpc: async (fail: boolean) => {
      if (fail) {
        await page.route('**/rest/v1/rpc/reorder_tasks_occ', async (route) => {
          return route.fulfill({
            status: 500,
            contentType: 'application/json',
            body: JSON.stringify({ message: 'Internal Server Error: transaction deadlock', code: '500' }),
          })
        })
      } else {
        await page.unroute('**/rest/v1/rpc/reorder_tasks_occ')
      }
    },
    getTasks: () => inMemTasks,
  }
}

test.describe('Wkly Phase 4.2.4.1: DnD Focus Restoration E2E', () => {
  test('1. DayView: timed task moved from one hour to another (e.g. 09:00 -> 14:00) using keyboard', async ({ page }) => {
    const today = new Date()
    const todayStr = format(today, 'yyyy-MM-dd')

    const initialTasks: Task[] = [
      {
        id: 'day-task-9am',
        title: 'Morning Standup 9am',
        date: todayStr,
        reminder_time: '09:00:00',
        completed: false,
        order_index: 0,
      },
    ]

    await setupTestEnvironment(page, { initialTasks })
    await page.goto('/planner')

    // Switch to Day view
    const dayBtn = page.locator('button[aria-label="Day view"]')
    await dayBtn.click()
    await expect(dayBtn).toHaveClass(/bg-white|dark:bg-black/)
    await page.waitForTimeout(200)

    // Locate the 9am task drag handle
    const dragHandle = page.locator('button[data-task-id="day-task-9am"]')
    await expect(dragHandle).toBeVisible()
    await dragHandle.focus()
    await expect(dragHandle).toBeFocused()

    // Lift task with Space
    await page.keyboard.press('Space')
    await page.waitForTimeout(100)

    // Press ArrowDown 5 times to traverse hours: 9 -> 10 -> 11 -> 12 -> 13 -> 14
    for (let i = 0; i < 5; i++) {
      await page.keyboard.press('ArrowDown')
      await page.waitForTimeout(50)
    }

    // Drop task with Space
    await page.keyboard.press('Space')

    // Wait for drag overlay to unmount
    await page.waitForTimeout(300)

    // Assert document.activeElement has data-task-id of the moved task
    await expect(async () => {
      const activeTaskId = await page.evaluate(() => document.activeElement?.getAttribute('data-task-id'))
      expect(activeTaskId).toBe('day-task-9am')
    }).toPass({ timeout: 5000 })

    await expect(page.locator('button[data-task-id="day-task-9am"]')).toBeFocused()
  })

  test('2. DayView: task reordered within the same hour; assert focus remains on moved task', async ({ page }) => {
    const today = new Date()
    const todayStr = format(today, 'yyyy-MM-dd')

    const initialTasks: Task[] = [
      {
        id: 'day-task-h1',
        title: 'Hour 9 Task Alpha',
        date: todayStr,
        reminder_time: '09:00:00',
        completed: false,
        order_index: 0,
      },
      {
        id: 'day-task-h2',
        title: 'Hour 9 Task Beta',
        date: todayStr,
        reminder_time: '09:00:00',
        completed: false,
        order_index: 1,
      },
    ]

    await setupTestEnvironment(page, { initialTasks })
    await page.goto('/planner')

    // Switch to Day view
    const dayBtn = page.locator('button[aria-label="Day view"]')
    await dayBtn.click()
    await expect(dayBtn).toHaveClass(/bg-white|dark:bg-black/)
    await page.waitForTimeout(200)

    // Locate the first task's drag handle
    const handle = page.locator('button[data-task-id="day-task-h1"]')
    await expect(handle).toBeVisible()
    await handle.focus()
    await expect(handle).toBeFocused()

    // Lift first task
    await page.keyboard.press('Space')
    await page.waitForTimeout(100)

    // Move down past second task in the same hour
    await page.keyboard.press('ArrowDown')
    await page.waitForTimeout(100)

    // Drop
    await page.keyboard.press('Space')
    await page.waitForTimeout(300)

    // Assert focus remains on moved task
    await expect(async () => {
      const activeTaskId = await page.evaluate(() => document.activeElement?.getAttribute('data-task-id'))
      expect(activeTaskId).toBe('day-task-h1')
    }).toPass({ timeout: 5000 })

    await expect(page.locator('button[data-task-id="day-task-h1"]')).toBeFocused()
  })

  test('3. WeekView: task moved to another day (Monday -> Tuesday) using keyboard', async ({ page }) => {
    const monday = startOfWeek(new Date(), { weekStartsOn: 1 })
    const tuesday = addDays(monday, 1)
    const monStr = format(monday, 'yyyy-MM-dd')
    const tueStr = format(tuesday, 'yyyy-MM-dd')

    const initialTasks: Task[] = [
      {
        id: 'week-task-mon',
        title: 'Monday Standup',
        date: monStr,
        completed: false,
        order_index: 0,
      },
      {
        id: 'week-task-tue',
        title: 'Tuesday Planning',
        date: tueStr,
        completed: false,
        order_index: 0,
      },
    ]

    await setupTestEnvironment(page, { initialTasks })
    await page.goto('/planner')

    // Verify in Week view
    await page.locator('button[aria-label="Week view"]').click()

    const handle = page.locator('button[data-task-id="week-task-mon"]')
    await expect(handle).toBeVisible()
    await handle.focus()
    await expect(handle).toBeFocused()

    // Lift with Space
    await page.keyboard.press('Space')
    await page.waitForTimeout(100)

    // Move right to Tuesday
    await page.keyboard.press('ArrowRight')
    await page.waitForTimeout(100)

    // Drop on Tuesday
    await page.keyboard.press('Space')
    await page.waitForTimeout(300)

    // Assert focus returns to moved task
    await expect(async () => {
      const activeTaskId = await page.evaluate(() => document.activeElement?.getAttribute('data-task-id'))
      expect(activeTaskId).toBe('week-task-mon')
    }).toPass({ timeout: 5000 })

    await expect(page.locator('button[data-task-id="week-task-mon"]')).toBeFocused()
  })

  test('4. MonthView: task moved to another date using keyboard', async ({ page }) => {
    const today = new Date()
    // Ensure seeded date is in the current month and not Sunday so ArrowRight moves right
    const sourceDay = today.getDay() === 0
      ? addDays(today, today.getDate() > 1 ? -1 : 1)
      : today
    const sourceDateStr = format(sourceDay, 'yyyy-MM-dd')

    const initialTasks: Task[] = [
      {
        id: 'month-task-1',
        title: 'Month Milestone Task',
        date: sourceDateStr,
        completed: false,
        order_index: 0,
      },
    ]

    await setupTestEnvironment(page, { initialTasks })
    await page.goto('/planner')

    // Switch to Month view
    const monthBtn = page.locator('button[aria-label="Month view"]')
    await monthBtn.click()
    await expect(monthBtn).toHaveClass(/bg-white|dark:bg-black/)
    await page.waitForTimeout(200)

    const monthlyCalendar = page.getByRole('region', { name: 'Monthly calendar' })
    const handle = monthlyCalendar.locator('button[data-task-id="month-task-1"]')
    await expect(handle).toBeVisible()
    await handle.focus()
    await expect(handle).toBeFocused()

    // Lift with Space
    await page.keyboard.press('Space')
    await page.waitForTimeout(100)

    // Move right to next day cell
    await page.keyboard.press('ArrowRight')
    await page.waitForTimeout(100)

    // Drop and verify OCC RPC persists the date change
    const reorderPromise = page.waitForResponse(
      (res) => res.url().includes('/rest/v1/rpc/reorder_tasks_occ') && res.request().method() === 'POST',
    )
    await page.keyboard.press('Space')
    const reorderRes = await reorderPromise
    expect(reorderRes.status()).toBe(200)

    const payload = reorderRes.request().postDataJSON() as { p_updates?: Array<{ id: string; date: string }> } | null
    const movedUpdate = payload?.p_updates?.find((u) => u.id === 'month-task-1')
    expect(movedUpdate).toBeDefined()
    expect(movedUpdate?.date).not.toBe(sourceDateStr)

    // Assert focus returns to moved task
    await expect(async () => {
      const activeTaskId = await page.evaluate(() => document.activeElement?.getAttribute('data-task-id'))
      expect(activeTaskId).toBe('month-task-1')
    }).toPass({ timeout: 5000 })

    await expect(handle).toBeFocused()
  })

  test('5. Escape cancellation: lift task with Space, move with arrows, press Escape; assert focus returns to original task', async ({ page }) => {
    const monday = startOfWeek(new Date(), { weekStartsOn: 1 })
    const monStr = format(monday, 'yyyy-MM-dd')

    const initialTasks: Task[] = [
      {
        id: 'task-cancel-1',
        title: 'Task to Cancel Drag',
        date: monStr,
        completed: false,
        order_index: 0,
      },
      {
        id: 'task-cancel-2',
        title: 'Task Below It',
        date: monStr,
        completed: false,
        order_index: 1,
      },
    ]

    await setupTestEnvironment(page, { initialTasks })
    await page.goto('/planner')

    const handle = page.locator('button[data-task-id="task-cancel-1"]')
    await expect(handle).toBeVisible()
    await handle.focus()
    await expect(handle).toBeFocused()

    // Lift task
    await page.keyboard.press('Space')
    await page.waitForTimeout(100)

    // Move down
    await page.keyboard.press('ArrowDown')
    await page.waitForTimeout(100)

    // Cancel drag via Escape
    await page.keyboard.press('Escape')
    await page.waitForTimeout(300)

    // Assert focus returns to original task
    await expect(async () => {
      const activeTaskId = await page.evaluate(() => document.activeElement?.getAttribute('data-task-id'))
      expect(activeTaskId).toBe('task-cancel-1')
    }).toPass({ timeout: 5000 })

    await expect(page.locator('button[data-task-id="task-cancel-1"]')).toBeFocused()
  })

  test('6. Rejected or no-op drop: lift task with Space, press Space to drop in-place; assert focus returns to task and is NOT on document.body', async ({ page }) => {
    const monday = startOfWeek(new Date(), { weekStartsOn: 1 })
    const monStr = format(monday, 'yyyy-MM-dd')

    const initialTasks: Task[] = [
      {
        id: 'task-noop-1',
        title: 'In-Place Drop Task',
        date: monStr,
        completed: false,
        order_index: 0,
      },
    ]

    await setupTestEnvironment(page, { initialTasks })
    await page.goto('/planner')

    const handle = page.locator('button[data-task-id="task-noop-1"]')
    await expect(handle).toBeVisible()
    await handle.focus()
    await expect(handle).toBeFocused()

    // Lift task with Space
    await page.keyboard.press('Space')
    await page.waitForTimeout(100)

    // Drop immediately in-place with Space
    await page.keyboard.press('Space')
    await page.waitForTimeout(300)

    // Assert focus is NOT on document.body
    const activeTagName = await page.evaluate(() => document.activeElement?.tagName)
    expect(activeTagName).not.toBe('BODY')

    // Assert focus returned to task drag handle
    await expect(async () => {
      const activeTaskId = await page.evaluate(() => document.activeElement?.getAttribute('data-task-id'))
      expect(activeTaskId).toBe('task-noop-1')
    }).toPass({ timeout: 5000 })

    await expect(page.locator('button[data-task-id="task-noop-1"]')).toBeFocused()
  })

  test('7. Failed persistence after optimistic move: mock RPC reorder_tasks to return 500 error; move task with keyboard; assert focus remains predictable on task drag handle', async ({ page }) => {
    const monday = startOfWeek(new Date(), { weekStartsOn: 1 })
    const monStr = format(monday, 'yyyy-MM-dd')

    const initialTasks: Task[] = [
      {
        id: 'task-fail-1',
        title: 'Task Fail RPC A',
        date: monStr,
        completed: false,
        order_index: 0,
      },
      {
        id: 'task-fail-2',
        title: 'Task Fail RPC B',
        date: monStr,
        completed: false,
        order_index: 1,
      },
    ]

    await setupTestEnvironment(page, { initialTasks, failReorderRpc: true })
    await page.goto('/planner')

    const handle = page.locator('button[data-task-id="task-fail-1"]')
    await expect(handle).toBeVisible()
    await handle.focus()
    await expect(handle).toBeFocused()

    // Lift task
    await page.keyboard.press('Space')
    await page.waitForTimeout(100)

    // Move down past second task
    await page.keyboard.press('ArrowDown')
    await page.waitForTimeout(100)

    // Drop (will trigger optimistic move then RPC 500 failure & rollback)
    await page.keyboard.press('Space')
    await page.waitForTimeout(400)

    // Assert focus remains predictable on task drag handle
    await expect(async () => {
      const activeTaskId = await page.evaluate(() => document.activeElement?.getAttribute('data-task-id'))
      expect(activeTaskId).toBe('task-fail-1')
    }).toPass({ timeout: 5000 })

    await expect(page.locator('button[data-task-id="task-fail-1"]')).toBeFocused()
  })

  test('8. Pointer-based drag: perform mouse dragTo or pointer drag; assert focus is NOT stolen by the drag handle', async ({ page }) => {
    const monday = startOfWeek(new Date(), { weekStartsOn: 1 })
    const tuesday = addDays(monday, 1)
    const monStr = format(monday, 'yyyy-MM-dd')
    const tueStr = format(tuesday, 'yyyy-MM-dd')

    const initialTasks: Task[] = [
      {
        id: 'pointer-task-1',
        title: 'Pointer Task 1',
        date: monStr,
        completed: false,
        order_index: 0,
      },
      {
        id: 'pointer-task-2',
        title: 'Pointer Task 2',
        date: tueStr,
        completed: false,
        order_index: 0,
      },
    ]

    await setupTestEnvironment(page, { initialTasks })
    await page.goto('/planner')

    const handle1 = page.locator('button[data-task-id="pointer-task-1"]')
    const handle2 = page.locator('button[data-task-id="pointer-task-2"]')
    await expect(handle1).toBeVisible()
    await expect(handle2).toBeVisible()

    // Perform pointer drag from Monday task handle over to Tuesday column
    const box1 = await handle1.boundingBox()
    const targetCard = page.locator('[data-tour="task-card"]').nth(1)
    const box2 = await targetCard.boundingBox()
    expect(box1).not.toBeNull()
    expect(box2).not.toBeNull()

    await page.mouse.move(box1!.x + box1!.width / 2, box1!.y + box1!.height / 2)
    await page.mouse.down()
    await page.mouse.move(box2!.x + 20, box2!.y + 20, { steps: 10 })
    await page.mouse.up()
    await page.waitForTimeout(400)

    // Assert focus was NOT stolen by the drag handle on the destination column
    const activeTaskId = await page.evaluate(() => document.activeElement?.getAttribute('data-task-id'))
    expect(activeTaskId).not.toBe('pointer-task-1')
    expect(activeTaskId).not.toBe('pointer-task-2')
    await expect(page.locator('button[data-task-id="pointer-task-1"]')).not.toBeFocused()
    await expect(page.locator('button[data-task-id="pointer-task-2"]')).not.toBeFocused()
  })

  test('9. Exotic task titles: task with quotes, brackets, parentheses, angle brackets, emojis, and slashes', async ({ page }) => {
    const monday = startOfWeek(new Date(), { weekStartsOn: 1 })
    const tuesday = addDays(monday, 1)
    const monStr = format(monday, 'yyyy-MM-dd')
    const tueStr = format(tuesday, 'yyyy-MM-dd')

    const exoticTitle = 'Review "Special" [Q4] (Top Priority) <tag> 🚀 & \\slash\\'
    const initialTasks: Task[] = [
      {
        id: 'exotic-task-id',
        title: exoticTitle,
        date: monStr,
        completed: false,
        order_index: 0,
      },
      {
        id: 'exotic-target-task',
        title: 'Regular Target Task',
        date: tueStr,
        completed: false,
        order_index: 0,
      },
    ]

    await setupTestEnvironment(page, { initialTasks })
    await page.goto('/planner')

    const handle = page.locator('button[data-task-id="exotic-task-id"]')
    await expect(handle).toBeVisible()
    await handle.focus()
    await expect(handle).toBeFocused()

    // Lift with Space
    await page.keyboard.press('Space')
    await page.waitForTimeout(100)

    // Move to Tuesday
    await page.keyboard.press('ArrowRight')
    await page.waitForTimeout(100)

    // Drop
    await page.keyboard.press('Space')
    await page.waitForTimeout(300)

    // Assert focus resolution works smoothly
    await expect(async () => {
      const activeTaskId = await page.evaluate(() => document.activeElement?.getAttribute('data-task-id'))
      expect(activeTaskId).toBe('exotic-task-id')
    }).toPass({ timeout: 5000 })

    await expect(page.locator('button[data-task-id="exotic-task-id"]')).toBeFocused()
  })

  test('10. Duplicate task titles: two tasks both named "Team Sync"; reorder the second task; assert document.activeElement matches second data-task-id, not first', async ({ page }) => {
    const monday = startOfWeek(new Date(), { weekStartsOn: 1 })
    const monStr = format(monday, 'yyyy-MM-dd')

    const initialTasks: Task[] = [
      {
        id: 'dup-task-first',
        title: 'Team Sync',
        date: monStr,
        completed: false,
        order_index: 0,
      },
      {
        id: 'dup-task-second',
        title: 'Team Sync',
        date: monStr,
        completed: false,
        order_index: 1,
      },
    ]

    await setupTestEnvironment(page, { initialTasks })
    await page.goto('/planner')

    const handleFirst = page.locator('button[data-task-id="dup-task-first"]')
    const handleSecond = page.locator('button[data-task-id="dup-task-second"]')
    await expect(handleFirst).toBeVisible()
    await expect(handleSecond).toBeVisible()

    // Focus the second duplicate task
    await handleSecond.focus()
    await expect(handleSecond).toBeFocused()

    // Lift second task
    await page.keyboard.press('Space')
    await page.waitForTimeout(100)

    // Move up before first task
    await page.keyboard.press('ArrowUp')
    await page.waitForTimeout(100)

    // Drop
    await page.keyboard.press('Space')
    await page.waitForTimeout(300)

    // Assert document.activeElement matches the second task's exact data-task-id, not the first
    await expect(async () => {
      const activeTaskId = await page.evaluate(() => document.activeElement?.getAttribute('data-task-id'))
      expect(activeTaskId).toBe('dup-task-second')
      expect(activeTaskId).not.toBe('dup-task-first')
    }).toPass({ timeout: 5000 })

    await expect(handleSecond).toBeFocused()
    await expect(handleFirst).not.toBeFocused()
  })
})
