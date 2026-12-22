import fs from 'fs'
import { test, expect } from '@playwright/test'
import { createAndSignInTestUser, getBlockedRequests, setupHermeticNetwork } from './utils'

test.describe('Personal Data Backup & Restore', () => {
  test.beforeEach(async ({ page }) => {
    await setupHermeticNetwork(page)
  })

  test.afterEach(async ({ page }) => {
    expect(getBlockedRequests(page)).toEqual([])
  })

  test('exports backup JSON excluding secrets and unrelated storage', async ({ page }) => {
    const creds = await createAndSignInTestUser(page)
    await page.goto('/settings')
    await expect(page.getByRole('heading', { name: 'Data & Backup' })).toBeVisible()

    await page.evaluate((uid) => {
      localStorage.setItem(`wkly_personal_plan_${uid}_2026-12-16`, JSON.stringify(['t1', 't2']))
      localStorage.setItem(`wkly_task_estimates_${uid}`, JSON.stringify({ t1: 30 }))
      localStorage.setItem(`wkly_daily_capacity_${uid}_2026-12-16`, '180')
      localStorage.setItem(
        `wkly_focus_history_${uid}`,
        JSON.stringify([
          { id: 's1', date: '2026-12-16', durationSeconds: 900, taskId: 't1', completedAtMs: 1000 },
        ])
      )
      localStorage.setItem(`wkly_offline_queue_${uid}`, JSON.stringify([{ id: 'q1' }]))
      localStorage.setItem('sb-test-auth-token', 'secret-token-value')
    }, creds.userId)

    const downloadPromise = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Export Backup' }).click()
    const download = await downloadPromise

    expect(download.suggestedFilename()).toMatch(/^wkly-backup-\d{4}-\d{2}-\d{2}\.json$/)
    const filePath = await download.path()
    expect(filePath).toBeTruthy()
    const raw = fs.readFileSync(filePath!, 'utf-8')
    const parsed = JSON.parse(raw)

    expect(parsed.format).toBe('wkly-personal-backup')
    expect(parsed.schemaVersion).toBe(2)
    expect(parsed.sourceUserId).toBe(creds.userId)
    expect(parsed.data.taskEstimates).toEqual({ t1: 30 })
    expect(parsed.data.focusHistory).toHaveLength(1)
    expect(raw).not.toContain('secret-token-value')
    expect(raw).not.toContain('q1')
  })

  test('validates and previews backup, rejects invalid JSON/version, and supports merge & replace', async ({
    page,
  }) => {
    const creds = await createAndSignInTestUser(page)
    await page.goto('/settings')

    const fileInput = page.getByLabel('Select backup JSON file')

    // 1. Reject invalid JSON
    await fileInput.setInputFiles({
      name: 'bad.json',
      mimeType: 'application/json',
      buffer: Buffer.from('{not valid json'),
    })
    await expect(page.getByRole('alert')).toContainText('not valid JSON')

    // 2. Reject unsupported schema version
    await fileInput.setInputFiles({
      name: 'v99.json',
      mimeType: 'application/json',
      buffer: Buffer.from(
        JSON.stringify({
          format: 'wkly-personal-backup',
          schemaVersion: 99,
          app: 'wkly',
          exportedAt: '2026-12-16T00:00:00Z',
          sourceUserId: creds.userId,
          data: {},
        })
      ),
    })
    await expect(page.getByRole('alert')).toContainText('Unsupported backup schema version')

    // 3. Seed existing data and preview valid backup (zero writes before confirmation)
    await page.evaluate((uid) => {
      localStorage.setItem(`wkly_task_estimates_${uid}`, JSON.stringify({ t1: 15, t_old: 20 }))
      localStorage.setItem('unrelated_key', 'preserve-me')
    }, creds.userId)

    const validBackup = {
      format: 'wkly-personal-backup',
      schemaVersion: 1,
      app: 'wkly',
      exportedAt: '2026-12-16T10:00:00.000Z',
      sourceUserId: creds.userId,
      categories: ['personalPlans', 'taskEstimates', 'dailyCapacities', 'focusHistory', 'dismissedCalibrations'],
      data: {
        personalPlans: { '2026-12-16': ['t1'] },
        taskEstimates: { t1: 45, t2: 60 },
        dailyCapacities: { '2026-12-16': 240 },
        focusHistory: [
          { id: 's-new', date: '2026-12-16', durationSeconds: 1200, taskId: 't2', completedAtMs: 2000 },
        ],
        dismissedCalibrations: {},
      },
    }

    await fileInput.setInputFiles({
      name: 'valid.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(validBackup)),
    })
    await expect(page.getByText('Backup Preview')).toBeVisible()
    await expect(page.getByText('Task estimates: 2')).toBeVisible()

    // Verify nothing written yet
    const beforeConfirm = await page.evaluate((uid) => localStorage.getItem(`wkly_task_estimates_${uid}`), creds.userId)
    expect(JSON.parse(beforeConfirm!)).toEqual({ t1: 15, t_old: 20 })

    // 4. Merge restore: preserves t1=15 and t_old=20, adds t2=60
    await page.getByRole('button', { name: 'Confirm Restore' }).click()
    await expect(page.getByText('Backup Preview')).not.toBeVisible()
    const afterMerge = await page.evaluate((uid) => localStorage.getItem(`wkly_task_estimates_${uid}`), creds.userId)
    expect(JSON.parse(afterMerge!)).toEqual({ t1: 15, t_old: 20, t2: 60 })

    // 5. Replace restore: requires ConfirmDialog, overwrites estimates, preserves unrelated_key
    await fileInput.setInputFiles({
      name: 'valid.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(validBackup)),
    })
    await page.getByLabel(/Replace \(overwrite supported categories\)/).check()
    await page.getByRole('button', { name: 'Confirm Restore' }).click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await page.getByRole('button', { name: 'Replace Data' }).click()
    await expect(page.getByText('Backup Preview')).not.toBeVisible()

    const afterReplace = await page.evaluate((uid) => ({
      estimates: JSON.parse(localStorage.getItem(`wkly_task_estimates_${uid}`) || '{}'),
      unrelated: localStorage.getItem('unrelated_key'),
    }), creds.userId)
    expect(afterReplace.estimates).toEqual({ t1: 45, t2: 60 })
    expect(afterReplace.unrelated).toBe('preserve-me')
  })

  test('blocks cross-account import until explicit confirmation', async ({ page }) => {
    await createAndSignInTestUser(page)
    await page.goto('/settings')

    const otherBackup = {
      format: 'wkly-personal-backup',
      schemaVersion: 1,
      app: 'wkly',
      exportedAt: '2026-12-16T10:00:00.000Z',
      sourceUserId: 'other-user-id-999',
      categories: ['taskEstimates'],
      data: {
        personalPlans: {},
        taskEstimates: { t_other: 25 },
        dailyCapacities: {},
        focusHistory: [],
        dismissedCalibrations: {},
      },
    }

    await page.getByLabel('Select backup JSON file').setInputFiles({
      name: 'other.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(otherBackup)),
    })

    await expect(page.getByText(/different account/i)).toBeVisible()
    const confirmBtn = page.getByRole('button', { name: 'Confirm Restore' })
    await expect(confirmBtn).toBeDisabled()

    await page.locator('input[type="checkbox"]').check()
    await expect(confirmBtn).toBeEnabled()
  })
})
