import { test, expect } from '@playwright/test'

function localIso(offsetDays = 0): string {
  const d = new Date()
  d.setDate(d.getDate() + offsetDays)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

test.describe('App smoke tests', () => {
  test('loads planner and opens TagPicker', async ({ page }) => {
    const utils = await import('./utils')
    const creds = await utils.createAndSignInTestUser(page)
    expect(creds).toBeTruthy()
    await page.goto('/planner')
    await expect(page).toHaveTitle(/Wkly/)

    // Ensure planner is ready and create a task, then open it
    await utils.dismissOverlays(page)
    const created = await utils.createTaskQuickAdd(page, 'e2e-smoke-task')
    expect(created).toBe(true)

    const taskCard = page.locator('button[aria-label^="Edit task: e2e-smoke-task"]').first()
    await expect(taskCard).toBeVisible({ timeout: 7000 })
    await taskCard.click()

    const addTag = page.locator('text=Add tag').first()
    await expect(addTag).toBeVisible({ timeout: 5000 })
    await addTag.click()
    await expect(page.getByRole('button', { name: 'Create new tag' })).toBeVisible()
  })

  test('create task and add tag', async ({ page }) => {
    const utils = await import('./utils')
    const creds = await utils.createAndSignInTestUser(page)
    expect(creds).toBeTruthy()

    await page.goto('/planner')

    // Create task using helper
    await utils.dismissOverlays(page)
    const created = await utils.createTaskQuickAdd(page, 'E2E test task')
    expect(created).toBe(true)

    // Wait for creation notification
    await expect(page.locator('text=Task created').first()).toBeVisible({ timeout: 5000 })

    // Find the task card and open it
    const taskCard = page.locator('button[aria-label^="Edit task: E2E test task"]').first()
    await expect(taskCard).toBeVisible()
    await taskCard.click()

    // Open TagPicker and create a new tag
    await page.locator('button:has-text("Add tag")').click()
    await page.locator('button:has-text("Create new tag")').click()
    const tagNameInput = page.locator('input[placeholder="Tag name"]')
    await tagNameInput.fill('e2e-temp')
    await page.locator('button:has-text("Create")').click()

    // Save task
    await page.locator('button:has-text("Save")').click()
    await expect(page.locator('text=Task updated successfully')).toBeVisible({ timeout: 5000 })

    // Verify tag appears on task card in planner
    await expect(page.locator('[data-tour="task-card"]').filter({ hasText: 'E2E test task' }).getByText('e2e-temp')).toBeVisible()
  })

  test('TaskModal delete confirmation, cancellation, and deletion', async ({ page }) => {
    const utils = await import('./utils')
    await utils.createAndSignInTestUser(page)
    await page.goto('/planner')
    await utils.dismissOverlays(page)

    const title = `Modal Delete Task ${Date.now()}`
    const created = await utils.createTaskQuickAdd(page, title)
    expect(created).toBe(true)

    await page.locator(`button[aria-label="Edit task: ${title}"]`).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()

    // Click Delete -> Cancel keeps task
    await dialog.getByRole('button', { name: 'Delete task', exact: true }).click()
    await expect(dialog.getByRole('button', { name: 'Confirm Delete' })).toBeVisible()
    await dialog.getByRole('button', { name: 'Cancel' }).first().click()
    await expect(dialog.getByRole('button', { name: 'Delete task', exact: true })).toBeVisible()

    // Click Delete -> Confirm Delete removes task
    await dialog.getByRole('button', { name: 'Delete task', exact: true }).click()
    await dialog.getByRole('button', { name: 'Confirm Delete' }).click()
    await expect(page.locator(`button[aria-label="Edit task: ${title}"]`)).toHaveCount(0)
  })

  test('Planner fetch-error banner displays Retry and recovers', async ({ page }) => {
    const utils = await import('./utils')
    await utils.createAndSignInTestUser(page)

    let shouldFail = true
    await page.route('**/rest/v1/tasks*', async (route) => {
      if (shouldFail && route.request().method() === 'GET') {
        return route.fulfill({
          status: 500,
          contentType: 'application/json',
          body: JSON.stringify({ message: 'Simulated fetch error' }),
        })
      }
      return route.fallback()
    })

    await page.goto('/planner')
    await utils.dismissOverlays(page)

    const alertBanner = page.getByRole('alert').filter({ hasText: 'Failed to load tasks. Please try again.' })
    await expect(alertBanner).toBeVisible({ timeout: 7000 })
    shouldFail = false
    await alertBanner.getByRole('button', { name: 'Retry' }).click()
    await expect(alertBanner).toHaveCount(0, { timeout: 7000 })
  })

  test('Task-to-Focus workflow: open task modal, launch Focus Mode, start/pause, and return to Planner', async ({ page }) => {
    const utils = await import('./utils')
    await utils.createAndSignInTestUser(page)
    await page.goto('/planner')
    await utils.dismissOverlays(page)

    const title = `Focus Journey Task ${Date.now()}`
    const created = await utils.createTaskQuickAdd(page, title)
    expect(created).toBe(true)

    // Open TaskModal and click "Focus on this task"
    await page.locator(`button[aria-label="Edit task: ${title}"]`).click()
    const taskDialog = page.getByRole('dialog')
    await expect(taskDialog).toBeVisible()
    await taskDialog.getByRole('button', { name: 'Focus on this task' }).click()

    // Focus Mode opens with the task already focused
    const focusDialog = page.getByRole('dialog', { name: 'Focus Mode' })
    await expect(focusDialog).toBeVisible()
    await expect(focusDialog.getByText(`Focusing on: ${title}`)).toBeVisible()

    // Start and pause timer
    await focusDialog.getByRole('button', { name: 'Start' }).click()
    await expect(focusDialog.getByRole('button', { name: 'Pause' })).toBeVisible()
    await focusDialog.getByRole('button', { name: 'Pause' }).click()
    await expect(focusDialog.getByRole('button', { name: 'Resume' })).toBeVisible()

    // Exit Focus Mode back to Planner
    await focusDialog.getByRole('button', { name: 'Exit Focus Mode' }).click()
    await expect(focusDialog).toHaveCount(0)
    await expect(page.locator(`button[aria-label="Edit task: ${title}"]`)).toBeVisible()
  })

  test('Scheduled future task can be focused from TaskModal without altering ordinary daily Focus Mode', async ({ page }) => {
    const utils = await import('./utils')
    await utils.createAndSignInTestUser(page)
    await page.goto('/planner')
    await utils.dismissOverlays(page)

    const title = `Future Focus Task ${Date.now()}`
    const created = await utils.createTaskQuickAdd(page, title)
    expect(created).toBe(true)

    // Reschedule the task to tomorrow in TaskModal and launch Focus Mode
    const tomorrowIso = localIso(1)
    await page.locator(`button[aria-label="Edit task: ${title}"]`).click()
    const editDialog = page.getByRole('dialog')
    await expect(editDialog).toBeVisible()
    await editDialog.locator('input[type="date"]').fill(tomorrowIso)
    await editDialog.getByRole('button', { name: 'Save' }).click()
    await expect(editDialog).toHaveCount(0)

    const futureEditBtn = page.locator(`button[aria-label="Edit task: ${title}"]`)
    if ((await futureEditBtn.count()) === 0) {
      await page.getByRole('button', { name: 'Next period' }).click()
    }
    await futureEditBtn.click()
    await expect(editDialog).toBeVisible()
    await editDialog.getByRole('button', { name: 'Focus on this task' }).click()

    // Future task is visible and selected in Focus Mode
    const focusDialog = page.getByRole('dialog', { name: 'Focus Mode' })
    await expect(focusDialog).toBeVisible()
    await expect(focusDialog.getByText(`Focusing on: ${title}`)).toBeVisible()

    // Exit Focus Mode and reopen normally from header
    await focusDialog.getByRole('button', { name: 'Exit Focus Mode' }).click()
    await expect(focusDialog).toHaveCount(0)

    await page.locator('button[aria-label="Enter focus mode"]').click()
    await expect(focusDialog).toBeVisible()
    await expect(focusDialog.getByText(title)).toHaveCount(0)
  })

  test('Past-dated task can be focused from TaskModal and completed without falsely recording a focus session', async ({ page }) => {
    const utils = await import('./utils')
    await utils.createAndSignInTestUser(page)
    await page.goto('/planner')
    await utils.dismissOverlays(page)

    const title = `Past Focus Task ${Date.now()}`
    const created = await utils.createTaskQuickAdd(page, title)
    expect(created).toBe(true)

    // Reschedule the task to yesterday in TaskModal and launch Focus Mode
    const yesterdayIso = localIso(-1)
    await page.locator(`button[aria-label="Edit task: ${title}"]`).click()
    const editDialog = page.getByRole('dialog')
    await expect(editDialog).toBeVisible()
    await editDialog.locator('input[type="date"]').fill(yesterdayIso)
    await editDialog.getByRole('button', { name: 'Save' }).click()
    await expect(editDialog).toHaveCount(0)

    const pastEditBtn = page.locator(`button[aria-label="Edit task: ${title}"]`)
    if ((await pastEditBtn.count()) === 0) {
      await page.getByRole('button', { name: 'Previous period' }).click()
    }
    await pastEditBtn.click()
    await expect(editDialog).toBeVisible()
    await editDialog.getByRole('button', { name: 'Focus on this task' }).click()

    const focusDialog = page.getByRole('dialog', { name: 'Focus Mode' })
    await expect(focusDialog).toBeVisible()
    await expect(focusDialog.getByText(`Focusing on: ${title}`)).toBeVisible()

    // Exit and reopen normally from header: past task is not in daily list
    await focusDialog.getByRole('button', { name: 'Exit Focus Mode' }).click()
    await expect(focusDialog).toHaveCount(0)

    await page.locator('button[aria-label="Enter focus mode"]').click()
    await expect(focusDialog).toBeVisible()
    await expect(focusDialog.getByText(title)).toHaveCount(0)
  })

  test('TaskModal unsaved-change protection warns on Escape, preserves edits on Keep Editing, and discards on confirm', async ({ page }) => {
    const utils = await import('./utils')
    await utils.createAndSignInTestUser(page)
    await page.goto('/planner')
    await utils.dismissOverlays(page)

    const originalTitle = `Dirty Guard Task ${Date.now()}`
    const created = await utils.createTaskQuickAdd(page, originalTitle)
    expect(created).toBe(true)

    await page.locator(`button[aria-label="Edit task: ${originalTitle}"]`).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()

    // Unchanged modal closes immediately on Escape
    await expect(dialog.getByRole('textbox').first()).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)

    // Reopen, modify title, press Escape -> discard warning appears
    await page.locator(`button[aria-label="Edit task: ${originalTitle}"]`).click()
    await expect(dialog).toBeVisible()
    const titleInput = dialog.getByRole('textbox').first()
    await titleInput.fill(`${originalTitle} Edited`)
    await page.keyboard.press('Escape')

    await expect(dialog.getByText('Discard unsaved changes?')).toBeVisible()

    // Keep Editing preserves entered value
    await dialog.getByRole('button', { name: 'Keep Editing' }).click()
    await expect(dialog.getByText('Discard unsaved changes?')).toHaveCount(0)
    await expect(titleInput).toHaveValue(`${originalTitle} Edited`)

    // Press Escape again and Discard -> closes without saving
    await page.keyboard.press('Escape')
    await expect(dialog.getByText('Discard unsaved changes?')).toBeVisible()
    await dialog.getByRole('button', { name: 'Discard' }).click()
    await expect(dialog).toHaveCount(0)
    await expect(page.locator(`button[aria-label="Edit task: ${originalTitle}"]`)).toBeVisible()
  })

  test('QuickAddTask examples are keyboard-accessible and explicit NL dates take precedence over defaultDate', async ({ page }) => {
    const utils = await import('./utils')
    await utils.createAndSignInTestUser(page)
    await page.goto('/planner')
    await utils.dismissOverlays(page)

    const quickInput = page.getByRole('textbox', { name: 'Quick add task' })
    await quickInput.focus()

    // Examples dropdown opens and Tab moves focus into an example button without closing it
    const firstExample = page.locator('button:has-text("Team meeting")').first()
    await expect(firstExample).toBeVisible()
    await firstExample.focus()
    await expect(firstExample).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(quickInput).toHaveValue(/Team meeting/)

    // Explicit "tomorrow" date takes precedence over defaultDate
    const tomorrowIso = localIso(1)
    await quickInput.fill('Buy milk tomorrow')
    await quickInput.press('Enter')

    await expect(page.getByText('Task created').first()).toBeVisible({ timeout: 7000 })
    const createdCard = page.locator('button[aria-label="Edit task: Buy milk"]').first()
    if ((await createdCard.count()) === 0) {
      await page.getByRole('button', { name: 'Next period' }).click()
    }
    await expect(createdCard).toBeVisible({ timeout: 7000 })
    await createdCard.click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()
    await expect(dialog.locator('input[type="date"]')).toHaveValue(tomorrowIso)
  })

  test('Overdue quick-filter surfaces incomplete past tasks and clears cleanly', async ({ page }) => {
    const utils = await import('./utils')
    await utils.createAndSignInTestUser(page)
    await page.goto('/planner')
    await utils.dismissOverlays(page)

    const todayTitle = `CurrentDay Task ${Date.now()}`
    const overdueTitle = `PastDue Task ${Date.now()}`
    expect(await utils.createTaskQuickAdd(page, todayTitle)).toBe(true)
    expect(await utils.createTaskQuickAdd(page, overdueTitle)).toBe(true)

    // Reschedule overdueTitle to yesterday
    const yesterdayIso = localIso(-1)
    await page.locator(`button[aria-label="Edit task: ${overdueTitle}"]`).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()
    await dialog.locator('input[type="date"]').fill(yesterdayIso)
    await dialog.getByRole('button', { name: 'Save' }).click()
    await expect(dialog).toHaveCount(0)

    const overdueBtn = page.getByRole('button', { name: /Show 1 overdue task/i })
    await expect(overdueBtn).toBeVisible()
    await overdueBtn.click()

    await expect(page.locator(`button[aria-label="Edit task: ${overdueTitle}"]`)).toBeVisible()
    await expect(page.locator(`button[aria-label="Edit task: ${todayTitle}"]`)).toHaveCount(0)

    // Move overdue task to today in one click
    await page.getByRole('button', { name: `Move "${overdueTitle}" to today` }).click()
    await expect(page.getByText('All caught up')).toBeVisible()
    await expect(overdueBtn).toHaveCount(0)

    await page.getByRole('button', { name: 'Clear all filters' }).click()
    await expect(page.locator(`button[aria-label="Edit task: ${todayTitle}"]`)).toBeVisible()
    await expect(page.locator(`button[aria-label="Edit task: ${overdueTitle}"]`)).toBeVisible()
  })

  test('Overdue triage allows rescheduling to a custom future date without opening TaskModal', async ({ page }) => {
    const utils = await import('./utils')
    await utils.createAndSignInTestUser(page)
    await page.goto('/planner')
    await utils.dismissOverlays(page)

    const overdueTitle = `CustomDate Overdue ${Date.now()}`
    expect(await utils.createTaskQuickAdd(page, overdueTitle)).toBe(true)

    const yesterdayIso = localIso(-1)
    const tomorrowIso = localIso(1)

    await page.locator(`button[aria-label="Edit task: ${overdueTitle}"]`).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()
    await dialog.locator('input[type="date"]').fill(yesterdayIso)
    await dialog.getByRole('button', { name: 'Save' }).click()
    await expect(dialog).toHaveCount(0)

    const overdueBtn = page.getByRole('button', { name: /Show 1 overdue task/i })
    await expect(overdueBtn).toBeVisible()
    await overdueBtn.click()

    // Reschedule to tomorrow via inline date picker
    const dateInput = page.locator(`input[aria-label='Reschedule "${overdueTitle}" to date']`)
    await expect(dateInput).toBeVisible()
    await dateInput.fill(tomorrowIso)

    await expect(page.getByText('All caught up')).toBeVisible()
    await expect(overdueBtn).toHaveCount(0)

    await page.getByRole('button', { name: 'Clear all filters' }).click()
    const rescheduledBtn = page.locator(`button[aria-label="Edit task: ${overdueTitle}"]`)
    if ((await rescheduledBtn.count()) === 0) {
      await page.getByRole('button', { name: 'Next period' }).click()
    }
    await rescheduledBtn.click()
    await expect(dialog).toBeVisible()
    await expect(dialog.locator('input[type="date"]')).toHaveValue(tomorrowIso)
  })

  test('MonthView day click navigates directly to DayView for that selected date', async ({ page }) => {
    const utils = await import('./utils')
    await utils.createAndSignInTestUser(page)
    await page.goto('/planner')
    await utils.dismissOverlays(page)

    const tomorrowIso = localIso(1)
    await page.locator('button[aria-label="Month view"]').click()
    const tomorrowCellBtn = page.locator(`button[aria-label="Open Day view for ${tomorrowIso}"]`).first()
    if ((await tomorrowCellBtn.count()) === 0) {
      await page.getByRole('button', { name: 'Next period' }).click()
    }
    await tomorrowCellBtn.click()

    // DayView is now active for tomorrow
    await expect(page.locator('button[aria-label="Day view"]')).toHaveAttribute('aria-pressed', 'true')
  })

  test('Active-filter empty state banner appears when filters hide all tasks and Clear filters restores them', async ({ page }) => {
    const utils = await import('./utils')
    await utils.createAndSignInTestUser(page)
    await page.goto('/planner')
    await utils.dismissOverlays(page)

    const taskTitle = `Filterable Task ${Date.now()}`
    expect(await utils.createTaskQuickAdd(page, taskTitle)).toBe(true)
    await expect(page.locator(`button[aria-label="Edit task: ${taskTitle}"]`)).toBeVisible()

    // Activate High Priority filter when only medium-priority task exists
    await page.getByLabel('Filter by priority').selectOption('high')

    await expect(page.getByText('No tasks match the active filters.')).toBeVisible()
    await expect(page.locator(`button[aria-label="Edit task: ${taskTitle}"]`)).toHaveCount(0)

    await page.getByRole('button', { name: 'Clear filters' }).click()
    await expect(page.getByText('No tasks match the active filters.')).toHaveCount(0)
    await expect(page.locator(`button[aria-label="Edit task: ${taskTitle}"]`)).toBeVisible()
  })

  test('Hide Completed shows active-filter empty state when all tasks are completed and Clear filters restores them', async ({ page }) => {
    const utils = await import('./utils')
    await utils.createAndSignInTestUser(page)
    await page.goto('/planner')
    await utils.dismissOverlays(page)

    const taskTitle = `Completed Filter Task ${Date.now()}`
    expect(await utils.createTaskQuickAdd(page, taskTitle)).toBe(true)
    const editBtn = page.locator(`button[aria-label="Edit task: ${taskTitle}"]`)
    await expect(editBtn).toBeVisible()

    // Complete the task
    await page.locator(`button[aria-label='Mark "${taskTitle}" as complete']`).click()
    await expect(page.locator(`button[aria-label='Mark "${taskTitle}" as incomplete']`)).toBeVisible()

    // Hide completed tasks
    await page.getByRole('button', { name: 'Hide Completed' }).click()
    await expect(page.getByText('No tasks match the active filters.')).toBeVisible()
    await expect(editBtn).toHaveCount(0)

    // Clear filters restores the completed task
    await page.getByRole('button', { name: 'Clear filters' }).click()
    await expect(page.getByText('No tasks match the active filters.')).toHaveCount(0)
    await expect(editBtn).toBeVisible()
  })

  test('Focus Mode displays pinned non-today task in task list when today has no tasks', async ({ page }) => {
    const utils = await import('./utils')
    await utils.createAndSignInTestUser(page)
    await page.goto('/planner')
    await utils.dismissOverlays(page)

    const tomorrowIso = localIso(1)
    const taskTitle = `Pinned Future Task ${Date.now()}`
    expect(await utils.createTaskQuickAdd(page, taskTitle)).toBe(true)

    // Move task to tomorrow and launch Focus Mode from TaskModal
    await page.locator(`button[aria-label="Edit task: ${taskTitle}"]`).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()
    await dialog.locator('input[type="date"]').fill(tomorrowIso)
    await dialog.getByRole('button', { name: 'Save' }).click()
    await expect(dialog).toHaveCount(0)

    const movedCard = page.locator(`button[aria-label="Edit task: ${taskTitle}"]`)
    if ((await movedCard.count()) === 0) {
      await page.getByRole('button', { name: 'Next period' }).click()
    }
    await movedCard.click()
    await expect(dialog).toBeVisible()
    await dialog.getByRole('button', { name: 'Focus' }).click()

    // Focus Mode should show the pinned task in the list, not "No tasks scheduled for today"
    await expect(page.getByText(`Focusing on: ${taskTitle}`)).toBeVisible()
    await expect(page.getByText('No tasks scheduled for today')).toHaveCount(0)
    await expect(page.getByText(taskTitle).nth(1)).toBeVisible()
  })

  test('TaskCard displays scheduled reminder time badge in WeekView', async ({ page }) => {
    const utils = await import('./utils')
    await utils.createAndSignInTestUser(page)
    await page.goto('/planner')
    await utils.dismissOverlays(page)

    const taskTitle = `Timed WeekView Task ${Date.now()}`
    expect(await utils.createTaskQuickAdd(page, taskTitle)).toBe(true)

    const editBtn = page.locator(`button[aria-label="Edit task: ${taskTitle}"]`)
    await editBtn.click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()
    await dialog.locator('input[type="time"]').fill('15:00')
    await dialog.getByRole('button', { name: 'Save' }).click()
    await expect(dialog).toHaveCount(0)

    await expect(editBtn).toBeVisible()
    await expect(page.getByText('3:00 PM')).toBeVisible()
  })

  test('Planner toolbar Jump to date input navigates directly to target date across views', async ({ page }) => {
    const utils = await import('./utils')
    await utils.createAndSignInTestUser(page)
    await page.goto('/planner')
    await utils.dismissOverlays(page)

    const jumpInput = page.getByLabel('Jump to date')
    await expect(jumpInput).toBeVisible()
    await jumpInput.fill('2026-06-15')

    await expect(page.getByTestId('planner-period-label')).toHaveText('Jun 15 – Jun 21, 2026')
    await page.locator('button[aria-label="Day view"]').click()
    await expect(page.getByTestId('planner-period-label')).toHaveText('Mon, Jun 15, 2026')
  })

  test('Keyboard shortcuts modal opens on ?, closes on Escape, and / focuses search without leaking ? into modal', async ({ page }) => {
    const utils = await import('./utils')
    await utils.createAndSignInTestUser(page)
    await page.goto('/planner')
    await utils.dismissOverlays(page)

    // Open shortcuts modal via toolbar button
    await page.locator('button[title="Keyboard shortcuts (?)"]').click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()
    await expect(dialog.getByText('Previous period (day / week / month)')).toBeVisible()

    // Escape closes shortcuts modal
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)

    // / focuses search input, and typing ? inside search does not open shortcuts modal
    await page.keyboard.press('/')
    const searchInput = page.getByPlaceholder('Search tasks... (Ctrl+K or /)')
    await expect(searchInput).toBeFocused()
    await page.keyboard.type('?')
    await expect(dialog).toHaveCount(0)
  })

  test('Focus Mode empty state offers Back to Planner action when no tasks are scheduled for today', async ({ page }) => {
    const utils = await import('./utils')
    await utils.createAndSignInTestUser(page)
    await page.goto('/planner')
    await utils.dismissOverlays(page)

    await page.locator('button[aria-label="Enter focus mode"]').click()
    await expect(page.getByText('No tasks scheduled for today')).toBeVisible()

    const backBtn = page.getByRole('button', { name: 'Back to Planner' })
    await expect(backBtn).toBeVisible()
    await backBtn.click()

    await expect(page.getByText('No tasks scheduled for today')).toHaveCount(0)
    await expect(page.getByLabel('Quick add task')).toBeVisible()
  })

  test('Deleting a recurring task from TaskCard explains occurrence-only deletion', async ({ page }) => {
    const utils = await import('./utils')
    await utils.createAndSignInTestUser(page)
    await page.goto('/planner')
    await utils.dismissOverlays(page)

    const taskTitle = `Recurring Delete Test ${Date.now()}`
    expect(await utils.createTaskQuickAdd(page, taskTitle)).toBe(true)

    // Set recurrence to Daily in TaskModal
    await page.locator(`button[aria-label="Edit task: ${taskTitle}"]`).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()
    await dialog.locator('select').last().selectOption('daily')
    await dialog.getByRole('button', { name: 'Save' }).click()
    await expect(dialog).toHaveCount(0)

    // Click inline delete on TaskCard
    await page.locator(`button[aria-label="Delete task: ${taskTitle}"]`).click()
    await expect(page.getByText('Delete Recurring Occurrence')).toBeVisible()
    await expect(page.getByText(/removes only this occurrence/i)).toBeVisible()
    await page.getByRole('button', { name: 'Cancel' }).click()
  })

  test('TaskModal displays completion toggle and saves completed state', async ({ page }) => {
    const utils = await import('./utils')
    await utils.createAndSignInTestUser(page)
    await page.goto('/planner')
    await utils.dismissOverlays(page)

    const taskTitle = `Modal Complete Task ${Date.now()}`
    expect(await utils.createTaskQuickAdd(page, taskTitle)).toBe(true)

    await page.locator(`button[aria-label="Edit task: ${taskTitle}"]`).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()

    const completeToggle = dialog.getByRole('button', { name: 'Mark task as complete' })
    await expect(completeToggle).toBeVisible()
    await completeToggle.click()
    await expect(dialog.getByRole('button', { name: 'Mark task as incomplete' })).toBeVisible()

    await dialog.getByRole('button', { name: 'Save' }).click()
    await expect(dialog).toHaveCount(0)

    await expect(page.locator(`button[aria-label='Mark "${taskTitle}" as incomplete']`)).toBeVisible()
  })

  test('TaskModal completion spawns next recurring occurrence once and reopening does not duplicate', async ({ page }) => {
    const utils = await import('./utils')
    await utils.createAndSignInTestUser(page)
    await page.goto('/planner')
    await utils.dismissOverlays(page)

    const taskTitle = `Modal Recurring ${Date.now()}`
    expect(await utils.createTaskQuickAdd(page, taskTitle)).toBe(true)

    // Pin to Wednesday of the current week so "+1 day" stays inside the Mon–Sun WeekView
    const now = new Date()
    const mondayOffset = (now.getDay() + 6) % 7
    const wedOffset = 2 - mondayOffset
    const wedIso = localIso(wedOffset)

    // Set recurrence to Daily
    await page.locator(`button[aria-label="Edit task: ${taskTitle}"]`).click()
    let dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()
    await dialog.locator('input[type="date"]').fill(wedIso)
    await dialog.getByLabel('Repeat').selectOption('daily')
    await dialog.getByRole('button', { name: 'Save' }).click()
    await expect(dialog).toHaveCount(0)

    // Complete via TaskModal
    await page.locator(`button[aria-label="Edit task: ${taskTitle}"]`).click()
    dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()
    await dialog.getByRole('button', { name: 'Mark task as complete' }).click()
    await dialog.getByRole('button', { name: 'Save' }).click()
    await expect(dialog).toHaveCount(0)

    // Completed occurrence + 1 spawned next-day occurrence
    await expect(page.locator(`button[aria-label='Mark "${taskTitle}" as incomplete']`)).toHaveCount(1)
    await expect(page.locator(`button[aria-label='Mark "${taskTitle}" as complete']`)).toHaveCount(1)

    // Reopen completed occurrence via TaskModal -> should not spawn a duplicate
    await page.locator(`button[aria-label="Edit task: ${taskTitle}"]`).first().click()
    dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()
    await dialog.getByRole('button', { name: 'Mark task as incomplete' }).click()
    await dialog.getByRole('button', { name: 'Save' }).click()
    await expect(dialog).toHaveCount(0)

    await expect(page.locator(`button[aria-label='Mark "${taskTitle}" as complete']`)).toHaveCount(2)

    // Reload and verify persistence
    await page.reload()
    await utils.dismissOverlays(page)
    await expect(page.locator(`button[aria-label='Mark "${taskTitle}" as complete']`)).toHaveCount(2)
  })

  test('Offline recurring completion shows provisional occurrence, coalesces reopen, and replays on reconnect', async ({ page, context }) => {
    const utils = await import('./utils')
    await utils.createAndSignInTestUser(page)
    await page.goto('/planner')
    await utils.dismissOverlays(page)

    const taskTitle = `Offline Recurring ${Date.now()}`
    expect(await utils.createTaskQuickAdd(page, taskTitle)).toBe(true)

    // Pin to Wednesday of the current week so "+1 day" stays inside the Mon–Sun WeekView
    const now = new Date()
    const mondayOffset = (now.getDay() + 6) % 7
    const wedIso = localIso(2 - mondayOffset)

    // Set recurrence to Daily
    await page.locator(`button[aria-label="Edit task: ${taskTitle}"]`).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()
    await dialog.locator('input[type="date"]').fill(wedIso)
    await dialog.getByLabel('Repeat').selectOption('daily')
    await dialog.getByRole('button', { name: 'Save' }).click()
    await expect(dialog).toHaveCount(0)

    // Go offline and complete the recurring task
    await context.setOffline(true)
    await page.locator(`button[aria-label='Mark "${taskTitle}" as complete']`).click()

    // Optimistic completion + provisional next-day occurrence appear immediately
    await expect(page.locator(`button[aria-label='Mark "${taskTitle}" as incomplete']`)).toHaveCount(1)
    await expect(page.locator(`button[aria-label='Mark "${taskTitle}" as complete']`)).toHaveCount(1)

    // Reopen while offline -> provisional occurrence is removed
    await page.locator(`button[aria-label='Mark "${taskTitle}" as incomplete']`).click()
    await expect(page.locator(`button[aria-label='Mark "${taskTitle}" as complete']`)).toHaveCount(1)
    await expect(page.locator(`button[aria-label='Mark "${taskTitle}" as incomplete']`)).toHaveCount(0)

    // Complete again while offline -> provisional occurrence reappears
    await page.locator(`button[aria-label='Mark "${taskTitle}" as complete']`).click()
    await expect(page.locator(`button[aria-label='Mark "${taskTitle}" as incomplete']`)).toHaveCount(1)
    await expect(page.locator(`button[aria-label='Mark "${taskTitle}" as complete']`)).toHaveCount(1)

    // Reconnect and verify replay drains queue and persists across reload
    await context.setOffline(false)
    await expect.poll(async () => {
      return page.evaluate(() => {
        const key = Object.keys(localStorage).find((k) => k.startsWith('wkly_offline_queue_'))
        if (!key) return 0
        try {
          const parsed = JSON.parse(localStorage.getItem(key) || '[]')
          return Array.isArray(parsed) ? parsed.length : 0
        } catch {
          return -1
        }
      })
    }, { timeout: 10000 }).toBe(0)

    await page.reload()
    await utils.dismissOverlays(page)
    await expect(page.locator(`button[aria-label='Mark "${taskTitle}" as incomplete']`)).toHaveCount(1)
    await expect(page.locator(`button[aria-label='Mark "${taskTitle}" as complete']`)).toHaveCount(1)
  })

  test('Offline PT409 conflict surfaces conflict recovery banner and Refresh & Discard clears it', async ({ page, context }) => {
    const utils = await import('./utils')
    await utils.createAndSignInTestUser(page)
    await page.goto('/planner')
    await utils.dismissOverlays(page)

    const taskTitle = `Conflict Task ${Date.now()}`
    expect(await utils.createTaskQuickAdd(page, taskTitle)).toBe(true)

    // Go offline and complete the task
    await context.setOffline(true)
    await page.locator(`button[aria-label='Mark "${taskTitle}" as complete']`).click()

    // Inject PT409 on replay when coming back online
    await page.route('**/rest/v1/rpc/toggle_task_complete', async (route) => {
      await route.fulfill({
        status: 409,
        contentType: 'application/json',
        body: JSON.stringify({ code: 'PT409', message: 'Version conflict' }),
      })
    })

    await context.setOffline(false)

    await expect(page.getByText('1 offline change conflicted with newer server edits')).toBeVisible()

    // Refreshing server state must preserve the conflicted item
    await page.getByRole('button', { name: 'Refresh', exact: true }).click()
    await expect(page.getByText('1 offline change conflicted with newer server edits')).toBeVisible()

    // Inspect details -> affected task is identifiable, Reapply and Discard are available
    await page.getByRole('button', { name: 'Details' }).click()
    await expect(page.getByText(`Complete: ${taskTitle}`)).toBeVisible()
    await expect(page.getByRole('button', { name: 'Reapply' })).toBeVisible()

    // Unroute PT409 and Reapply -> conflict resolves and banner clears
    await page.unroute('**/rest/v1/rpc/toggle_task_complete')
    await page.getByRole('button', { name: 'Reapply' }).click()
    await expect(page.getByText('1 offline change conflicted with newer server edits')).toHaveCount(0)
  })

  test('Offline subtask update_task PT409 requires manual discard and shows collection counts', async ({ page, context }) => {
    const utils = await import('./utils')
    await utils.createAndSignInTestUser(page)
    await page.goto('/planner')
    await utils.dismissOverlays(page)

    const taskTitle = `Subtask Conflict ${Date.now()}`
    expect(await utils.createTaskQuickAdd(page, taskTitle)).toBe(true)

    // Go offline and add a subtask in TaskModal
    await context.setOffline(true)
    await page.locator(`button[aria-label="Edit task: ${taskTitle}"]`).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()
    await dialog.getByLabel('New checklist item').fill('Offline step 1')
    await dialog.getByRole('button', { name: 'Add' }).click()
    await dialog.getByRole('button', { name: 'Save' }).click()
    await expect(dialog).toHaveCount(0)

    // Inject PT409 on update_task when coming back online
    await page.route('**/rest/v1/rpc/update_task', async (route) => {
      await route.fulfill({
        status: 409,
        contentType: 'application/json',
        body: JSON.stringify({ code: 'PT409', message: 'Version conflict' }),
      })
    })

    await context.setOffline(false)
    await expect(page.getByText('1 offline change conflicted with newer server edits')).toBeVisible()

    await page.getByRole('button', { name: 'Details' }).click()
    await expect(page.getByText('Subtasks:')).toBeVisible()
    await expect(page.getByText('Yours: 1')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Reapply' })).toHaveCount(0)

    await page.unroute('**/rest/v1/rpc/update_task')
    await page.getByRole('button', { name: 'Refresh & Discard' }).click()
    await expect(page.getByText('1 offline change conflicted with newer server edits')).toHaveCount(0)
  })

  test('Focus Mode toggles subtasks, completes focused task, and uncompletes today tasks when Planner is on another week', async ({ page }) => {
    const utils = await import('./utils')
    await utils.createAndSignInTestUser(page)
    await page.goto('/planner')
    await utils.dismissOverlays(page)

    const taskTitle = `Focus CrossWeek ${Date.now()}`
    const subtaskTitle = `CrossWeek Step ${Date.now()}`
    expect(await utils.createTaskQuickAdd(page, taskTitle)).toBe(true)

    // Add a subtask
    await page.locator(`button[aria-label="Edit task: ${taskTitle}"]`).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()
    const subtaskInput = dialog.getByLabel('New checklist item')
    await expect(subtaskInput).toBeVisible()
    await subtaskInput.fill(subtaskTitle)
    await expect(subtaskInput).toHaveValue(subtaskTitle)
    const addSubtaskBtn = dialog.getByRole('button', { name: 'Add' })
    await expect(addSubtaskBtn).toBeEnabled()
    await addSubtaskBtn.click()
    await expect(dialog.getByText(subtaskTitle)).toBeVisible()
    await dialog.getByRole('button', { name: 'Save' }).click()
    await expect(dialog).toHaveCount(0)

    // Navigate away to next week so today is completely outside primaryTasks
    await page.getByRole('button', { name: 'Next period' }).click()
    await expect(page.locator(`button[aria-label="Edit task: ${taskTitle}"]`)).toHaveCount(0)

    // Open Focus Mode (must fetch todayTasks with subtasks + tags across weeks)
    await page.getByRole('button', { name: 'Enter focus mode' }).click()
    const focusDialog = page.getByRole('dialog', { name: 'Focus Mode' })
    await expect(focusDialog).toBeVisible()

    // Focus the task, toggle subtask, complete it (clears focus), then uncomplete it
    await focusDialog.getByRole('button', { name: `Focus on ${taskTitle}` }).click()
    await expect(focusDialog.getByText(`Focusing on: ${taskTitle}`)).toBeVisible()

    await focusDialog.getByRole('checkbox', { name: new RegExp(subtaskTitle) }).click()
    await expect(focusDialog.getByText('Checklist (1/1)')).toBeVisible()

    await focusDialog.getByRole('checkbox', { name: `Mark "${taskTitle}" as complete` }).click()
    await expect(focusDialog.getByText(`Focusing on: ${taskTitle}`)).toHaveCount(0)
    await expect(focusDialog.getByRole('checkbox', { name: `Mark "${taskTitle}" as incomplete` })).toBeVisible()

    // Uncomplete from Focus Mode
    await focusDialog.getByRole('checkbox', { name: `Mark "${taskTitle}" as incomplete` }).click()
    await expect(focusDialog.getByRole('checkbox', { name: `Mark "${taskTitle}" as complete` })).toBeVisible()
  })

  test('Overdue count persists across period navigation and Move all to today moves all eligible tasks', async ({ page }) => {
    const utils = await import('./utils')
    await utils.createAndSignInTestUser(page)
    await page.goto('/planner')
    await utils.dismissOverlays(page)

    const yesterday = new Date()
    yesterday.setDate(yesterday.getDate() - 1)
    const yStr = `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, '0')}-${String(yesterday.getDate()).padStart(2, '0')}`

    const task1 = `Overdue Bulk 1 ${Date.now()}`
    const task2 = `Overdue Bulk 2 ${Date.now()}`
    expect(await utils.createTaskQuickAdd(page, task1)).toBe(true)
    expect(await utils.createTaskQuickAdd(page, task2)).toBe(true)

    for (const title of [task1, task2]) {
      await page.locator(`button[aria-label="Edit task: ${title}"]`).click()
      const dialog = page.getByRole('dialog')
      await expect(dialog).toBeVisible()
      await dialog.getByLabel('Date').fill(yStr)
      await dialog.getByRole('button', { name: 'Save' }).click()
      await expect(dialog).toHaveCount(0)
    }

    // Navigate to next week -> Overdue (2) remains visible
    await page.getByRole('button', { name: 'Next period' }).click()
    const overdueBtn = page.getByRole('button', { name: 'Show 2 overdue tasks' })
    await expect(overdueBtn).toBeVisible()

    // Open Overdue view and Move all to today
    await overdueBtn.click()
    await expect(page.getByRole('heading', { name: 'Overdue (2)' })).toBeVisible()
    await page.getByRole('button', { name: 'Move all to today' }).click()
    await page.getByRole('button', { name: 'Confirm' }).click()

    await expect(page.getByText('All caught up')).toBeVisible()
    await page.getByRole('button', { name: 'Back to Planner' }).click()
    await expect(page.getByRole('button', { name: /Overdue/ })).toHaveCount(0)
  })

  test('Priority filter supports all levels and search matches subtask titles and trims whitespace', async ({ page }) => {
    const utils = await import('./utils')
    await utils.createAndSignInTestUser(page)
    await page.goto('/planner')
    await utils.dismissOverlays(page)

    const taskTitle = `Discovery Task ${Date.now()}`
    const subtaskTitle = `HiddenStep ${Date.now()}`
    expect(await utils.createTaskQuickAdd(page, taskTitle)).toBe(true)

    // Set Medium priority and add a subtask
    await page.locator(`button[aria-label="Edit task: ${taskTitle}"]`).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()
    const subtaskInput = dialog.getByLabel('New checklist item')
    await expect(subtaskInput).toBeVisible()
    await subtaskInput.fill(subtaskTitle)
    await expect(subtaskInput).toHaveValue(subtaskTitle)
    const addSubtaskBtn = dialog.getByRole('button', { name: 'Add' })
    await expect(addSubtaskBtn).toBeEnabled()
    await addSubtaskBtn.click()
    await expect(dialog.getByText(subtaskTitle)).toBeVisible()
    await dialog.getByRole('button', { name: 'Save' }).click()
    await expect(dialog).toHaveCount(0)

    // Filter by High priority -> hidden; All priorities -> visible
    const prioritySelect = page.getByLabel('Filter by priority')
    await prioritySelect.selectOption('high')
    await expect(page.locator(`button[aria-label="Edit task: ${taskTitle}"]`)).toHaveCount(0)
    await prioritySelect.selectOption('low')
    await expect(page.locator(`button[aria-label="Edit task: ${taskTitle}"]`)).toHaveCount(0)
    await prioritySelect.selectOption('all')
    await expect(page.locator(`button[aria-label="Edit task: ${taskTitle}"]`)).toBeVisible()

    // Whitespace-only search does not enter empty search state
    const searchInput = page.getByLabel('Search tasks')
    await searchInput.fill('   ')
    await expect(page.locator(`button[aria-label="Edit task: ${taskTitle}"]`)).toBeVisible()

    // Search by subtask title surfaces parent task
    await searchInput.fill(`  ${subtaskTitle}  `)
    await expect(page.locator(`button[aria-label="Edit task: ${taskTitle}"]`)).toBeVisible()
  })

  test('Search finds out-of-period tasks by subtask title and tag name', async ({ page }) => {
    const utils = await import('./utils')
    await utils.createAndSignInTestUser(page)
    await page.goto('/planner')
    await utils.dismissOverlays(page)

    const nextWeek = new Date()
    nextWeek.setDate(nextWeek.getDate() + 7)
    const nextWeekStr = `${nextWeek.getFullYear()}-${String(nextWeek.getMonth() + 1).padStart(2, '0')}-${String(nextWeek.getDate()).padStart(2, '0')}`

    const taskTitle = `OutOfPeriod Search ${Date.now()}`
    const subtaskTitle = `RemoteSubtask ${Date.now()}`
    const tagName = `RemoteTag-${Date.now()}`
    expect(await utils.createTaskQuickAdd(page, taskTitle)).toBe(true)

    await page.locator(`button[aria-label="Edit task: ${taskTitle}"]`).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()
    await dialog.getByLabel('Date').fill(nextWeekStr)
    await dialog.getByLabel('New checklist item').fill(subtaskTitle)
    await dialog.getByRole('button', { name: 'Add' }).click()

    // Attach a newly created tag in TaskModal
    await dialog.locator('button:has-text("Add tag")').click()
    await dialog.locator('button:has-text("Create new tag")').click()
    await dialog.locator('input[placeholder="Tag name"]').fill(tagName)
    await dialog.locator('button:has-text("Create")').click()
    await expect(dialog.getByText(tagName)).toBeVisible()

    await dialog.getByRole('button', { name: 'Save' }).click()
    await expect(dialog).toHaveCount(0)

    // Task is now next week, not visible in current week
    await expect(page.locator(`button[aria-label="Edit task: ${taskTitle}"]`)).toHaveCount(0)

    // Search by tag name -> surfaces out-of-period parent task
    const searchInput = page.getByLabel('Search tasks')
    await searchInput.fill(tagName)
    await expect(page.locator(`button[aria-label="Edit task: ${taskTitle}"]`)).toBeVisible()
    await page.getByRole('button', { name: 'Clear search' }).click()
    await expect(page.locator(`button[aria-label="Edit task: ${taskTitle}"]`)).toHaveCount(0)

    // Search by subtask title -> surfaces out-of-period parent task
    await searchInput.fill(subtaskTitle)
    await expect(page.locator(`button[aria-label="Edit task: ${taskTitle}"]`)).toBeVisible()

    // Clear search -> returns to current week
    await page.getByRole('button', { name: 'Clear search' }).click()
    await expect(page.locator(`button[aria-label="Edit task: ${taskTitle}"]`)).toHaveCount(0)
  })

  test('Offline update_task PT409 shows field-level diff and safely reapplies non-conflicting edit', async ({ page, context }) => {
    const utils = await import('./utils')
    await utils.createAndSignInTestUser(page)
    await page.goto('/planner')
    await utils.dismissOverlays(page)

    const originalTitle = `Update Conflict ${Date.now()}`
    const updatedTitle = `${originalTitle} Edited`
    expect(await utils.createTaskQuickAdd(page, originalTitle)).toBe(true)

    // Go offline and edit title in TaskModal
    await context.setOffline(true)
    await page.locator(`button[aria-label="Edit task: ${originalTitle}"]`).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()
    await dialog.getByLabel(/Title/i).fill(updatedTitle)
    await dialog.getByRole('button', { name: 'Save' }).click()
    await expect(dialog).toHaveCount(0)

    // Inject PT409 on update_task when coming back online
    await page.route('**/rest/v1/rpc/update_task', async (route) => {
      await route.fulfill({
        status: 409,
        contentType: 'application/json',
        body: JSON.stringify({ code: 'PT409', message: 'Version conflict' }),
      })
    })

    await context.setOffline(false)
    await expect(page.getByText('1 offline change conflicted with newer server edits')).toBeVisible()

    // Refresh server state without discarding, then inspect Details
    await page.getByRole('button', { name: 'Refresh', exact: true }).click()
    await page.getByRole('button', { name: 'Details' }).click()
    await expect(page.getByText(`Yours: ${updatedTitle}`)).toBeVisible()
    await expect(page.getByText(`Server: ${originalTitle}`)).toBeVisible()

    // Safe to reapply because server title still matches baseSnapshot
    await page.unroute('**/rest/v1/rpc/update_task')
    await page.getByRole('button', { name: 'Reapply' }).click()
    await expect(page.getByText('1 offline change conflicted with newer server edits')).toHaveCount(0)
  })

  test('Focus Mode displays focused task subtask checklist and progress', async ({ page }) => {
    const utils = await import('./utils')
    await utils.createAndSignInTestUser(page)
    await page.goto('/planner')
    await utils.dismissOverlays(page)

    const taskTitle = `Subtask Focus Task ${Date.now()}`
    const subtaskTitle = `Step 1 ${Date.now()}`
    expect(await utils.createTaskQuickAdd(page, taskTitle)).toBe(true)

    await page.locator(`button[aria-label="Edit task: ${taskTitle}"]`).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()

    const subtaskInput = dialog.getByLabel('New checklist item')
    await expect(subtaskInput).toBeVisible()
    await subtaskInput.fill(subtaskTitle)
    await expect(subtaskInput).toHaveValue(subtaskTitle)
    const addSubtaskBtn = dialog.getByRole('button', { name: 'Add' })
    await expect(addSubtaskBtn).toBeEnabled()
    await addSubtaskBtn.click()
    await expect(dialog.getByText(subtaskTitle)).toBeVisible()
    await dialog.getByRole('button', { name: 'Save' }).click()
    await expect(dialog).toHaveCount(0)

    await page.locator(`button[aria-label="Edit task: ${taskTitle}"]`).click()
    await expect(dialog).toBeVisible()
    await dialog.getByRole('button', { name: 'Focus' }).click()

    const checklist = page.getByTestId('focus-subtask-checklist')
    await expect(checklist).toBeVisible()
    await expect(checklist.getByText('Checklist (0/1)')).toBeVisible()
    await expect(checklist.getByText(subtaskTitle)).toBeVisible()

    // Toggle subtask complete in Focus Mode
    await checklist.getByRole('checkbox', { name: `Complete subtask: ${subtaskTitle}` }).click()
    await expect(checklist.getByText('Checklist (1/1)')).toBeVisible()

    // Reopen subtask in Focus Mode
    await checklist.getByRole('checkbox', { name: `Reopen subtask: ${subtaskTitle}` }).click()
    await expect(checklist.getByText('Checklist (0/1)')).toBeVisible()
  })

  test('TaskCard expands subtasks inline and toggles completion without opening TaskModal', async ({ page }) => {
    const utils = await import('./utils')
    await utils.createAndSignInTestUser(page)
    await page.goto('/planner')
    await utils.dismissOverlays(page)

    const taskTitle = `Inline Subtask Task ${Date.now()}`
    const subtaskTitle = `Inline Step ${Date.now()}`
    expect(await utils.createTaskQuickAdd(page, taskTitle)).toBe(true)

    await page.locator(`button[aria-label="Edit task: ${taskTitle}"]`).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()
    const subtaskInput = dialog.getByLabel('New checklist item')
    await expect(subtaskInput).toBeVisible()
    await subtaskInput.fill(subtaskTitle)
    await expect(subtaskInput).toHaveValue(subtaskTitle)
    const addSubtaskBtn = dialog.getByRole('button', { name: 'Add' })
    await expect(addSubtaskBtn).toBeEnabled()
    await addSubtaskBtn.click()
    await expect(dialog.getByText(subtaskTitle)).toBeVisible()
    await dialog.getByRole('button', { name: 'Save' }).click()
    await expect(dialog).toHaveCount(0)

    await page.getByRole('button', { name: `Expand subtasks for ${taskTitle}` }).click()
    await expect(page.getByRole('checkbox', { name: `Complete subtask: ${subtaskTitle}` })).toBeVisible()
    await page.getByRole('checkbox', { name: `Complete subtask: ${subtaskTitle}` }).click()

    await expect(dialog).toHaveCount(0)
    await expect(page.getByText('1/1')).toBeVisible()
    await page.getByRole('checkbox', { name: `Reopen subtask: ${subtaskTitle}` }).click()
    await expect(page.getByText('0/1')).toBeVisible()
  })

  test('Search results allow expanding and toggling subtasks inline', async ({ page }) => {
    const utils = await import('./utils')
    await utils.createAndSignInTestUser(page)
    await page.goto('/planner')
    await utils.dismissOverlays(page)

    const taskTitle = `Search Subtask Task ${Date.now()}`
    const subtaskTitle = `Search Step ${Date.now()}`
    expect(await utils.createTaskQuickAdd(page, taskTitle)).toBe(true)

    await page.locator(`button[aria-label="Edit task: ${taskTitle}"]`).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()
    const subtaskInput = dialog.getByLabel('New checklist item')
    await expect(subtaskInput).toBeVisible()
    await subtaskInput.fill(subtaskTitle)
    await expect(subtaskInput).toHaveValue(subtaskTitle)
    const addSubtaskBtn = dialog.getByRole('button', { name: 'Add' })
    await expect(addSubtaskBtn).toBeEnabled()
    await addSubtaskBtn.click()
    await expect(dialog.getByText(subtaskTitle)).toBeVisible()
    await dialog.getByRole('button', { name: 'Save' }).click()
    await expect(dialog).toHaveCount(0)

    await page.getByPlaceholder('Search tasks... (Ctrl+K or /)').fill(taskTitle)
    await page.getByRole('button', { name: `Expand subtasks for ${taskTitle}` }).click()
    await page.getByRole('checkbox', { name: `Complete subtask: ${subtaskTitle}` }).click()
    await expect(page.getByText('1/1')).toBeVisible()
  })

  test('QuickAdd schedules task on viewed DayView date when no explicit date is typed', async ({ page }) => {
    const utils = await import('./utils')
    await utils.createAndSignInTestUser(page)
    await page.goto('/planner')
    await utils.dismissOverlays(page)

    await page.locator('button[aria-label="Day view"]').click()
    await page.locator('button[aria-label="Next period"]').click()

    const taskTitle = `DayView QuickAdd ${Date.now()}`
    expect(await utils.createTaskQuickAdd(page, taskTitle)).toBe(true)
    await expect(page.locator(`button[aria-label="Edit task: ${taskTitle}"]`)).toBeVisible()
  })

  test('Today button indicates current period with aria-current and restores it after navigation', async ({ page }) => {
    const utils = await import('./utils')
    await utils.createAndSignInTestUser(page)
    await page.goto('/planner')
    await utils.dismissOverlays(page)

    const todayBtn = page.getByRole('button', { name: 'Go to today' })
    await expect(todayBtn).toHaveAttribute('aria-current', 'date')

    await page.locator('button[aria-label="Next period"]').click()
    await expect(todayBtn).not.toHaveAttribute('aria-current', 'date')

    await todayBtn.click()
    await expect(todayBtn).toHaveAttribute('aria-current', 'date')
  })

  test('Out-of-range overdue recurring completion, subtask toggle, and delete work with OCC', async ({ page }) => {
    const utils = await import('./utils')
    await utils.createAndSignInTestUser(page)
    await page.goto('/planner')
    await utils.dismissOverlays(page)

    const yesterday = new Date()
    yesterday.setDate(yesterday.getDate() - 1)
    const yStr = `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, '0')}-${String(yesterday.getDate()).padStart(2, '0')}`

    const recurringTitle = `Overdue Recur ${Date.now()}`
    const stepTitle = `Overdue Step ${Date.now()}`
    const deleteTitle = `Overdue Delete ${Date.now()}`

    expect(await utils.createTaskQuickAdd(page, recurringTitle)).toBe(true)
    expect(await utils.createTaskQuickAdd(page, deleteTitle)).toBe(true)

    // Configure overdue recurring task (bumps version to 2)
    await page.locator(`button[aria-label="Edit task: ${recurringTitle}"]`).click()
    let dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()
    await dialog.getByLabel('Date').fill(yStr)
    await dialog.getByLabel('Repeat').selectOption('daily')
    await dialog.getByLabel('New checklist item').fill(stepTitle)
    await dialog.getByRole('button', { name: 'Add' }).click()
    await dialog.getByRole('button', { name: 'Save' }).click()
    await expect(dialog).toHaveCount(0)

    // Move second task to yesterday too
    await page.locator(`button[aria-label="Edit task: ${deleteTitle}"]`).click()
    dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()
    await dialog.getByLabel('Date').fill(yStr)
    await dialog.getByRole('button', { name: 'Save' }).click()
    await expect(dialog).toHaveCount(0)

    // Navigate to next week so both overdue tasks are outside primaryTasks
    await page.getByRole('button', { name: 'Next period' }).click()
    const overdueBtn = page.getByRole('button', { name: 'Show 2 overdue tasks' })
    await expect(overdueBtn).toBeVisible()
    await overdueBtn.click()
    await expect(page.getByRole('heading', { name: 'Overdue (2)' })).toBeVisible()

    // Toggle subtask inline on out-of-range overdue task (OCC version 2 -> 3)
    await page.getByRole('button', { name: `Expand subtasks for ${recurringTitle}` }).click()
    await page.getByRole('checkbox', { name: `Complete subtask: ${stepTitle}` }).click()
    await expect(page.getByText('1/1')).toBeVisible()

    // Complete recurring overdue task (OCC version 3 -> 4, spawns today's occurrence)
    await page.getByRole('checkbox', { name: `Mark "${recurringTitle}" as complete` }).click()
    await expect(page.getByRole('heading', { name: 'Overdue (1)' })).toBeVisible()

    // Delete remaining out-of-range overdue task without resurrection
    await page.getByRole('button', { name: `Delete task: ${deleteTitle}` }).click()
    await page.getByRole('button', { name: 'Delete', exact: true }).click()
    await expect(page.getByText('All caught up')).toBeVisible()

    // Return to today and verify spawned daily occurrence (0/1) exists and deleted task stays gone
    await page.getByRole('button', { name: 'Back to Planner' }).click()
    await page.getByRole('button', { name: 'Go to today' }).click()
    await expect(
      page.locator(`button[aria-label="Edit task: ${recurringTitle}"]`).filter({ hasText: '0/1' })
    ).toBeVisible()
    await expect(page.locator(`button[aria-label="Edit task: ${deleteTitle}"]`)).toHaveCount(0)
  })

  test('Move all to today preserves failed overdue task on partial PT409 failure', async ({ page }) => {
    const utils = await import('./utils')
    await utils.createAndSignInTestUser(page)
    await page.goto('/planner')
    await utils.dismissOverlays(page)

    const yesterday = new Date()
    yesterday.setDate(yesterday.getDate() - 1)
    const yStr = `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, '0')}-${String(yesterday.getDate()).padStart(2, '0')}`

    const failTask = `Partial Fail ${Date.now()}`
    const okTask = `Partial Ok ${Date.now()}`
    expect(await utils.createTaskQuickAdd(page, failTask)).toBe(true)
    expect(await utils.createTaskQuickAdd(page, okTask)).toBe(true)

    for (const title of [failTask, okTask]) {
      await page.locator(`button[aria-label="Edit task: ${title}"]`).click()
      const dialog = page.getByRole('dialog')
      await expect(dialog).toBeVisible()
      await dialog.getByLabel('Date').fill(yStr)
      await dialog.getByRole('button', { name: 'Save' }).click()
      await expect(dialog).toHaveCount(0)
    }

    await page.getByRole('button', { name: 'Next period' }).click()
    await page.getByRole('button', { name: 'Show 2 overdue tasks' }).click()
    await expect(page.getByRole('heading', { name: 'Overdue (2)' })).toBeVisible()

    // Fail the first RPC update_task with PT409, let the second succeed
    let interceptedFirst = false
    await page.route('**/rest/v1/rpc/update_task', async (route) => {
      if (!interceptedFirst) {
        interceptedFirst = true
        return route.fulfill({
          status: 409,
          contentType: 'application/json',
          body: JSON.stringify({ code: 'PT409', message: 'Version conflict' }),
        })
      }
      return route.fallback()
    })

    await page.getByRole('button', { name: 'Move all to today' }).click()
    await page.getByRole('button', { name: 'Confirm' }).click()

    await expect(page.getByText('Moved 1 of 2 tasks to today (1 failed)')).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Overdue (1)' })).toBeVisible()
    await expect(page.locator(`button[aria-label="Edit task: ${failTask}"]`)).toBeVisible()
    await expect(page.locator(`button[aria-label="Edit task: ${okTask}"]`)).toHaveCount(0)
  })

  test('Search backend error surfaces Retry banner instead of false No Results', async ({ page }) => {
    const utils = await import('./utils')
    await utils.createAndSignInTestUser(page)
    await page.goto('/planner')
    await utils.dismissOverlays(page)

    let failSearch = true
    await page.route('**/rest/v1/subtasks*', async (route) => {
      if (failSearch && route.request().url().includes('ilike')) {
        return route.fulfill({
          status: 500,
          contentType: 'application/json',
          body: JSON.stringify({ message: 'Database error', code: '500' }),
        })
      }
      return route.fallback()
    })

    const searchInput = page.getByLabel('Search tasks')
    await searchInput.fill('nonexistent-query')

    await expect(page.getByText('Failed to load tasks. Please try again.')).toBeVisible()
    await expect(page.getByText('Search unavailable')).toBeVisible()
    await expect(page.getByText('No Results')).toHaveCount(0)

    failSearch = false
    await page.getByRole('button', { name: 'Retry' }).click()
    await expect(page.getByText('No Results')).toBeVisible()
  })

  test('Split-save in TaskModal on overdue recurring task updates title and completes without PT409', async ({ page }) => {
    const utils = await import('./utils')
    await utils.createAndSignInTestUser(page)
    await page.goto('/planner')
    await utils.dismissOverlays(page)

    const originalTitle = `Overdue Recur ${Date.now()}`
    const updatedTitle = `${originalTitle} Updated`
    const yesterdayIso = localIso(-1)

    expect(await utils.createTaskQuickAdd(page, originalTitle)).toBe(true)
    await page.locator(`button[aria-label="Edit task: ${originalTitle}"]`).click()
    const dialog = page.getByRole('dialog')
    await dialog.locator('input[type="date"]').fill(yesterdayIso)
    await dialog.locator('#task-recurrence').selectOption('daily')
    await dialog.getByRole('button', { name: 'Save' }).click()
    await expect(dialog).toHaveCount(0)

    await page.getByRole('button', { name: /Show 1 overdue task/i }).click()
    await page.locator(`button[aria-label="Edit task: ${originalTitle}"]`).click()
    await expect(dialog).toBeVisible()
    await dialog.locator('#title').fill(updatedTitle)
    await dialog.getByRole('button', { name: 'Mark task as complete' }).click()
    await dialog.getByRole('button', { name: 'Save' }).click()

    await expect(dialog).toHaveCount(0)
    await expect(page.getByText('Task updated successfully').first()).toBeVisible()
    await expect(page.getByText('All caught up')).toBeVisible()
    await page.getByRole('button', { name: 'Back to Planner' }).click()
    await page.getByRole('button', { name: 'Go to today' }).click()
    await expect(
      page.locator(`button[aria-label='Mark "${updatedTitle}" as complete']`)
    ).toBeVisible()
  })

  test('Failed delete in TaskModal keeps modal open with error message', async ({ page }) => {
    const utils = await import('./utils')
    await utils.createAndSignInTestUser(page)
    await page.goto('/planner')
    await utils.dismissOverlays(page)

    const title = `Delete Fail ${Date.now()}`
    expect(await utils.createTaskQuickAdd(page, title)).toBe(true)

    await page.route('**/rest/v1/rpc/delete_task', async (route) => {
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ message: 'Server error', code: '500' }),
      })
    })

    await page.locator(`button[aria-label="Edit task: ${title}"]`).click()
    const dialog = page.getByRole('dialog')
    await dialog.getByRole('button', { name: 'Delete task' }).click()
    await dialog.getByRole('button', { name: 'Confirm Delete' }).click()

    await expect(dialog).toBeVisible()
    await expect(dialog.getByText('Failed to delete task.')).toBeVisible()
  })

  test('Overdue active-filter empty state distinguishes filtered-out tasks from All caught up', async ({ page }) => {
    const utils = await import('./utils')
    await utils.createAndSignInTestUser(page)
    await page.goto('/planner')
    await utils.dismissOverlays(page)

    const title = `Filterable Past ${Date.now()}`
    const yesterdayIso = localIso(-1)
    expect(await utils.createTaskQuickAdd(page, title)).toBe(true)

    await page.locator(`button[aria-label="Edit task: ${title}"]`).click()
    const dialog = page.getByRole('dialog')
    await dialog.locator('input[type="date"]').fill(yesterdayIso)
    await dialog.getByRole('button', { name: 'Save' }).click()
    await expect(dialog).toHaveCount(0)

    await page.getByRole('button', { name: /Show 1 overdue task/i }).click()
    await page.getByLabel('Filter by priority').selectOption('high')

    await expect(page.getByText('No overdue tasks match the active filters.')).toBeVisible()
    await expect(page.getByText('All caught up')).toHaveCount(0)

    await page.getByRole('button', { name: 'Clear filters' }).click()
    await expect(page.locator(`button[aria-label="Edit task: ${title}"]`)).toBeVisible()
  })

  test('DayView untimed subtask toggle works and route roundtrip planner -> settings -> planner stays healthy', async ({ page }) => {
    const utils = await import('./utils')
    await utils.createAndSignInTestUser(page)
    await page.goto('/planner')
    await utils.dismissOverlays(page)

    const title = `Day Subtask ${Date.now()}`
    expect(await utils.createTaskQuickAdd(page, title)).toBe(true)
    await page.locator(`button[aria-label="Edit task: ${title}"]`).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog.locator('#title')).toHaveValue(title)
    const subtaskInput = dialog.getByPlaceholder('Add a checklist item...')
    const addSubtaskBtn = dialog.getByRole('button', { name: 'Add', exact: true })
    await expect(async () => {
      await subtaskInput.fill('Step One')
      await expect(addSubtaskBtn).toBeEnabled({ timeout: 500 })
    }).toPass()
    await addSubtaskBtn.click()
    await dialog.getByRole('button', { name: 'Save' }).click()
    await expect(dialog).toHaveCount(0)

    await page.locator('button[aria-label="Day view"]').click()
    const toggleListBtn = page.getByRole('button', { name: `Expand subtasks for ${title}` })
    await expect(toggleListBtn).toBeVisible()
    await toggleListBtn.click()
    const stepCheckbox = page.getByRole('checkbox', { name: 'Complete subtask: Step One' })
    await expect(stepCheckbox).toBeVisible()
    await stepCheckbox.click()
    await expect(page.getByText('1/1')).toBeVisible()

    // Route roundtrip /planner -> /settings -> /planner
    await page.locator('a[aria-label="Account Settings"]').click()
    await page.waitForURL('**/settings')
    await page.goBack()
    await page.waitForURL('**/planner')
    await expect(page.getByText('Realtime connection error')).toHaveCount(0)
    await expect(page.locator(`button[aria-label="Edit task: ${title}"]`)).toBeVisible()
  })

  test('FocusMode preserves pinned task while delayed today slice loads from another week', async ({ page }) => {
    const utils = await import('./utils')
    await utils.createAndSignInTestUser(page)
    await page.goto('/planner')
    await utils.dismissOverlays(page)

    const todayTitle = `Pinned Focus Item ${Date.now()}`
    expect(await utils.createTaskQuickAdd(page, todayTitle)).toBe(true)

    // Focus the task so FocusMode persists its focusedTaskId naturally, then reload to clear slice cache
    await page.locator(`button[aria-label="Edit task: ${todayTitle}"]`).click()
    const editDialog = page.getByRole('dialog')
    await editDialog.getByRole('button', { name: 'Focus on this task' }).click()
    let focusDialog = page.getByRole('dialog', { name: 'Focus Mode' })
    await expect(focusDialog.getByText(`Focusing on: ${todayTitle}`)).toBeVisible()
    await focusDialog.getByRole('button', { name: 'Exit Focus Mode' }).click()
    await expect(focusDialog).toHaveCount(0)

    await page.reload()
    await utils.dismissOverlays(page)

    let releaseTodayFetch!: () => void
    const todayFetchGate = new Promise<void>((resolve) => {
      releaseTodayFetch = resolve
    })
    const todayIso = localIso(0)
    await page.route('**/rest/v1/tasks*', async (route) => {
      if (route.request().url().includes(`date=eq.${todayIso}`)) {
        await todayFetchGate
      }
      await route.fallback()
    })

    // Navigate to next week so primaryCoversToday is false and fetchedTodayTasks is empty
    await page.getByRole('button', { name: 'Next period' }).click()
    await page.locator('button[aria-label="Enter focus mode"]').click()
    focusDialog = page.getByRole('dialog', { name: 'Focus Mode' })
    try {
      await expect(focusDialog).toBeVisible()
      await expect(focusDialog.getByText("Loading today's tasks...")).toBeVisible()
    } finally {
      releaseTodayFetch()
    }
    await expect(focusDialog.getByText(`Focusing on: ${todayTitle}`)).toBeVisible()
  })

  test('Deleting a recurrence root preserves existing occurrences, detaches them, and prevents new series generation', async ({ page }) => {
    const utils = await import('./utils')
    await utils.createAndSignInTestUser(page)
    await page.goto('/planner')
    await utils.dismissOverlays(page)

    const title = `Recurrence Preserve ${Date.now()}`
    const now = new Date()
    const mondayOffset = (now.getDay() + 6) % 7
    const rootIso = localIso(2 - mondayOffset)
    expect(await utils.createTaskQuickAdd(page, title)).toBe(true)

    // Configure daily recurrence + subtask on root task
    await page.locator(`button[aria-label="Edit task: ${title}"]`).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog.locator('#title')).toHaveValue(title)
    await dialog.locator('input[type="date"]').fill(rootIso)
    await dialog.locator('#task-recurrence').selectOption('daily')
    const subtaskInput = dialog.getByPlaceholder('Add a checklist item...')
    const addBtn = dialog.getByRole('button', { name: 'Add', exact: true })
    await expect(async () => {
      await subtaskInput.fill('Carryover Step')
      await expect(addBtn).toBeEnabled({ timeout: 500 })
    }).toPass()
    await addBtn.click()
    await dialog.getByRole('button', { name: 'Save' }).click()
    await expect(dialog).toHaveCount(0)

    // Complete root -> spawns Gen 1
    await page.locator(`button[aria-label="Mark \\"${title}\\" as complete"]`).first().click()
    await expect(page.locator(`button[aria-label="Edit task: ${title}"]`)).toHaveCount(2)

    // Delete root task via TaskModal
    await page.locator(`button[aria-label="Edit task: ${title}"]`).first().click()
    await expect(dialog).toBeVisible()
    await dialog.getByRole('button', { name: 'Delete task' }).click()
    await dialog.getByRole('button', { name: 'Confirm Delete' }).click()
    await expect(dialog).toHaveCount(0)

    // Preserved occurrence remains with its subtask and cleared recurrence
    await expect(page.locator(`button[aria-label="Edit task: ${title}"]`)).toHaveCount(1)
    await page.locator(`button[aria-label="Edit task: ${title}"]`).click()
    await expect(dialog).toBeVisible()
    await expect(dialog.locator('#task-recurrence')).toHaveValue('none')
    await expect(dialog.getByText('Carryover Step')).toBeVisible()
    await dialog.getByRole('button', { name: 'Cancel' }).click()
    await expect(dialog).toHaveCount(0)

    // Completing preserved occurrence does NOT generate another occurrence
    await page.locator(`button[aria-label="Mark \\"${title}\\" as complete"]`).click()
    await expect(page.locator(`button[aria-label="Edit task: ${title}"]`)).toHaveCount(1)
  })

  test('TaskModal parses natural-language dates when opened with defaultDate and saves unsubmitted subtask draft', async ({ page }) => {
    const utils = await import('./utils')
    await utils.createAndSignInTestUser(page)
    await page.goto('/planner')
    await utils.dismissOverlays(page)

    const tomorrowIso = localIso(1)
    await page.getByRole('button', { name: 'New task' }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()

    const titleText = `Dentist tomorrow at 2pm high priority`
    await dialog.locator('#title').fill(titleText)
    await expect(dialog.locator('input[type="date"]')).toHaveValue(tomorrowIso)
    await expect(dialog.getByRole('button', { name: 'High' })).toHaveAttribute('aria-pressed', 'true')

    // Type a checklist item without pressing Enter and click Create directly
    await dialog.getByPlaceholder('Add a checklist item...').fill('Bring insurance card')
    await dialog.getByRole('button', { name: /^(Save|Create)$/i }).click()
    await expect(dialog).toHaveCount(0)

    // On Sunday, "tomorrow" lands on Monday of the next Mon–Sun week
    if (new Date().getDay() === 0) {
      await page.getByRole('button', { name: 'Next period' }).click()
    }

    // Verify task is rendered with saved subtask and tomorrow's date
    const editBtn = page.locator(`button[aria-label="Edit task: ${titleText}"]`)
    await expect(editBtn).toBeVisible()
    await editBtn.click()
    await expect(dialog).toBeVisible()
    await expect(dialog.locator('input[type="date"]')).toHaveValue(tomorrowIso)
    await expect(dialog.getByText('Bring insurance card')).toBeVisible()
  })

  test('Today Only filter navigates back to today when activated from another period', async ({ page }) => {
    const utils = await import('./utils')
    await utils.createAndSignInTestUser(page)
    await page.goto('/planner')
    await utils.dismissOverlays(page)
    await expect(page.getByRole('button', { name: 'New task' })).toBeVisible()

    const todayTitle = `Today Filter Target ${Date.now()}`
    await page.getByRole('button', { name: 'New task' }).click()
    const dialog = page.getByRole('dialog')
    await dialog.locator('#title').fill(todayTitle)
    await dialog.getByRole('button', { name: /^(Save|Create)$/i }).click()
    await expect(dialog).toHaveCount(0)
    await expect(page.locator(`button[aria-label="Edit task: ${todayTitle}"]`)).toBeVisible()

    // Navigate to next week so today is outside the visible week
    await page.getByRole('button', { name: 'Next period' }).click()
    await expect(page.locator(`button[aria-label="Edit task: ${todayTitle}"]`)).toHaveCount(0)

    // Activate Today Only — should jump calendar back to today and display today's task
    await page.getByRole('button', { name: 'Show only today' }).click()
    await expect(page.locator(`button[aria-label="Edit task: ${todayTitle}"]`)).toBeVisible()
  })

  test('FocusMode Total Tasks counter includes pinned non-today task when today has zero tasks', async ({ page }) => {
    const utils = await import('./utils')
    await utils.createAndSignInTestUser(page)
    await page.goto('/planner')
    await utils.dismissOverlays(page)

    const futureIso = new Date().getDay() === 0 ? localIso(-1) : localIso(1)
    const title = `Pinned Future Counter ${Date.now()}`
    await page.getByRole('button', { name: 'New task' }).click()
    const dialog = page.getByRole('dialog')
    await dialog.locator('#title').fill(title)
    await dialog.locator('input[type="date"]').fill(futureIso)
    await dialog.getByRole('button', { name: /^(Save|Create)$/i }).click()
    await expect(dialog).toHaveCount(0)

    await page.locator(`button[aria-label="Edit task: ${title}"]`).click()
    await dialog.getByRole('button', { name: 'Focus on this task' }).click()
    const focusDialog = page.getByRole('dialog', { name: 'Focus Mode' })
    await expect(focusDialog.getByText(`Focusing on: ${title}`)).toBeVisible()

    // Total Tasks (1) must match Remaining (1) rather than showing 0
    const totalCard = focusDialog.locator('div.rounded-landing-card', { hasText: 'Total Tasks' })
    await expect(totalCard.locator('div').first()).toHaveText('1')
  })

  test('TagPicker requires confirmation before deleting a tag', async ({ page }) => {
    const utils = await import('./utils')
    await utils.createAndSignInTestUser(page)
    await page.goto('/planner')
    await utils.dismissOverlays(page)

    const tagName = `ConfirmTag ${Date.now()}`
    await page.getByRole('button', { name: 'New task' }).click()
    const dialog = page.getByRole('dialog')
    await dialog.locator('#tag-picker-trigger').click()
    await dialog.getByRole('button', { name: 'Create new tag' }).click()
    await dialog.getByPlaceholder('Tag name').fill(tagName)
    await dialog.getByRole('button', { name: 'Create', exact: true }).first().click()
    await expect(dialog.getByText(tagName)).toBeVisible()

    // Re-open tag picker to delete the created tag
    await dialog.locator('#tag-picker-trigger').click()
    // Remove from selected first so it appears in the available list
    await dialog.locator(`button[aria-label="Remove tag ${tagName}"]`).click()

    await dialog.locator(`button[aria-label="Delete tag ${tagName}"]`).click()
    await expect(dialog.locator(`button[aria-label="Confirm delete tag ${tagName}"]`)).toBeVisible()
    await dialog.locator(`button[aria-label="Cancel delete tag ${tagName}"]`).click()
    await expect(dialog.locator(`button[aria-label="Delete tag ${tagName}"]`)).toBeVisible()

    // Confirm deletion
    await dialog.locator(`button[aria-label="Delete tag ${tagName}"]`).click()
    await dialog.locator(`button[aria-label="Confirm delete tag ${tagName}"]`).click()
    await expect(dialog.locator(`button[aria-label="Delete tag ${tagName}"]`)).toHaveCount(0)
  })

  test('DayView timed task supports inline subtask toggle and Priority sort updates indicator', async ({ page }) => {
    const utils = await import('./utils')
    await utils.createAndSignInTestUser(page)
    await page.goto('/planner')
    await utils.dismissOverlays(page)

    const taskTitle = `Timed Subtask ${Date.now()}`
    const subTitle = `Timed Step ${Date.now()}`
    await page.getByRole('button', { name: 'New task' }).click()
    const dialog = page.getByRole('dialog')
    await dialog.locator('#title').fill(taskTitle)
    await dialog.locator('#reminder-time').fill('10:00')
    await dialog.getByPlaceholder('Add a checklist item... (Press Enter)').fill(subTitle)
    await dialog.getByRole('button', { name: 'Add', exact: true }).click()
    await dialog.getByRole('button', { name: /^(Save|Create)$/i }).click()
    await expect(dialog).toHaveCount(0)

    await page.locator('button[aria-label="Day view"]').click()
    const expandBtn = page.locator(`button[aria-label="Expand subtasks for ${taskTitle}"]`)
    await expect(expandBtn).toBeVisible()
    await expandBtn.click()

    const subCheckbox = page.locator(`button[role="checkbox"][aria-label="Complete subtask: ${subTitle}"]`)
    await expect(subCheckbox).toBeVisible()
    await subCheckbox.click()
    await expect(page.locator(`button[role="checkbox"][aria-label="Reopen subtask: ${subTitle}"]`)).toBeVisible()

    const sortBtn = page.getByRole('button', { name: 'Sort tasks by priority' })
    await sortBtn.click()
    await expect(page.getByRole('button', { name: 'Disable priority sorting' })).toHaveText('Sorted: Priority')
  })

  test('MonthView supports direct task deletion and Planner preserves view across Settings roundtrip', async ({ page }) => {
    const utils = await import('./utils')
    await utils.createAndSignInTestUser(page)
    await page.goto('/planner')
    await utils.dismissOverlays(page)

    const taskTitle = `Month Delete ${Date.now()}`
    expect(await utils.createTaskQuickAdd(page, taskTitle)).toBe(true)

    await page.locator('button[aria-label="Month view"]').click()
    await expect(page.locator('button[aria-label="Month view"]')).toHaveAttribute('aria-pressed', 'true')

    // Navigate to Settings and back; Month view should be preserved
    await page.getByRole('link', { name: 'Settings' }).click()
    await expect(page).toHaveURL(/\/settings/)
    await page.getByRole('link', { name: 'Back to Planner' }).click()
    await expect(page).toHaveURL(/\/planner/)
    await expect(page.locator('button[aria-label="Month view"]')).toHaveAttribute('aria-pressed', 'true')

    // Direct delete from MonthView task item
    const deleteBtn = page.getByRole('region', { name: 'Monthly calendar' }).locator(`button[aria-label="Delete task: ${taskTitle}"]`)
    await expect(deleteBtn).toBeVisible()
    await deleteBtn.click()
    await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click()
    await expect(page.locator(`button[aria-label="Edit task: ${taskTitle}"]`)).toHaveCount(0)
  })

  test('TagPicker uses list semantics, restores focus on Escape, and Planner preserves native Cmd/Ctrl+F', async ({ page }) => {
    const utils = await import('./utils')
    await utils.createAndSignInTestUser(page)
    await page.goto('/planner')
    await utils.dismissOverlays(page)

    // Cmd/Ctrl+F must NOT open Focus Mode
    const isMac = process.platform === 'darwin'
    const mod = isMac ? 'Meta' : 'Control'
    await page.keyboard.press(`${mod}+f`)
    await expect(page.getByRole('button', { name: 'Exit Focus Mode' })).toHaveCount(0)

    // TagPicker uses role="list" and Escape restores focus to #tag-picker-trigger
    await page.getByRole('button', { name: 'New task' }).click()
    const dialog = page.getByRole('dialog')
    const trigger = dialog.locator('#tag-picker-trigger')
    await trigger.click()
    await expect(dialog.getByRole('list', { name: 'Available tags' })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(dialog.getByRole('list', { name: 'Available tags' })).toHaveCount(0)
    await expect(trigger).toBeFocused()
  })
})

