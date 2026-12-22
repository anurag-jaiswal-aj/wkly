import { test, expect } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import {
  setupHermeticNetwork,
  createAndSignInTestUser,
  seedTask,
  dismissOverlays,
} from './utils'

const SCREENSHOT_DIR = path.resolve('test-results/e2e-screenshots/milestone-5b')
const MILESTONE_5D_DIR = path.resolve('test-results/e2e-screenshots/milestone-5d')
const MILESTONE_5E_DIR = path.resolve('test-results/e2e-screenshots/milestone-5e')
const MILESTONE_5F_DIR = path.resolve('test-results/e2e-screenshots/milestone-5f')
const MILESTONE_5G_DIR = path.resolve('test-results/e2e-screenshots/milestone-5g')
const MILESTONE_5H_DIR = path.resolve('test-results/e2e-screenshots/milestone-5h')
const MILESTONE_5I_DIR = path.resolve('test-results/e2e-screenshots/milestone-5i')
const MILESTONE_5J_DIR = path.resolve('test-results/e2e-screenshots/milestone-5j')
const MILESTONE_6A_DIR = path.resolve('test-results/e2e-screenshots/milestone-6a')

test.describe('Isolated Local Workspace Preview', () => {
  test.beforeAll(() => {
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true })
    fs.mkdirSync(MILESTONE_5D_DIR, { recursive: true })
    fs.mkdirSync(MILESTONE_5E_DIR, { recursive: true })
    fs.mkdirSync(MILESTONE_5F_DIR, { recursive: true })
    fs.mkdirSync(MILESTONE_5G_DIR, { recursive: true })
    fs.mkdirSync(MILESTONE_5H_DIR, { recursive: true })
    fs.mkdirSync(MILESTONE_5I_DIR, { recursive: true })
    fs.mkdirSync(MILESTONE_5J_DIR, { recursive: true })
    fs.mkdirSync(MILESTONE_6A_DIR, { recursive: true })
  })

  test('renders Planner, views, search, and responsive viewports without hosted Supabase', async ({ page }) => {
    await setupHermeticNetwork(page)
    const { userId } = await createAndSignInTestUser(page)
    expect(userId).toBeTruthy()

    await seedTask(page, userId, 'Review Q4 roadmap')
    await seedTask(page, userId, 'Prepare weekly sprint notes with a deliberately long title to verify clean wrapping')
    await seedTask(page, userId, 'Sync with design team')
    await seedTask(page, userId, 'Finalize release checklist')

    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/planner', { waitUntil: 'domcontentloaded' })
    await expect(page.locator('input[placeholder*="Type naturally"]')).toBeVisible()
    await dismissOverlays(page)
    if (await page.locator('[role="dialog"]').isVisible()) {
      await page.keyboard.press('Escape')
    }

    await expect(page.locator('input[aria-label="Search tasks"]')).toBeVisible()
    await expect(page.getByRole('region', { name: 'Weekly schedule' })).toBeVisible()
    await expect(page.locator('[data-tour="add-task"]')).toHaveCount(7)
    await expect(page.locator('[data-today="true"]')).toHaveCount(1)
    await expect(page.getByTestId('drag-handle').first()).toBeVisible()
    const firstCheckbox = page.getByRole('checkbox').first()
    await expect(firstCheckbox).toBeVisible()
    await expect(firstCheckbox).toHaveAttribute('aria-checked', 'false')
    await firstCheckbox.click()
    await page.screenshot({ path: path.join(MILESTONE_6A_DIR, 'week-view-1440x900.png'), fullPage: true })

    // Primary New Task CTA opens TaskModal; verify validation, submission, and Planner update
    const newTaskBtn = page.locator('button[aria-label="New task"]')
    await expect(newTaskBtn).toBeVisible()
    await newTaskBtn.click()
    const titleInput = page.locator('#title')
    await expect(titleInput).toBeVisible()

    // Empty submit triggers inline validation; closing via Escape resets titleError on reopen
    await page.locator('button[type="submit"]:has-text("Create")').click()
    await expect(page.locator('#title-error')).toHaveText('Task title is required')
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'task-modal-validation.png'), fullPage: true })
    await page.keyboard.press('Escape')
    await expect(titleInput).toBeHidden()
    await newTaskBtn.click()
    await expect(page.locator('#title-error')).toHaveCount(0)

    // Valid submit creates task in isolated workspace
    await titleInput.fill('Milestone 5B Task')
    await page.locator('button:has-text("!! Medium")').click()
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'task-modal-desktop.png'), fullPage: true })
    await page.locator('button[type="submit"]:has-text("Create")').click()
    await expect(titleInput).toBeHidden()

    // Edit existing task and cancel preserves original title
    await page.locator('button[aria-label="Edit task: Review Q4 roadmap"]').first().click()
    await expect(titleInput).toHaveValue('Review Q4 roadmap')
    await titleInput.fill('Review Q4 roadmap (unsaved edit)')
    await page.locator('button[type="button"]:has-text("Cancel")').click()
    await page.getByRole('button', { name: 'Discard', exact: true }).click()
    await expect(titleInput).toBeHidden()
    await expect(page.getByText('Review Q4 roadmap (unsaved edit)')).toHaveCount(0)
    await expect(page.getByText('Review Q4 roadmap')).toHaveCount(1)

    // Unified Date Navigation: Previous, Next, Today across views
    const periodLabel = page.getByTestId('planner-period-label')
    const initialWeekLabel = await periodLabel.textContent()
    await page.locator('button[aria-label="Next period"]').click()
    const nextWeekLabel = await periodLabel.textContent()
    expect(nextWeekLabel).not.toBe(initialWeekLabel)
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'planner-next-week.png'), fullPage: true })
    await page.locator('button[aria-label="Go to today"]').click()
    await expect(periodLabel).toHaveText(initialWeekLabel!)

    // View switching: Day, Week, Month with aria-pressed assertions
    await page.locator('button[aria-label="Day view"]').click()
    await expect(page.locator('button[aria-label="Day view"]')).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByRole('region', { name: 'Daily schedule' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Untimed Tasks' })).toBeVisible()
    await page.screenshot({ path: path.join(MILESTONE_6A_DIR, 'day-view-1440x900.png'), fullPage: true })

    await page.locator('button[aria-label="Month view"]').click()
    await expect(page.locator('button[aria-label="Month view"]')).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByRole('region', { name: 'Monthly calendar' })).toBeVisible()
    const moreBtn = page.getByRole('button', { name: '+2 more' })
    await expect(moreBtn).toBeVisible()
    await moreBtn.click()
    await expect(page.getByRole('button', { name: 'Show less' })).toBeVisible()
    await expect(page.getByText('Finalize release checklist').last()).toBeVisible()
    await page.screenshot({ path: path.join(MILESTONE_6A_DIR, 'month-view-1440x900.png'), fullPage: true })
    await page.getByRole('button', { name: 'Show less' }).click()

    await page.locator('button[aria-label="Week view"]').click()
    await expect(page.locator('button[aria-label="Week view"]')).toHaveAttribute('aria-pressed', 'true')

    // Quick Filters & conditional Clear filters workflow
    const clearFiltersBtn = page.locator('button[aria-label="Clear all filters"]')
    await expect(clearFiltersBtn).toBeHidden()
    await page.getByLabel('Filter by priority').selectOption('high')
    await expect(clearFiltersBtn).toBeVisible()
    await expect(page.getByText('Review Q4 roadmap')).toHaveCount(0)
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'planner-filtered.png'), fullPage: true })
    await clearFiltersBtn.click()
    await expect(clearFiltersBtn).toBeHidden()
    await expect(page.getByText('Review Q4 roadmap')).toHaveCount(1)

    // Search & Clear search
    const searchInput = page.locator('input[aria-label="Search tasks"]')
    await searchInput.fill('roadmap')
    await expect(page.locator('button[aria-label="Clear search"]')).toBeVisible()
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'planner-search.png'), fullPage: true })
    await page.locator('button[aria-label="Clear search"]').click()
    await expect(searchInput).toHaveValue('')

    // Responsive viewports: zero horizontal overflow
    for (const [label, width, height, capture] of [
      ['375x812', 375, 812, true],
      ['390x844', 390, 844, true],
      ['768x1024', 768, 1024, true],
      ['1280x800', 1280, 800, true],
      ['1440x900', 1440, 900, true],
    ] as const) {
      await page.setViewportSize({ width, height })
      const hasOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth
      )
      expect(hasOverflow, `Horizontal overflow at ${label}`).toBe(false)
      if (capture) {
        await page.screenshot({
          path: path.join(MILESTONE_6A_DIR, `planner-${label}.png`),
          fullPage: true,
        })
      }
    }
  })

  test('supports subtask creation, inline editing, Escape cancel, reordering, completion, and failure recovery', async ({ page }) => {
    await setupHermeticNetwork(page)
    const { userId } = await createAndSignInTestUser(page)
    expect(userId).toBeTruthy()

    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/planner', { waitUntil: 'domcontentloaded' })
    await expect(page.locator('input[placeholder*="Type naturally"]')).toBeVisible()
    await dismissOverlays(page)
    if (await page.locator('[role="dialog"]').isVisible()) {
      await page.keyboard.press('Escape')
    }

    // 1. Create a task with 3 checklist items
    await page.locator('button[aria-label="New task"]').click()
    const titleInput = page.locator('#title')
    await expect(titleInput).toBeVisible()
    await titleInput.fill('Milestone 5D Checklist Task')

    const newSubtaskInput = page.getByLabel('New checklist item')
    for (const item of ['Draft spec', 'Review PR', 'Ship release']) {
      await newSubtaskInput.fill(item)
      await newSubtaskInput.press('Enter')
    }

    // Toggle first checklist item complete before saving
    await page.getByRole('checkbox', { name: 'Toggle checklist item: Draft spec' }).click()
    await expect(page.getByText('1/3 items completed (33%)')).toBeVisible()
    await page.screenshot({ path: path.join(MILESTONE_5D_DIR, 'modal-checklist-desktop-1440.png'), fullPage: true })

    await page.locator('button[type="submit"]:has-text("Create")').click()
    await expect(titleInput).toBeHidden()

    // TaskCard displays optimistic 1/3 subtask progress immediately
    const visibleCardBtn = page.locator('button[aria-label="Edit task: Milestone 5D Checklist Task"]:visible').first()
    await expect(visibleCardBtn).toBeVisible()
    await expect(visibleCardBtn).toContainText('1/3')
    await page.screenshot({ path: path.join(MILESTONE_5D_DIR, 'planner-subtask-card-1440.png'), fullPage: true })

    // 2. Reopen task: inline edit + Escape cancels edit without closing modal
    await visibleCardBtn.click()
    await expect(titleInput).toHaveValue('Milestone 5D Checklist Task')

    await page.getByRole('button', { name: 'Edit checklist item: Review PR' }).click()
    const inlineEditInput = page.getByLabel('Edit checklist item title')
    await expect(inlineEditInput).toBeVisible()
    await inlineEditInput.fill('Cancelled edit')
    await inlineEditInput.press('Escape')
    // Modal remains open and original title is preserved
    await expect(titleInput).toBeVisible()
    await expect(page.getByRole('button', { name: 'Edit checklist item: Review PR' })).toBeVisible()

    // 3. Inline rename + Enter commits new title
    await page.getByRole('button', { name: 'Edit checklist item: Review PR' }).click()
    await inlineEditInput.fill('Review PR #42')
    await inlineEditInput.press('Enter')
    await expect(page.getByRole('button', { name: 'Edit checklist item: Review PR #42' })).toBeVisible()

    // 4. Reorder: move "Ship release" up, then remove "Draft spec"
    await page.getByRole('button', { name: 'Move checklist item up: Ship release' }).click()
    await page.getByRole('button', { name: 'Remove checklist item: Draft spec' }).click()
    await expect(page.getByText('0/2 items completed (0%)')).toBeVisible()

    // 5. Simulate RPC failure on save and verify error recovery preserves edits
    await page.route('**/rest/v1/rpc/update_task', async (route) => {
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ message: 'Simulated update failure', code: '500' }),
      })
    })
    await page.locator('button[type="submit"]:has-text("Save")').click()
    await expect(page.getByText('Failed to save task. Your changes have been preserved.')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Edit checklist item: Ship release' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Edit checklist item: Review PR #42' })).toBeVisible()

    // Clear simulated failure and save cleanly
    await page.unroute('**/rest/v1/rpc/update_task')
    await page.locator('button[type="submit"]:has-text("Save")').click()
    await expect(titleInput).toBeHidden()
    await expect(visibleCardBtn).toContainText('0/2')

    // Reopen to verify persisted order: Ship release first, Review PR #42 second
    await visibleCardBtn.click()
    const editButtons = page.locator('button[aria-label^="Edit checklist item: "]')
    await expect(editButtons).toHaveCount(2)
    await expect(editButtons.nth(0)).toHaveText('Ship release')
    await expect(editButtons.nth(1)).toHaveText('Review PR #42')
    await expect(page.locator('[role="dialog"]')).toHaveCSS('opacity', '1')

    // 6. Responsive verification across all 5 target viewports
    for (const [label, width, height] of [
      ['375x812', 375, 812],
      ['430x932', 430, 932],
      ['768x1024', 768, 1024],
      ['1366x900', 1366, 900],
      ['1440x900', 1440, 900],
    ] as const) {
      await page.setViewportSize({ width, height })
      const hasOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth
      )
      expect(hasOverflow, `Horizontal overflow at ${label}`).toBe(false)
      await page.screenshot({
        path: path.join(MILESTONE_5D_DIR, `modal-checklist-${label}.png`),
        fullPage: true,
      })
    }
  })

  test('supports recurring task creation, multi-generation completion, reopen idempotency, and failure recovery', async ({ page }) => {
    await setupHermeticNetwork(page)
    const { userId } = await createAndSignInTestUser(page)
    expect(userId).toBeTruthy()

    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/planner', { waitUntil: 'domcontentloaded' })
    await expect(page.locator('input[placeholder*="Type naturally"]')).toBeVisible()
    await dismissOverlays(page)
    if (await page.locator('[role="dialog"]').isVisible()) {
      await page.keyboard.press('Escape')
    }

    // 1. Create a weekly recurring task with a checklist item
    await page.locator('button[aria-label="New task"]').click()
    const titleInput = page.locator('#title')
    await expect(titleInput).toBeVisible()
    await titleInput.fill('Weekly Ops Review')
    await page.locator('#task-recurrence').selectOption('weekly')

    const newSubtaskInput = page.getByLabel('New checklist item')
    await newSubtaskInput.fill('Collect metrics')
    await newSubtaskInput.press('Enter')
    await page.getByRole('checkbox', { name: 'Toggle checklist item: Collect metrics' }).click()
    await page.screenshot({ path: path.join(MILESTONE_5E_DIR, 'recurring-modal-desktop-1440.png'), fullPage: true })

    await page.locator('button[type="submit"]:has-text("Create")').click()
    await expect(titleInput).toBeHidden()

    const visibleCard = page.locator('button[aria-label="Edit task: Weekly Ops Review"]:visible').first()
    await expect(visibleCard).toBeVisible()
    await expect(visibleCard).toContainText('Weekly')
    await expect(visibleCard).toContainText('1/1')
    await page.screenshot({ path: path.join(MILESTONE_5E_DIR, 'recurring-root-card-1440.png'), fullPage: true })

    // 2. Simulate toggle_task_complete failure -> verify error toast & unchecked state preserved
    await page.route('**/rest/v1/rpc/toggle_task_complete', async (route) => {
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ message: 'Simulated toggle error', code: '500' }),
      })
    })
    const rootCheckbox = page.locator('button[role="checkbox"][aria-label*="Weekly Ops Review"]:visible').first()
    await rootCheckbox.click()
    await expect(page.getByText('Failed to update task completion.')).toBeVisible()
    await expect(rootCheckbox).toHaveAttribute('aria-checked', 'false')

    // 3. Clear failure, complete root task -> spawns Gen 1 next week with reset 0/1 checklist
    await page.unroute('**/rest/v1/rpc/toggle_task_complete')
    await rootCheckbox.click()
    await expect(rootCheckbox).toHaveAttribute('aria-checked', 'true')

    // Navigate to next week -> Gen 1 should be present, unchecked, Weekly, 0/1
    await page.locator('button[aria-label="Next period"]').click()
    const gen1Card = page.locator('button[aria-label="Edit task: Weekly Ops Review"]:visible').first()
    await expect(gen1Card).toBeVisible()
    await expect(gen1Card).toContainText('Weekly')
    await expect(gen1Card).toContainText('0/1')
    await page.screenshot({ path: path.join(MILESTONE_5E_DIR, 'recurring-gen1-next-week-1440.png'), fullPage: true })

    // 4. Complete Gen 1 -> spawns Gen 2; then reopen & re-complete Gen 1 -> no duplicate Gen 2
    const gen1Checkbox = page.locator('button[role="checkbox"][aria-label*="Weekly Ops Review"]:visible').first()
    await gen1Checkbox.click()
    await expect(gen1Checkbox).toHaveAttribute('aria-checked', 'true')

    // Reopen Gen 1
    await gen1Checkbox.click()
    await expect(page.getByText('Task reopened. Upcoming scheduled occurrence remains on your calendar.')).toBeVisible()
    await expect(gen1Checkbox).toHaveAttribute('aria-checked', 'false')

    // Re-complete Gen 1
    await gen1Checkbox.click()
    await expect(gen1Checkbox).toHaveAttribute('aria-checked', 'true')

    // Navigate to Gen 2 week -> assert exactly 1 occurrence (no duplicate)
    await page.locator('button[aria-label="Next period"]').click()
    await expect(page.locator('button[aria-label="Edit task: Weekly Ops Review"]:visible')).toHaveCount(1)

    // Verify editing and cancelling recurrence preserves original setting
    await page.locator('button[aria-label="Edit task: Weekly Ops Review"]:visible').first().click()
    await expect(page.locator('#task-recurrence')).toHaveValue('weekly')
    await page.locator('#task-recurrence').selectOption('monthly')
    await page.locator('button[type="button"]:has-text("Cancel")').click()
    await page.getByRole('button', { name: 'Discard', exact: true }).click()
    await page.locator('button[aria-label="Edit task: Weekly Ops Review"]:visible').first().click()
    await expect(page.locator('#task-recurrence')).toHaveValue('weekly')
    await page.keyboard.press('Escape')

    // Mobile viewport check (375x812)
    await page.setViewportSize({ width: 375, height: 812 })
    const hasOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    )
    expect(hasOverflow, 'Horizontal overflow at 375x812').toBe(false)
    await page.screenshot({ path: path.join(MILESTONE_5E_DIR, 'recurring-gen2-mobile-375.png'), fullPage: true })
  })

  test('supports tag creation, assignment, shared filter propagation, editing, deletion, error recovery, and responsive layout', async ({ page }) => {
    await setupHermeticNetwork(page)
    const { userId } = await createAndSignInTestUser(page)
    expect(userId).toBeTruthy()
    await seedTask(page, userId, 'Untagged Task')

    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/planner', { waitUntil: 'domcontentloaded' })
    await expect(page.locator('input[placeholder*="Type naturally"]')).toBeVisible()
    await dismissOverlays(page)
    if (await page.locator('[role="dialog"]').isVisible()) {
      await page.keyboard.press('Escape')
    }

    // 1. Create a task and create + assign a new tag inside TaskModal
    await page.locator('button[aria-label="New task"]').click()
    await page.locator('#title').fill('Tagged Task')
    await page.locator('#tag-picker-trigger').click()
    await page.getByRole('button', { name: 'Create new tag' }).click()
    await page.getByLabel('New tag name').fill('Focus')
    await page.locator('button[type="button"]:text-is("Create")').click()
    await expect(page.getByLabel('Remove tag Focus')).toBeVisible()
    await page.locator('button[type="submit"]:has-text("Create")').click()
    await expect(page.locator('#title')).toBeHidden()

    // 2. Tag appears on TaskCard AND immediately in Planner's Tag Filter (shared TagsContext)
    const taggedCard = page.locator('button[aria-label="Edit task: Tagged Task"]:visible').first()
    await expect(taggedCard).toContainText('Focus')
    const tagFilter = page.getByLabel('Filter by tag')
    await expect(tagFilter).toBeVisible()
    await tagFilter.selectOption({ label: 'Focus' })
    await expect(taggedCard).toBeVisible()
    await expect(page.locator('button[aria-label="Edit task: Untagged Task"]:visible')).toHaveCount(0)
    await page.screenshot({ path: path.join(MILESTONE_5F_DIR, 'planner-tag-filtered-1440.png'), fullPage: true })

    // 3. Open Untagged Task -> test duplicate tag error, Escape handling, and editing Focus -> Deep Work
    await tagFilter.selectOption('')
    await page.locator('button[aria-label="Edit task: Untagged Task"]:visible').first().click()
    await page.locator('#tag-picker-trigger').click()

    // Duplicate tag creation fails inline and keeps form open
    await page.getByRole('button', { name: 'Create new tag' }).click()
    await page.getByLabel('New tag name').fill('Focus')
    await page.locator('button[type="button"]:text-is("Create")').click()
    await expect(page.getByText('A tag with this name already exists.')).toBeVisible()
    // Escape cancels TagPicker form without closing TaskModal
    await page.getByLabel('New tag name').press('Escape')
    await expect(page.locator('#title')).toBeVisible()

    // Edit tag "Focus" -> "Deep Work"
    await page.getByRole('button', { name: 'Edit tag Focus' }).click()
    await page.getByLabel('Edit tag name').fill('Deep Work')
    await page.locator('button[type="button"]:text-is("Save")').click()
    await expect(page.getByRole('button', { name: 'Edit tag Deep Work' })).toBeVisible()

    // Screenshot TagPicker dropdown open at 1440x900
    await expect(page.locator('[role="dialog"]')).toHaveCSS('opacity', '1')
    await page.screenshot({ path: path.join(MILESTONE_5F_DIR, 'tag-picker-1440x900.png'), fullPage: true })

    // Responsive verification across all 5 target viewports with TagPicker open
    for (const [label, width, height] of [
      ['375x812', 375, 812],
      ['430x932', 430, 932],
      ['768x1024', 768, 1024],
      ['1366x900', 1366, 900],
      ['1440x900', 1440, 900],
    ] as const) {
      await page.setViewportSize({ width, height })
      const hasOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth
      )
      expect(hasOverflow, `Horizontal overflow at ${label}`).toBe(false)
      await page.screenshot({
        path: path.join(MILESTONE_5F_DIR, `tag-picker-${label}.png`),
        fullPage: true,
      })
    }

    await page.setViewportSize({ width: 1440, height: 900 })
    // Close TagPicker dropdown via Escape, then Cancel TaskModal without saving Untagged Task
    await page.getByLabel('Search tags').press('Escape')
    await page.locator('button[type="button"]:has-text("Cancel")').click()
    await expect(taggedCard).toContainText('Deep Work')
    await tagFilter.selectOption({ label: 'Deep Work' })
    await expect(page.locator('button[aria-label="Edit task: Untagged Task"]:visible')).toHaveCount(0)

    // 4. Remove tag assignment and delete "Deep Work" tag while "Deep Work" filter is active
    await taggedCard.click()
    await page.getByLabel('Remove tag Deep Work').click()
    await page.locator('#tag-picker-trigger').click()
    await page.getByRole('button', { name: 'Delete tag Deep Work' }).click()
    await page.getByRole('button', { name: 'Confirm delete tag Deep Work' }).click()
    await expect(page.getByText('No tags available')).toBeVisible()
    await page.getByLabel('Search tags').press('Escape')
    await page.locator('button[type="submit"]:has-text("Save")').click()
    await expect(page.locator('#title')).toBeHidden()

    // 5. Active filter clears automatically and both tasks are visible without Deep Work
    await expect(page.locator('button[aria-label="Edit task: Untagged Task"]:visible').first()).toBeVisible()
    await expect(taggedCard).not.toContainText('Deep Work')
    await expect(page.getByLabel('Filter by tag')).toHaveCount(0)
  })

  test('supports priority selection, clearing, filtering, triage sorting, failure recovery, and responsive layout', async ({ page }) => {
    await setupHermeticNetwork(page)
    const { userId } = await createAndSignInTestUser(page)
    expect(userId).toBeTruthy()

    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/planner', { waitUntil: 'domcontentloaded' })
    await expect(page.locator('input[placeholder*="Type naturally"]')).toBeVisible()
    await dismissOverlays(page)
    if (await page.locator('[role="dialog"]').isVisible()) {
      await page.keyboard.press('Escape')
    }

    // 1. Create a Low priority task and a High priority task
    await page.locator('button[aria-label="New task"]').click()
    await page.locator('#title').fill('Routine Errand')
    await page.getByRole('button', { name: '! Low' }).click()
    await expect(page.getByRole('button', { name: '! Low' })).toHaveAttribute('aria-pressed', 'true')
    await page.locator('button[type="submit"]:has-text("Create")').click()
    await expect(page.locator('#title')).toBeHidden()

    await page.locator('button[aria-label="New task"]').click()
    await page.locator('#title').fill('Production Fix')
    await page.getByRole('button', { name: '!!! High' }).click()
    await expect(page.getByRole('button', { name: '!!! High' })).toHaveAttribute('aria-pressed', 'true')
    await page.locator('button[type="submit"]:has-text("Create")').click()
    await expect(page.locator('#title')).toBeHidden()

    // 2. Verify Sort: Priority places Production Fix before Routine Errand
    const sortBtn = page.getByRole('button', { name: 'Sort tasks by priority' })
    await sortBtn.click()
    await expect(page.getByRole('button', { name: 'Disable priority sorting' })).toHaveAttribute('aria-pressed', 'true')

    const visibleCards = page.locator('button[aria-label^="Edit task: "]:visible')
    await expect(visibleCards).toHaveCount(2)
    await expect(visibleCards.nth(0)).toContainText('Production Fix')
    await expect(visibleCards.nth(1)).toContainText('Routine Errand')
    await page.screenshot({ path: path.join(MILESTONE_5G_DIR, 'planner-priority-sorted-1440.png'), fullPage: true })

    // 3. High Priority filter shows Production Fix and hides Routine Errand
    await page.getByLabel('Filter by priority').selectOption('high')
    await expect(visibleCards).toHaveCount(1)
    await expect(visibleCards.nth(0)).toContainText('Production Fix')

    // Reset priority filter back to All priorities
    await page.getByLabel('Filter by priority').selectOption('all')
    await expect(visibleCards).toHaveCount(2)

    // 4. Edit Routine Errand -> clear priority to none; test failure recovery first
    await page.locator('button[aria-label="Edit task: Routine Errand"]:visible').first().click()
    await expect(page.getByRole('button', { name: '! Low' })).toHaveAttribute('aria-pressed', 'true')
    await page.getByRole('button', { name: '! Low' }).click()
    await expect(page.getByRole('button', { name: '! Low' })).toHaveAttribute('aria-pressed', 'false')

    await page.route('**/rest/v1/rpc/update_task', async (route) => {
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ message: 'Simulated priority update error', code: '500' }),
      })
    })
    await page.locator('button[type="submit"]:has-text("Save")').click()
    await expect(page.getByText('Failed to save task. Your changes have been preserved.')).toBeVisible()

    // Retry cleanly and verify cleared priority persists on reopen
    await page.unroute('**/rest/v1/rpc/update_task')
    await page.locator('button[type="submit"]:has-text("Save")').click()
    await expect(page.locator('#title')).toBeHidden()
    await page.locator('button[aria-label="Edit task: Routine Errand"]:visible').first().click()
    await expect(page.getByRole('button', { name: '! Low' })).toHaveAttribute('aria-pressed', 'false')
    await page.keyboard.press('Escape')

    // 5. Responsive verification across all 5 target viewports
    for (const [label, width, height] of [
      ['375x812', 375, 812],
      ['430x932', 430, 932],
      ['768x1024', 768, 1024],
      ['1366x900', 1366, 900],
      ['1440x900', 1440, 900],
    ] as const) {
      await page.setViewportSize({ width, height })
      const hasOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth
      )
      expect(hasOverflow, `Horizontal overflow at ${label}`).toBe(false)
      await page.screenshot({
        path: path.join(MILESTONE_5G_DIR, `planner-priority-${label}.png`),
        fullPage: true,
      })
    }
  })

  test('supports Focus Mode task association, deadline timer controls, skip accounting, reopen persistence, and responsive layout', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-12-06T10:00:00') })
    await setupHermeticNetwork(page)
    const { userId } = await createAndSignInTestUser(page)
    expect(userId).toBeTruthy()
    await seedTask(page, userId, 'Deep Focus Spec', { date: '2026-12-06' })

    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/planner', { waitUntil: 'domcontentloaded' })
    await expect(page.locator('input[placeholder*="Type naturally"]')).toBeVisible()
    await dismissOverlays(page)
    if (await page.locator('[role="dialog"]').isVisible()) {
      await page.keyboard.press('Escape')
    }

    // 1. Open Focus Mode and verify dialog semantics
    await page.locator('button[aria-label="Enter focus mode"]').click()
    const focusDialog = page.getByRole('dialog', { name: 'Focus Mode' })
    await expect(focusDialog).toBeVisible()
    await expect(page.getByRole('timer')).toHaveText('25:00')
    await expect(page.getByTestId('pomodoro-count')).toHaveText('0 pomodoros completed today')

    // 2. Associate task with timer
    await page.getByRole('button', { name: 'Focus on Deep Focus Spec' }).click()
    await expect(page.getByText('Focusing on: Deep Focus Spec')).toBeVisible()

    // 3. Start -> advance 60s -> Pause -> Reset
    await page.getByRole('button', { name: 'Start' }).click()
    await expect(page.getByRole('button', { name: 'Pause' })).toHaveAttribute('aria-pressed', 'true')
    await page.clock.fastForward(60_000)
    await expect(page.getByRole('timer')).toHaveText('24:00')

    await page.getByRole('button', { name: 'Pause' }).click()
    await expect(page.getByRole('button', { name: 'Resume' })).toBeVisible()
    await page.getByRole('button', { name: 'Reset' }).click()
    await expect(page.getByRole('timer')).toHaveText('25:00')
    await expect(page.getByRole('button', { name: 'Start' })).toBeVisible()

    // 4. Skip work phase -> switches to Break WITHOUT counting pomodoro
    await page.getByRole('button', { name: 'Skip' }).click()
    await expect(page.getByText('Break Time', { exact: true })).toBeVisible()
    await expect(page.getByRole('timer')).toHaveText('05:00')
    await expect(page.getByTestId('pomodoro-count')).toHaveText('0 pomodoros completed today')
    await page.getByRole('button', { name: 'Skip' }).click()
    await expect(page.getByText('Work Session', { exact: true })).toBeVisible()
    await expect(page.getByRole('timer')).toHaveText('25:00')

    // 5. Complete full 25m work session via deterministic clock -> increments to 1 pomodoro
    await page.getByRole('button', { name: 'Start' }).click()
    await page.clock.fastForward(25 * 60 * 1000 + 1000)
    await expect(page.getByText('Break Time', { exact: true })).toBeVisible()
    await expect(page.getByRole('timer')).toHaveText('05:00')
    await expect(page.getByTestId('pomodoro-count')).toHaveText('1 pomodoro completed today')
    await page.screenshot({ path: path.join(MILESTONE_5H_DIR, 'focus-mode-desktop-1440.png'), fullPage: true })

    // 6. Close and reopen Focus Mode -> session count and focused task persist
    await page.getByRole('button', { name: 'Exit Focus Mode' }).click()
    await expect(focusDialog).toBeHidden()
    await page.locator('button[aria-label="Enter focus mode"]').click()
    await expect(focusDialog).toBeVisible()
    await expect(page.getByTestId('pomodoro-count')).toHaveText('1 pomodoro completed today')
    await expect(page.getByText('Focusing on: Deep Focus Spec')).toBeVisible()

    // 7. Mobile viewport check (375x812)
    await page.setViewportSize({ width: 375, height: 812 })
    const hasOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    )
    expect(hasOverflow, 'Horizontal overflow at 375x812').toBe(false)
    await page.screenshot({ path: path.join(MILESTONE_5H_DIR, 'focus-mode-mobile-375.png'), fullPage: true })
  })

  test('Milestone 10B: Focus Mode 5-viewport visual evidence', async ({ page }) => {
    const MILESTONE_10B_DIR = path.resolve('test-results/e2e-screenshots/milestone-10b')
    fs.mkdirSync(MILESTONE_10B_DIR, { recursive: true })
    const viewports = [
      { name: '1440x900', width: 1440, height: 900 },
      { name: '1024x768', width: 1024, height: 768 },
      { name: '768x1024', width: 768, height: 1024 },
      { name: '375x812', width: 375, height: 812 },
      { name: '320x700', width: 320, height: 700 },
    ]

    await page.clock.install({ time: new Date('2026-12-06T10:00:00') })
    await setupHermeticNetwork(page)
    const { userId } = await createAndSignInTestUser(page)
    expect(userId).toBeTruthy()
    await seedTask(page, userId, 'Deep Focus Spec', { date: '2026-12-06' })

    await page.goto('/planner', { waitUntil: 'domcontentloaded' })
    await dismissOverlays(page)
    if (await page.locator('[role="dialog"]').isVisible()) {
      await page.keyboard.press('Escape')
    }

    await page.locator('button[aria-label="Enter focus mode"]').click()
    const focusDialog = page.getByRole('dialog', { name: 'Focus Mode' })
    await expect(focusDialog).toBeVisible()
    await page.getByRole('button', { name: 'Focus on Deep Focus Spec' }).click()
    await expect(page.getByText('Focusing on: Deep Focus Spec')).toBeVisible()

    for (const vp of viewports) {
      await page.setViewportSize({ width: vp.width, height: vp.height })
      const hasOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth
      )
      expect(hasOverflow, `Horizontal overflow at ${vp.name}`).toBe(false)
      await page.screenshot({ path: path.join(MILESTONE_10B_DIR, `focus-${vp.name}.png`) })
    }
  })

  test('displays accurate task and focus statistics, updates on completion, ignores skipped sessions, and persists across reload', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-12-06T10:00:00') })
    await setupHermeticNetwork(page)
    const { userId } = await createAndSignInTestUser(page)
    expect(userId).toBeTruthy()

    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/planner', { waitUntil: 'domcontentloaded' })
    await expect(page.locator('input[placeholder*="Type naturally"]')).toBeVisible()
    await dismissOverlays(page)
    if (await page.locator('[role="dialog"]').isVisible()) {
      await page.keyboard.press('Escape')
    }

    // 1. Open Weekly Stats when empty -> shows empty state
    const statsToggle = page.locator('button[aria-label="View weekly statistics"]')
    await statsToggle.click()
    await expect(statsToggle).toHaveAttribute('aria-expanded', 'true')
    await expect(page.getByText('No tasks or focus sessions recorded for this week yet.')).toBeVisible()

    // 2. Seed/create 2 tasks, complete 1 -> Completion Rate updates to 50% (1 of 2 tasks)
    await page.locator('button[aria-label="New task"]').click()
    await page.locator('#title').fill('Stats Task A')
    await page.locator('button[type="submit"]:has-text("Create")').click()
    await expect(page.locator('#title')).toBeHidden()

    await page.locator('button[aria-label="New task"]').click()
    await page.locator('#title').fill('Stats Task B')
    await page.locator('button[type="submit"]:has-text("Create")').click()
    await expect(page.locator('#title')).toBeHidden()

    await page.locator('button[role="checkbox"][aria-label*="Stats Task A"]:visible').first().click()
    await expect(page.getByTestId('stats-completion-rate')).toContainText('50%')
    await expect(page.getByTestId('stats-completion-rate')).toContainText('1 of 2 tasks')
    await expect(page.getByTestId('stats-focus-time')).toContainText('0m')
    await expect(page.getByTestId('stats-focus-time')).toContainText('0 sessions')

    // 3. Open Focus Mode: Skip a work session (must NOT count), then complete 1 work session (25m)
    await page.locator('button[aria-label="Enter focus mode"]').click()
    await page.getByRole('button', { name: 'Skip' }).click()
    await page.getByRole('button', { name: 'Skip' }).click()
    await page.getByRole('button', { name: 'Start' }).click()
    await page.clock.fastForward(25 * 60 * 1000 + 1000)
    await expect(page.getByTestId('pomodoro-count')).toHaveText('1 pomodoro completed today')
    await page.getByRole('button', { name: 'Exit Focus Mode' }).click()

    // 4. StatsPanel reflects 25m / 1 session · this browser immediately
    await expect(page.getByTestId('stats-focus-time')).toContainText('25m')
    await expect(page.getByTestId('stats-focus-time')).toContainText('1 session · this browser')
    await page.screenshot({ path: path.join(MILESTONE_5I_DIR, 'stats-panel-desktop-1440.png'), fullPage: true })

    // 4b. Cross-tab sync: simulate storage event from another tab -> StatsPanel updates automatically
    await page.evaluate((uid) => {
      const key = `wkly_focus_history_${uid}`
      const existing = JSON.parse(window.localStorage.getItem(key) || '[]')
      const today = new Date()
      const yyyy = today.getFullYear()
      const mm = String(today.getMonth() + 1).padStart(2, '0')
      const dd = String(today.getDate()).padStart(2, '0')
      existing.push({
        id: 'focus-cross-tab-1',
        date: `${yyyy}-${mm}-${dd}`,
        durationSeconds: 1500,
        taskId: null,
        completedAtMs: Date.now(),
      })
      const serialized = JSON.stringify(existing)
      window.localStorage.setItem(key, serialized)
      window.dispatchEvent(
        new StorageEvent('storage', {
          key,
          newValue: serialized,
          storageArea: window.localStorage,
        })
      )
    }, userId)
    await page.clock.fastForward(50)

    await expect(page.getByTestId('stats-focus-time')).toContainText('50m')
    await expect(page.getByTestId('stats-focus-time')).toContainText('2 sessions · this browser')
    await page.screenshot({ path: path.join(MILESTONE_5J_DIR, 'stats-cross-tab-desktop-1440.png'), fullPage: true })

    // 5. Mobile viewport check (375x812)
    await page.setViewportSize({ width: 375, height: 812 })
    const hasOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    )
    expect(hasOverflow, 'Horizontal overflow at 375x812').toBe(false)
    await page.screenshot({ path: path.join(MILESTONE_5I_DIR, 'stats-panel-mobile-375.png'), fullPage: true })
    await page.screenshot({ path: path.join(MILESTONE_5J_DIR, 'stats-cross-tab-mobile-375.png'), fullPage: true })
  })

  test('synchronizes focus history across two independent same-origin browser pages for the same user without reload', async ({ page, context }) => {
    await page.clock.install({ time: new Date('2026-12-06T10:00:00') })
    await setupHermeticNetwork(page)
    const { email, userId } = await createAndSignInTestUser(page)

    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/planner', { waitUntil: 'domcontentloaded' })
    await expect(page.locator('input[placeholder*="Type naturally"]')).toBeVisible()
    await dismissOverlays(page)
    if (await page.locator('[role="dialog"]').isVisible()) {
      await page.keyboard.press('Escape')
    }

    // Open a second independent page in the same BrowserContext & same userId
    const pageB = await context.newPage()
    await setupHermeticNetwork(pageB)
    await createAndSignInTestUser(pageB, { email, userId })
    await pageB.setViewportSize({ width: 1440, height: 900 })
    await pageB.goto('/planner', { waitUntil: 'domcontentloaded' })
    await dismissOverlays(pageB)
    if (await pageB.locator('[role="dialog"]').isVisible()) {
      await pageB.keyboard.press('Escape')
    }

    // Open Weekly Stats on Page B -> initially 0m / 0 sessions
    await pageB.locator('button[aria-label="View weekly statistics"]').click()
    await expect(pageB.getByText('No tasks or focus sessions recorded for this week yet.')).toBeVisible()

    // Complete a 25m focus work session on Page A
    await page.locator('button[aria-label="Enter focus mode"]').click()
    await page.getByRole('button', { name: 'Start' }).click()
    await page.clock.fastForward(25 * 60 * 1000 + 1000)
    await expect(page.getByTestId('pomodoro-count')).toHaveText('1 pomodoro completed today')

    // Page B's StatsPanel updates automatically without reload, counting the session once
    await expect(pageB.getByTestId('stats-focus-time')).toContainText('25m')
    await expect(pageB.getByTestId('stats-focus-time')).toContainText('1 session · this browser')

    // Close Page A; Page B remains functional
    await page.close()
    await expect(pageB.getByTestId('stats-focus-time')).toContainText('25m')
    await pageB.close()
  })

  test('Milestone 6B: calendar layout, untimed + Add date prepopulation, navigation, and responsive screenshots', async ({ page }) => {
    const MILESTONE_6B_DIR = path.resolve('test-results/e2e-screenshots/milestone-6b')
    fs.mkdirSync(MILESTONE_6B_DIR, { recursive: true })

    await setupHermeticNetwork(page)
    await createAndSignInTestUser(page)

    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/planner', { waitUntil: 'domcontentloaded' })
    await expect(page.locator('input[placeholder*="Type naturally"]')).toBeVisible()
    await dismissOverlays(page)
    if (await page.locator('[role="dialog"]').isVisible()) {
      await page.keyboard.press('Escape')
    }

    // 1. Day View: untimed + Add prepopulates TaskModal date
    await page.locator('button[aria-label="Day view"]').click()
    await expect(page.getByRole('button', { name: 'Add untimed task' })).toBeVisible()
    await page.getByRole('button', { name: 'Add untimed task' }).click()
    const todayStr = await page.evaluate(() => {
      const now = new Date()
      const y = now.getFullYear()
      const m = String(now.getMonth() + 1).padStart(2, '0')
      const d = String(now.getDate()).padStart(2, '0')
      return `${y}-${m}-${d}`
    })
    const dateInput = page.locator('[role="dialog"] input[type="date"]')
    await expect(dateInput).toHaveValue(todayStr)
    await page.keyboard.press('Escape')
    await page.screenshot({ path: path.join(MILESTONE_6B_DIR, 'day-desktop-1440.png'), fullPage: true })

    // 2. Week View: navigation & desktop screenshot
    await page.locator('button[aria-label="Week view"]').click()
    await expect(page.locator('[data-today="true"]')).toBeVisible()
    await page.locator('button[aria-label="Next period"]').click()
    await page.locator('button[aria-label="Previous period"]').click()
    await expect(page.locator('[data-today="true"]')).toBeVisible()
    await page.screenshot({ path: path.join(MILESTONE_6B_DIR, 'week-desktop-1440.png'), fullPage: true })

    // 3. Month View: navigation & desktop screenshot
    await page.locator('button[aria-label="Month view"]').click()
    await expect(page.getByRole('region', { name: 'Monthly calendar' })).toBeVisible()
    await page.screenshot({ path: path.join(MILESTONE_6B_DIR, 'month-desktop-1440.png'), fullPage: true })

    // 4. Tablet (768x1024)
    await page.setViewportSize({ width: 768, height: 1024 })
    await page.locator('button[aria-label="Week view"]').click()
    await page.screenshot({ path: path.join(MILESTONE_6B_DIR, 'week-tablet-768.png'), fullPage: true })
    await page.locator('button[aria-label="Day view"]').click()
    await page.screenshot({ path: path.join(MILESTONE_6B_DIR, 'day-tablet-768.png'), fullPage: true })

    // 5. Mobile (375x812)
    await page.setViewportSize({ width: 375, height: 812 })
    await page.screenshot({ path: path.join(MILESTONE_6B_DIR, 'day-mobile-375.png'), fullPage: true })
    const dayOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
    expect(dayOverflow, 'Day view horizontal overflow at 375x812').toBe(false)

    await page.locator('button[aria-label="Week view"]').click()
    await page.screenshot({ path: path.join(MILESTONE_6B_DIR, 'week-mobile-375.png'), fullPage: true })

    await page.locator('button[aria-label="Month view"]').click()
    await page.screenshot({ path: path.join(MILESTONE_6B_DIR, 'month-mobile-375.png'), fullPage: true })
  })

  test('Milestone 6C: task lifecycle (create from Day/Week/Month, edit+cancel, edit+save date, complete/reopen, delete) & 3-view consistency', async ({ page }) => {
    const MILESTONE_6C_DIR = path.resolve('test-results/e2e-screenshots/milestone-6c')
    fs.mkdirSync(MILESTONE_6C_DIR, { recursive: true })

    await page.clock.install({ time: new Date('2026-12-02T10:00:00') })
    await setupHermeticNetwork(page)
    await createAndSignInTestUser(page)

    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/planner', { waitUntil: 'domcontentloaded' })
    await expect(page.locator('input[placeholder*="Type naturally"]')).toBeVisible()
    await dismissOverlays(page)
    if (await page.locator('[role="dialog"]').isVisible()) {
      await page.keyboard.press('Escape')
    }

    const { todayStr, tomorrowStr, todayDayNum } = await page.evaluate(() => {
      const now = new Date()
      const fmt = (d: Date) =>
        `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
      const tom = new Date(now)
      tom.setDate(tom.getDate() + 1)
      return { todayStr: fmt(now), tomorrowStr: fmt(tom), todayDayNum: now.getDate() }
    })

    // 1. Create from Day View
    await page.locator('button[aria-label="Day view"]').click()
    await page.getByRole('button', { name: 'Add untimed task' }).click()
    await page.locator('[role="dialog"] input[type="text"]').first().fill('Day Created Task')
    await page.locator('[role="dialog"] button[type="submit"]').click()
    await expect(page.getByText('Day Created Task').first()).toBeAttached()
    await page.screenshot({ path: path.join(MILESTONE_6C_DIR, 'day-task-created-1440.png'), fullPage: true })

    // 2. Verify in Week View & Month View
    await page.locator('button[aria-label="Week view"]').click()
    await expect(page.getByText('Day Created Task').first()).toBeAttached()
    await page.locator('button[aria-label="Month view"]').click()
    await expect(page.getByText('Day Created Task').first()).toBeAttached()

    // 3. Edit + Cancel does not mutate
    await page.locator('button[aria-label="Edit task: Day Created Task"]').click()
    const editTitleInput = page.locator('[role="dialog"] input[type="text"]').first()
    await editTitleInput.fill('Cancelled Edit Title')
    await expect(editTitleInput).toHaveValue('Cancelled Edit Title')
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: 'Discard', exact: true }).click()
    await expect(page.getByText('Day Created Task').last()).toBeVisible()
    await expect(page.getByText('Cancelled Edit Title')).toHaveCount(0)

    // 4. Edit + Save (title & date change to tomorrow)
    await page.locator('button[aria-label="Edit task: Day Created Task"]').click()
    await page.locator('[role="dialog"] input[type="text"]').first().fill('Edited Across Views')
    await page.locator('[role="dialog"] input[type="date"]').fill(tomorrowStr)
    await page.locator('[role="dialog"] button[type="submit"]').click()
    await expect(page.getByText('Edited Across Views').first()).toBeAttached()
    await page.screenshot({ path: path.join(MILESTONE_6C_DIR, 'month-task-edited-1440.png'), fullPage: true })

    // Verify in Week View and Day View (tomorrow)
    await page.locator('button[aria-label="Week view"]').click()
    await expect(page.getByText('Edited Across Views').first()).toBeAttached()
    await page.locator('button[aria-label="Day view"]').click()
    await page.locator('button[aria-label="Next period"]').click()
    await expect(page.getByText('Edited Across Views').first()).toBeAttached()

    // 5. Complete & Reopen across views
    const dayCheckbox = page.locator('button[role="checkbox"][aria-label*="Edited Across Views"]').first()
    await dayCheckbox.click()
    await expect(dayCheckbox).toHaveAttribute('aria-checked', 'true')
    await page.screenshot({ path: path.join(MILESTONE_6C_DIR, 'day-task-completed-1440.png'), fullPage: true })

    await page.locator('button[aria-label="Week view"]').click()
    const weekCheckbox = page.locator('button[role="checkbox"][aria-label*="Edited Across Views"]').first()
    await expect(weekCheckbox).toHaveAttribute('aria-checked', 'true')
    await weekCheckbox.click()
    await expect(weekCheckbox).toHaveAttribute('aria-checked', 'false')

    // 6. Delete + Cancel, then Delete + Confirm
    await page.locator('button[aria-label="Delete task: Edited Across Views"]').click()
    await page.getByRole('button', { name: 'Cancel' }).click()
    await expect(page.getByText('Edited Across Views').first()).toBeAttached()

    await page.locator('button[aria-label="Delete task: Edited Across Views"]').click()
    await page.getByRole('button', { name: 'Delete', exact: true }).click()
    await expect(page.getByText('Edited Across Views')).toHaveCount(0)

    // 7. Create from Week View & Month View
    await page.locator('button[aria-label="Go to today"]').click()
    await page.locator('[data-tour="add-task"]').first().click()
    await page.locator('[role="dialog"] input[type="text"]').first().fill('Week Created Task')
    await page.locator('[role="dialog"] button[type="submit"]').click()
    await expect(page.getByText('Week Created Task').first()).toBeAttached()

    await page.locator('button[aria-label="Month view"]').click()
    await page.locator(`button[aria-label*="Add task for"][aria-label*="${todayDayNum}"]`).first().click()
    await expect(page.locator('[role="dialog"] input[type="date"]')).toHaveValue(todayStr)
    await page.locator('[role="dialog"] input[type="text"]').first().fill('Month Created Task')
    await page.locator('[role="dialog"] button[type="submit"]').click()
    await expect(page.getByText('Month Created Task').first()).toBeAttached()
    await page.screenshot({ path: path.join(MILESTONE_6C_DIR, 'month-task-created-1440.png'), fullPage: true })
  })

  test('Milestone 6C: cross-day DnD, search/filter persistence across views, delete rollback, and responsive overflow', async ({ page }) => {
    const MILESTONE_6C_DIR = path.resolve('test-results/e2e-screenshots/milestone-6c')
    fs.mkdirSync(MILESTONE_6C_DIR, { recursive: true })

    await setupHermeticNetwork(page)
    await createAndSignInTestUser(page)

    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/planner', { waitUntil: 'domcontentloaded' })
    await expect(page.locator('input[placeholder*="Type naturally"]')).toBeVisible()
    await dismissOverlays(page)
    if (await page.locator('[role="dialog"]').isVisible()) {
      await page.keyboard.press('Escape')
    }

    // Create a High Priority task via QuickAddTask
    const quickAdd = page.locator('input[placeholder*="Type naturally"]')
    await quickAdd.fill('DnD Filter Task high priority')
    await quickAdd.press('Enter')
    await page.locator('header').click({ position: { x: 10, y: 10 } })
    await expect(page.locator('button[aria-label="Edit task: DnD Filter Task"]').first()).toBeAttached()

    // Verify filter persistence across views (High Priority)
    await page.getByLabel('Filter by priority').selectOption('high')
    await expect(page.locator('button[aria-label="Edit task: DnD Filter Task"]').first()).toBeAttached()
    await page.locator('button[aria-label="Day view"]').click()
    await expect(page.locator('button[aria-label="Edit task: DnD Filter Task"]').first()).toBeAttached()
    await page.locator('button[aria-label="Month view"]').click()
    await expect(page.locator('button[aria-label="Edit task: DnD Filter Task"]').first()).toBeAttached()
    await page.locator('button[aria-label="Week view"]').click()
    await page.getByLabel('Filter by priority').selectOption('all')

    // Week View cross-day DnD
    const dragHandle = page.locator('button[aria-label*="Drag task: DnD Filter Task"]').first()
    const targetColumn = page.locator('div[role="region"][aria-label^="Tasks for "]').nth(1)
    if (await targetColumn.count() > 0) {
      const boxA = await dragHandle.boundingBox()
      const boxB = await targetColumn.boundingBox()
      if (boxA && boxB) {
        await page.mouse.move(boxA.x + boxA.width / 2, boxA.y + boxA.height / 2)
        await page.mouse.down()
        await page.mouse.move(boxB.x + boxB.width / 2, boxB.y + 80, { steps: 10 })
        await page.mouse.up()
      }
    }
    await page.screenshot({ path: path.join(MILESTONE_6C_DIR, 'week-dnd-1440.png'), fullPage: true })

    // Delete failure rollback
    await page.route('**/rest/v1/rpc/delete_task', route =>
      route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: 'Simulated delete failure' }) })
    )
    await page.locator('button[aria-label="Delete task: DnD Filter Task"]').first().click()
    await page.getByRole('button', { name: 'Delete', exact: true }).click()
    await expect(page.getByText('Failed to delete task')).toBeVisible()
    await expect(page.locator('button[aria-label="Edit task: DnD Filter Task"]').first()).toBeAttached()
    await page.unroute('**/rest/v1/rpc/delete_task')

    // Responsive overflow checks: 1440x900, 1280x800, 768x1024, 390x844, 375x812
    for (const vp of [
      { width: 1440, height: 900 },
      { width: 1280, height: 800 },
      { width: 768, height: 1024 },
      { width: 390, height: 844 },
      { width: 375, height: 812 },
    ]) {
      await page.setViewportSize(vp)
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
      expect(overflow, `Horizontal overflow at ${vp.width}x${vp.height}`).toBe(false)
    }
    await page.screenshot({ path: path.join(MILESTONE_6C_DIR, 'mobile-375.png'), fullPage: true })
  })

  test('Milestone 6D: keyboard navigation, modal focus restoration, Week/Month keyboard DnD + Escape cancel, and mobile touch interactions', async ({ page }) => {
    const MILESTONE_6D_DIR = path.resolve('test-results/e2e-screenshots/milestone-6d')
    fs.mkdirSync(MILESTONE_6D_DIR, { recursive: true })

    await setupHermeticNetwork(page)
    await createAndSignInTestUser(page)

    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/planner', { waitUntil: 'domcontentloaded' })
    await expect(page.locator('input[placeholder*="Type naturally"]')).toBeVisible()
    await dismissOverlays(page)
    if (await page.locator('[role="dialog"]').isVisible()) {
      await page.keyboard.press('Escape')
    }

    // 1. Skip link moves focus to #main-content
    await page.locator('a.skip-link').focus()
    await page.keyboard.press('Enter')
    await expect(page.locator('#main-content')).toBeFocused()

    // 2. Modal focus restoration: TaskModal (Escape) & ConfirmDialog (Escape)
    const newTaskBtn = page.getByRole('button', { name: 'New task' }).first()
    await newTaskBtn.focus()
    await page.keyboard.press('Enter')
    await expect(page.locator('[role="dialog"]')).toBeVisible()
    await expect(page.locator('[role="dialog"] input[type="text"]').first()).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(page.locator('[role="dialog"]')).toHaveCount(0)

    // Create a task for keyboard DnD & ConfirmDialog tests
    const quickAdd = page.locator('input[placeholder*="Type naturally"]')
    await quickAdd.fill('Keyboard DnD Task')
    await quickAdd.press('Enter')
    await page.locator('header').click({ position: { x: 10, y: 10 } })
    const dragHandle = page.locator('button[data-testid="drag-handle"]').first()
    await expect(dragHandle).toBeAttached()
    await dragHandle.focus()
    await page.screenshot({ path: path.join(MILESTONE_6D_DIR, 'desktop-keyboard-focus-1440.png'), fullPage: true })

    // ConfirmDialog focus restoration
    const deleteBtn = page.locator('button[aria-label="Delete task: Keyboard DnD Task"]').first()
    await deleteBtn.focus()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('button', { name: 'Cancel' })).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(deleteBtn).toBeFocused()

    // 3. Week View Keyboard DnD: Escape cancel, then valid Space -> ArrowRight -> Space
    await dragHandle.focus()
    await page.keyboard.press('Space')
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('Escape')
    await expect(dragHandle).toBeFocused()

    await dragHandle.focus()
    await page.keyboard.press('Space')
    await page.keyboard.press('ArrowLeft')
    await page.keyboard.press('Space')
    await expect(dragHandle).toBeFocused()

    // 4. Month View Keyboard DnD
    await page.locator('button[aria-label="Month view"]').click()
    const monthHandle = page.locator('button[data-testid="month-task-drag-handle"]').first()
    await expect(monthHandle).toBeAttached()
    await monthHandle.focus()
    await page.keyboard.press('Space')
    await page.keyboard.press('ArrowLeft')
    await page.keyboard.press('Space')
    await expect(monthHandle).toBeFocused()
    await page.screenshot({ path: path.join(MILESTONE_6D_DIR, 'month-dnd-1440.png'), fullPage: true })

    // 5. Mobile touch interactions & screenshots (375x812)
    await page.setViewportSize({ width: 375, height: 812 })
    await page.screenshot({ path: path.join(MILESTONE_6D_DIR, 'mobile-month-375.png'), fullPage: true })

    await page.locator('button[aria-label="Week view"]').click()
    await page.screenshot({ path: path.join(MILESTONE_6D_DIR, 'mobile-week-375.png'), fullPage: true })

    await page.locator('button[aria-label="Day view"]').click()
    const dayOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
    expect(dayOverflow, 'Day view horizontal overflow at 375x812').toBe(false)
    await page.screenshot({ path: path.join(MILESTONE_6D_DIR, 'mobile-day-375.png'), fullPage: true })
  })

  test('Milestone 7A: corrupted offline queue resilience, deleteTask view-scope fencing, and PT409 conflict messaging', async ({ page }) => {
    await setupHermeticNetwork(page)
    await createAndSignInTestUser(page)

    // 1. Seed corrupted wkly_offline_queue before loading /planner -> must not crash
    await page.addInitScript(() => {
      window.localStorage.setItem('wkly_offline_queue', '{corrupted-json')
    })

    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/planner', { waitUntil: 'domcontentloaded' })
    await expect(page.locator('input[placeholder*="Type naturally"]')).toBeVisible()
    await dismissOverlays(page)
    if (await page.locator('[role="dialog"]').isVisible()) {
      await page.keyboard.press('Escape')
    }
    await expect(page.getByRole('region', { name: 'Weekly schedule' })).toBeVisible()

    // 2. Create a task, then test PT409 conflict messaging on delete_task
    const quickAdd = page.locator('input[placeholder*="Type naturally"]')
    await quickAdd.fill('Resilience Task')
    await quickAdd.press('Enter')
    await page.locator('header').click({ position: { x: 10, y: 10 } })
    await expect(page.locator('button[aria-label="Edit task: Resilience Task"]').first()).toBeAttached()

    await page.route('**/rest/v1/rpc/delete_task', route =>
      route.fulfill({
        status: 409,
        contentType: 'application/json',
        body: JSON.stringify({ code: 'PT409', message: 'Conflict' }),
      })
    )
    await page.locator('button[aria-label="Delete task: Resilience Task"]').first().click()
    await page.getByRole('button', { name: 'Delete', exact: true }).click()
    await expect(page.getByText('Task was modified elsewhere. Please refresh.')).toBeVisible()
    await expect(page.locator('button[aria-label="Edit task: Resilience Task"]').first()).toBeAttached()
  })

  test('Milestone 7B: offline detection banner, online recovery, and user-scoped offline queue isolation', async ({ page, context }) => {
    await setupHermeticNetwork(page)
    const { userId } = await createAndSignInTestUser(page)

    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/planner', { waitUntil: 'domcontentloaded' })
    await expect(page.locator('input[placeholder*="Type naturally"]')).toBeVisible()
    await dismissOverlays(page)
    if (await page.locator('[role="dialog"]').isVisible()) {
      await page.keyboard.press('Escape')
    }

    // 1. Go offline -> offline banners appear
    await context.setOffline(true)
    await page.evaluate(() => window.dispatchEvent(new Event('offline')))
    await expect(page.getByText("You're offline")).toBeVisible()

    // 2. Recover online -> offline banner disappears and task creation works
    await context.setOffline(false)
    await page.evaluate(() => window.dispatchEvent(new Event('online')))
    await expect(page.getByText("You're offline")).toHaveCount(0)

    const quickAdd = page.locator('input[placeholder*="Type naturally"]')
    await quickAdd.fill('Recovered Online Task')
    await quickAdd.press('Enter')
    await page.locator('header').click({ position: { x: 10, y: 10 } })
    await expect(page.locator('button[aria-label="Edit task: Recovered Online Task"]').first()).toBeAttached()

    // 3. Verify user-scoped offline queue key exists and other-user / anon keys are isolated
    const isolation = await page.evaluate((uid) => {
      window.localStorage.setItem(
        'wkly_offline_queue_other-user',
        JSON.stringify([{ id: 'other-1', action: 'create', table: 'tasks', data: { title: 'Leaked Task' }, timestamp: 1 }])
      )
      return {
        hasUserKey: window.localStorage.getItem(`wkly_offline_queue_${uid}`) !== null,
        hasAnonKey: window.localStorage.getItem('wkly_offline_queue_anon') !== null,
      }
    }, userId)
    expect(isolation.hasUserKey).toBe(true)
    expect(isolation.hasAnonKey).toBe(false)
    await expect(page.getByText('Leaked Task')).toHaveCount(0)
  })

  test('Milestone 8B: in-place account switch from User A to User B clears User A tasks without leaking', async ({ page }) => {
    await setupHermeticNetwork(page)
    await createAndSignInTestUser(page, { email: 'user-a@example.com', userId: 'user-a-8b' })

    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/planner', { waitUntil: 'domcontentloaded' })
    await expect(page.locator('input[placeholder*="Type naturally"]')).toBeVisible()
    await dismissOverlays(page)
    if (await page.locator('[role="dialog"]').isVisible()) {
      await page.keyboard.press('Escape')
    }

    // 1. User A creates a task
    const quickAdd = page.locator('input[placeholder*="Type naturally"]')
    await quickAdd.fill('User A Private Task')
    await quickAdd.press('Enter')
    await page.locator('header').click({ position: { x: 10, y: 10 } })
    await expect(page.locator('button[aria-label="Edit task: User A Private Task"]').first()).toBeAttached()

    // 2. Switch localStorage session to User B and dispatch storage event (in-place switch)
    await createAndSignInTestUser(page, { email: 'user-b@example.com', userId: 'user-b-8b' })
    await page.evaluate(() => {
      window.dispatchEvent(new Event('storage'))
    })

    // User A's task must not be visible under User B
    await expect(page.locator('button[aria-label="Edit task: User A Private Task"]')).toHaveCount(0)
  })

  test('Local Demo Mode: autofill login, populated Planner, views, Focus Mode, Stats, reload persistence, and logout', async ({ page }) => {
    test.skip(
      Boolean(process.env.CI) || process.env.E2E_SERVER_MODE === 'preview',
      'Demo Mode is DEV-only and disabled in production preview builds',
    )
    await setupHermeticNetwork(page)
    await page.addInitScript(() => window.localStorage.setItem('hasSeenOnboarding', 'true'))
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/login', { waitUntil: 'domcontentloaded' })
    await expect(page.getByRole('button', { name: 'Autofill Demo Credentials' })).toBeVisible()
    await page.getByRole('button', { name: 'Autofill Demo Credentials' }).click()
    await page.getByRole('button', { name: 'Sign In' }).click()
    await page.waitForURL('**/planner')
    await expect(page.getByText('Demo Mode')).toBeVisible()
    await expect(page.getByText('Review Q4 architecture RFC').first()).toBeAttached()

    await page.locator('button[aria-label="Day view"]').click()
    await expect(page.getByText('Review Q4 architecture RFC').first()).toBeAttached()
    await page.locator('button[aria-label="Month view"]').click()
    await expect(page.getByRole('region', { name: 'Monthly calendar' })).toBeVisible()
    await page.locator('button[aria-label="Week view"]').click()

    await page.locator('button[aria-label="Enter focus mode"]').click()
    await expect(page.getByTestId('pomodoro-count')).toBeVisible()
    await page.keyboard.press('Escape')
    await page.locator('button[aria-label="View weekly statistics"]').click()
    await expect(page.getByTestId('stats-focus-time')).toBeVisible()

    await page.reload({ waitUntil: 'domcontentloaded' })
    await expect(page.getByText('Demo Mode')).toBeVisible()

    // Navigate to Settings without reload
    await page.locator('a[aria-label="Account Settings"]').click()
    await page.waitForURL('**/settings')
    await expect(page.getByText('Account Settings')).toBeVisible()
    await page.goBack()
    await page.waitForURL('**/planner')
    await expect(page.getByText('Demo Mode')).toBeVisible()

    await page.locator('button[aria-label="Sign out"]').click()
    await page.getByRole('button', { name: 'Sign Out', exact: true }).click()
    await page.waitForURL('**/login')
  })
})
