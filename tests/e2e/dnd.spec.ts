import { test, expect } from '@playwright/test'
import { format, addDays, startOfWeek } from 'date-fns'
import * as utils from './utils'
import { parseReminderHour } from '../../src/utils/dndUtils'

test.describe('Drag and drop E2E verification', () => {
  test('Test 1: Pointer drag reorders two tasks within the same day column in WeekView', async ({ page }) => {
    const monday = startOfWeek(new Date(), { weekStartsOn: 1 })
    const monStr = format(monday, 'yyyy-MM-dd')

    const initialTasks: utils.InMemTask[] = [
      {
        id: 'pointer-reorder-a',
        user_id: 'e2e-user',
        title: 'Task Alpha',
        date: monStr,
        completed: false,
        order_index: 0,
        created_at: new Date().toISOString(),
      },
      {
        id: 'pointer-reorder-b',
        user_id: 'e2e-user',
        title: 'Task Beta',
        date: monStr,
        completed: false,
        order_index: 1,
        created_at: new Date().toISOString(),
      },
    ]

    await utils.createAndSignInTestUser(page, { initialTasks })
    await page.goto('/planner')
    await utils.dismissOverlays(page)

    // Locate both cards and ensure they are rendered
    const handleA = page.locator('button[aria-label="Drag task: Task Alpha"]').first()
    const cardB = page.locator('[data-tour="task-card"]').filter({ hasText: 'Task Beta' }).first()
    await expect(handleA).toBeVisible()
    await expect(cardB).toBeVisible()

    const getTaskTitles = async () => page.locator('[data-tour="task-card"] p.font-medium').allTextContents()

    // 1. Initial ordering check: Task Alpha comes before Task Beta
    const initialTitles = await getTaskTitles()
    expect(initialTitles.indexOf('Task Alpha')).toBeLessThan(initialTitles.indexOf('Task Beta'))

    const boxA = await handleA.boundingBox()
    const boxB = await cardB.boundingBox()
    expect(boxA).not.toBeNull()
    expect(boxB).not.toBeNull()

    // Perform mouse drag from handle of Task Alpha over Task Beta
    await page.mouse.move(boxA!.x + boxA!.width / 2, boxA!.y + boxA!.height / 2)
    await page.mouse.down()
    await page.mouse.move(boxB!.x + boxB!.width / 2, boxB!.y + boxB!.height / 2, { steps: 15 })
    await page.mouse.up()

    // 2. Assert relative order swapped: Task Beta is now before Task Alpha
    await expect(async () => {
      const currentTitles = await getTaskTitles()
      const idxA = currentTitles.indexOf('Task Alpha')
      const idxB = currentTitles.indexOf('Task Beta')
      expect(idxA).toBeGreaterThanOrEqual(0)
      expect(idxB).toBeGreaterThanOrEqual(0)
      expect(idxB).toBeLessThan(idxA)
    }).toPass({ timeout: 5000 })

    // 3. Assert in-memory order_index was updated
    await expect(async () => {
      const state = utils.getPageState(page)
      const taskA = state?.tasks.find(t => t.id === 'pointer-reorder-a')
      const taskB = state?.tasks.find(t => t.id === 'pointer-reorder-b')
      expect(taskA).toBeTruthy()
      expect(taskB).toBeTruthy()
      expect(taskB!.order_index).toBeLessThan(taskA!.order_index)
    }).toPass({ timeout: 5000 })
  })

  test('Test 2: Cross-day drag: moves a task from Monday to Tuesday in WeekView and asserts date updated', async ({ page }) => {
    const monday = startOfWeek(new Date(), { weekStartsOn: 1 })
    const tuesday = addDays(monday, 1)
    const monStr = format(monday, 'yyyy-MM-dd')
    const tueStr = format(tuesday, 'yyyy-MM-dd')

    const initialTasks: utils.InMemTask[] = [
      {
        id: 'cross-day-mon-task',
        user_id: 'e2e-user',
        title: 'Monday Move Task',
        date: monStr,
        completed: false,
        order_index: 0,
        created_at: new Date().toISOString(),
      },
      {
        id: 'cross-day-tue-task',
        user_id: 'e2e-user',
        title: 'Tuesday Existing Task',
        date: tueStr,
        completed: false,
        order_index: 0,
        created_at: new Date().toISOString(),
      },
    ]

    await utils.createAndSignInTestUser(page, { initialTasks })
    await page.goto('/planner')
    await utils.dismissOverlays(page)

    // Locate Monday task drag handle and Tuesday card
    const handleMon = page.locator('button[aria-label="Drag task: Monday Move Task"]').first()
    const cardTue = page.locator('[data-tour="task-card"]').filter({ hasText: 'Tuesday Existing Task' }).first()
    await expect(handleMon).toBeVisible()
    await expect(cardTue).toBeVisible()

    const boxMon = await handleMon.boundingBox()
    const boxTue = await cardTue.boundingBox()
    expect(boxMon).not.toBeNull()
    expect(boxTue).not.toBeNull()

    // Drag Monday task over Tuesday column
    await page.mouse.move(boxMon!.x + boxMon!.width / 2, boxMon!.y + boxMon!.height / 2)
    await page.mouse.down()
    await page.mouse.move(boxTue!.x + boxTue!.width / 2, boxTue!.y + boxTue!.height / 2, { steps: 20 })
    await page.mouse.up()

    // Assert task date was updated to Tuesday
    await expect(async () => {
      const state = utils.getPageState(page)
      const task = state?.tasks.find(t => t.id === 'cross-day-mon-task')
      expect(task?.date).toBe(tueStr)
    }).toPass({ timeout: 5000 })

    // Assert DOM updated: Tuesday column visibly contains the task
    const tueColumn = page.locator('div[role="region"][aria-label*="Tuesday"]')
    await expect(tueColumn.locator('[data-tour="task-card"]').filter({ hasText: 'Monday Move Task' })).toBeVisible()
  })

  test('Test 3: DayView drag: moves a task between time slots (e.g. 09:00 to 10:00) and asserts reminder time updated', async ({ page }) => {
    const today = new Date()
    const todayStr = format(today, 'yyyy-MM-dd')

    const initialTasks: utils.InMemTask[] = [
      {
        id: 'day-task-slot-move',
        user_id: 'e2e-user',
        title: 'Morning Slot Task',
        date: todayStr,
        reminder_time: '09:00:00',
        completed: false,
        order_index: 0,
        created_at: new Date().toISOString(),
      },
    ]

    await utils.createAndSignInTestUser(page, { initialTasks })
    await page.goto('/planner')
    await utils.dismissOverlays(page)

    // Switch to Day view
    const dayBtn = page.locator('button[aria-label="Day view"]')
    await dayBtn.click()
    await expect(dayBtn).toHaveAttribute('aria-pressed', 'true')

    // Locate 9am task drag handle
    const handle = page.locator('button[data-task-id="day-task-slot-move"]')
    await expect(handle).toBeVisible()
    await handle.focus()
    await expect(handle).toBeFocused()

    // Lift task via Space
    await page.keyboard.press('Space')
    await page.waitForTimeout(100)

    // Move to next time slot (10:00 AM) via ArrowDown
    await page.keyboard.press('ArrowDown')
    await page.waitForTimeout(100)

    // Drop task via Space
    await page.keyboard.press('Space')
    await page.waitForTimeout(300)

    // Assert reminder time updated to a later hour
    await expect(async () => {
      const state = utils.getPageState(page)
      const task = state?.tasks.find(t => t.id === 'day-task-slot-move')
      expect(task?.reminder_time).toBeTruthy()
      expect(parseReminderHour(task!.reminder_time)).toBeGreaterThan(9)
    }).toPass({ timeout: 5000 })

    // Assert DOM updated: task remains visible in DayView
    await expect(page.getByRole('button', { name: 'Edit task: Morning Slot Task' })).toBeVisible()
  })

  test('Test 4: MonthView drag: moves a task between calendar days and asserts date updated', async ({ page }) => {
    const monday = startOfWeek(new Date(), { weekStartsOn: 1 })
    // Pin to Wednesday so ArrowRight always lands on Thursday inside the MonthView row
    const wedStr = format(addDays(monday, 2), 'yyyy-MM-dd')

    const initialTasks: utils.InMemTask[] = [
      {
        id: 'month-task-day-move',
        user_id: 'e2e-user',
        title: 'Month Moving Task',
        date: wedStr,
        completed: false,
        order_index: 0,
        created_at: new Date().toISOString(),
      },
    ]

    await utils.createAndSignInTestUser(page, { initialTasks })
    await page.goto('/planner')
    await utils.dismissOverlays(page)

    // Switch to Month view
    const monthBtn = page.locator('button[aria-label="Month view"]')
    await monthBtn.click()
    await page.waitForTimeout(200)

    const monthlyCalendar = page.locator('div[role="region"][aria-label="Monthly calendar"]')
    const handle = monthlyCalendar.locator('button[aria-label="Drag task: Month Moving Task"]')
    await expect(handle).toBeVisible()
    await handle.focus()
    await expect(handle).toBeFocused()

    // Lift task via Space
    await page.keyboard.press('Space')
    await page.waitForTimeout(100)

    // Move right to next day cell (Wednesday -> Thursday)
    await page.keyboard.press('ArrowRight')
    await page.waitForTimeout(100)

    // Drop task via Space
    await page.keyboard.press('Space')
    await page.waitForTimeout(400)

    // Assert task date was updated
    await expect(async () => {
      const state = utils.getPageState(page)
      const task = state?.tasks.find(t => t.id === 'month-task-day-move')
      expect(task?.date).toBeTruthy()
      expect(task?.date).not.toBe(wedStr)
    }).toPass({ timeout: 5000 })

    // Assert DOM updated: moved task item remains visible in MonthView
    const monthTaskHandle = page.locator('button[aria-label="Drag task: Month Moving Task"]')
    await expect(monthTaskHandle).toBeVisible()
  })

  test('Test 5: Reorder cancellation: pressing Escape during keyboard drag restores the task to its original position', async ({ page }) => {
    const monday = startOfWeek(new Date(), { weekStartsOn: 1 })
    const monStr = format(monday, 'yyyy-MM-dd')

    const initialTasks: utils.InMemTask[] = [
      {
        id: 'cancel-task-1',
        user_id: 'e2e-user',
        title: 'Cancel Task First',
        date: monStr,
        completed: false,
        order_index: 0,
        created_at: new Date().toISOString(),
      },
      {
        id: 'cancel-task-2',
        user_id: 'e2e-user',
        title: 'Cancel Task Second',
        date: monStr,
        completed: false,
        order_index: 1,
        created_at: new Date().toISOString(),
      },
    ]

    await utils.createAndSignInTestUser(page, { initialTasks })
    await page.goto('/planner')
    await utils.dismissOverlays(page)

    const handle = page.locator('button[aria-label="Drag task: Cancel Task First"]').first()
    const handleSecond = page.locator('button[aria-label="Drag task: Cancel Task Second"]').first()
    await expect(handle).toBeVisible()
    await expect(handleSecond).toBeVisible()

    const getTaskTitles = async () => page.locator('[data-tour="task-card"] p.font-medium').allTextContents()

    const initialTitles = await getTaskTitles()
    expect(initialTitles.indexOf('Cancel Task First')).toBeLessThan(initialTitles.indexOf('Cancel Task Second'))

    await handle.focus()
    await expect(handle).toBeFocused()

    // Lift task
    await page.keyboard.press('Space')
    await page.waitForTimeout(100)

    // Shift down past second task
    await page.keyboard.press('ArrowDown')
    await page.waitForTimeout(100)

    // Cancel drag via Escape
    await page.keyboard.press('Escape')
    await page.waitForTimeout(300)

    // Assert original ordering remains intact
    const finalTitles = await getTaskTitles()
    expect(finalTitles.indexOf('Cancel Task First')).toBeLessThan(finalTitles.indexOf('Cancel Task Second'))

    // Focus restored to drag handle
    await expect(handle).toBeFocused()
  })

  test('Test 6: Persistence failure rollback: when RPC reorder_tasks fails (500), optimistic move rolls back cleanly to original placement', async ({ page }) => {
    const monday = startOfWeek(new Date(), { weekStartsOn: 1 })
    const monStr = format(monday, 'yyyy-MM-dd')

    const initialTasks: utils.InMemTask[] = [
      {
        id: 'task-rollback-a',
        user_id: 'e2e-user',
        title: 'Rollback Task A',
        date: monStr,
        completed: false,
        order_index: 0,
        created_at: new Date().toISOString(),
      },
      {
        id: 'task-rollback-b',
        user_id: 'e2e-user',
        title: 'Rollback Task B',
        date: monStr,
        completed: false,
        order_index: 1,
        created_at: new Date().toISOString(),
      },
    ]

    await utils.createAndSignInTestUser(page, { initialTasks })

    // Override RPC reorder_tasks_occ to fail with 500
    await page.route('**/rest/v1/rpc/reorder_tasks_occ', async (route) => {
      return route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ message: 'Internal Server Error: transaction deadlock', code: '500' }),
      })
    })

    await page.goto('/planner')
    await utils.dismissOverlays(page)

    const handleA = page.locator('button[aria-label="Drag task: Rollback Task A"]').first()
    const handleB = page.locator('button[aria-label="Drag task: Rollback Task B"]').first()
    await expect(handleA).toBeVisible()
    await expect(handleB).toBeVisible()

    const getTaskTitles = async () => page.locator('[data-tour="task-card"] p.font-medium').allTextContents()

    const initialTitles = await getTaskTitles()
    expect(initialTitles.indexOf('Rollback Task A')).toBeLessThan(initialTitles.indexOf('Rollback Task B'))

    await handleA.focus()
    await expect(handleA).toBeFocused()

    // Lift task
    await page.keyboard.press('Space')
    await page.waitForTimeout(100)

    // Shift down past second task
    await page.keyboard.press('ArrowDown')
    await page.waitForTimeout(100)

    // Drop task (triggers optimistic update, followed by 500 RPC response and rollback)
    await page.keyboard.press('Space')

    // Assert that the placement rolled back to original order
    await expect(async () => {
      const titles = await getTaskTitles()
      const idxA = titles.indexOf('Rollback Task A')
      const idxB = titles.indexOf('Rollback Task B')
      expect(idxA).toBeGreaterThanOrEqual(0)
      expect(idxB).toBeGreaterThanOrEqual(0)
      expect(idxA).toBeLessThan(idxB)
    }).toPass({ timeout: 5000 })

    // Focus restored to drag handle
    await expect(handleA).toBeFocused()
  })
})
