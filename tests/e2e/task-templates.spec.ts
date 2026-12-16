import { test, expect } from '@playwright/test'
import { createAndSignInTestUser, dismissOverlays, getBlockedRequests, setupHermeticNetwork } from './utils'

test.describe('Reusable Task Templates', () => {
  test.beforeEach(async ({ page }) => {
    await setupHermeticNetwork(page)
  })

  test.afterEach(async ({ page }) => {
    expect(getBlockedRequests(page)).toEqual([])
  })

  test('creates, previews, instantiates with subtasks, edits, and deletes a template', async ({ page }) => {
    await createAndSignInTestUser(page)
    await page.goto('/planner')
    await dismissOverlays(page)

    // Open Template Library
    await page.getByRole('button', { name: 'Open template library' }).click()
    const dialog = page.getByRole('dialog', { name: 'Task Templates' })
    await expect(dialog).toBeVisible()

    // Create a new template with subtasks
    await dialog.getByRole('button', { name: '+ New Template' }).click()
    await dialog.getByLabel('Template Name').fill('Morning Routine')
    await dialog.getByLabel('Task 1 title').fill('Daily Standup Prep')
    await dialog.getByLabel('Task 1 subtasks').fill('Check calendar, Review PRs')
    await dialog.getByRole('button', { name: 'Save Template' }).click()

    // Preview & Instantiate
    await expect(dialog.getByText('Preview (1 task)')).toBeVisible()
    await expect(dialog.getByText('Check calendar')).toBeVisible()
    await dialog.getByRole('button', { name: 'Use Template' }).click()
    await expect(dialog).not.toBeVisible()

    // Verify instantiated task appears in Planner
    await expect(page.getByText('Daily Standup Prep').first()).toBeAttached()

    // Re-open, edit, and delete template
    await page.getByRole('button', { name: 'Open template library' }).click()
    await expect(dialog).toBeVisible()
    await dialog.getByRole('button', { name: 'Edit' }).click()
    await dialog.getByLabel('Template Name').fill('Updated Routine')
    await dialog.getByRole('button', { name: 'Save Template' }).click()
    await expect(dialog.getByRole('heading', { name: 'Updated Routine' })).toBeVisible()

    await dialog.getByRole('button', { name: 'Delete' }).click()
    await expect(dialog.getByText('No templates saved yet')).toBeVisible()
  })
})
