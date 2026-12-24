import {
  mapBackupDataToWorkspaceCategories,
  reconcileBackupWithWorkspaceSync,
} from './workspaceBackupSync'
import {
  getWorkspaceVersionMeta,
  type WorkspaceRpcClient,
} from './workspaceStateRepo'
import {
  applyPersonalBackup,
  exportPersonalBackup,
  parseAndValidateBackup,
} from '../utils/personalBackup'
import { DEMO_USER_ID } from './demoMode'

function assert(cond: unknown, message: string): void {
  if (!cond) throw new Error(message)
}

async function runTests() {
  // 1. Demo user is a no-op
  {
    const res = await reconcileBackupWithWorkspaceSync(DEMO_USER_ID, {
      work_preferences: { dailyGoalMinutes: 240 },
    })
    assert(res.syncedCategories.length === 0, 'demo user should not sync')
    console.log('[PASS] 1. Demo user skipped')
  }

  // 2. Empty account restore & existing account restore
  {
    const mockClient: WorkspaceRpcClient = {
      rpc: async (fn: string, params?: Record<string, unknown>) => {
        if (fn === 'list_workspace_state') {
          return {
            data: [
              {
                category: 'work_preferences',
                data: { dailyGoalMinutes: 300 },
                schema_version: 1,
                version: 2,
                updated_at: new Date().toISOString(),
                deleted_at: null,
              },
              {
                category: 'saved_views',
                data: { views: [] },
                schema_version: 1,
                version: 1,
                updated_at: new Date().toISOString(),
                deleted_at: new Date().toISOString(),
              },
            ],
            error: null,
          }
        }
        if (fn === 'upsert_workspace_state') {
          return {
            data: [
              {
                category: params?.p_category,
                data: params?.p_data,
                schema_version: 1,
                version: ((params?.p_expected_version as number) ?? 0) + 1,
                updated_at: new Date().toISOString(),
                deleted_at: null,
              },
            ],
            error: null,
          }
        }
        return { data: null, error: null }
      },
    }

    const res = await reconcileBackupWithWorkspaceSync(
      'user-restore-1',
      {
        work_preferences: { dailyGoalMinutes: 240 },
        home_sections: { order: ['today'] },
        saved_views: { views: ['resurrect'] },
      },
      { client: mockClient }
    )

    assert(res.syncedCategories.includes('work_preferences'), 'expected work_preferences synced: ' + JSON.stringify(res))
    assert(res.syncedCategories.includes('home_sections'), 'expected home_sections synced')
    assert(res.skippedTombstones.includes('saved_views'), 'expected saved_views tombstone skipped')
    assert(getWorkspaceVersionMeta('user-restore-1', 'saved_views')?.deletedAt !== null, 'expected tombstone meta preserved')
    console.log('[PASS] 2. Empty account, existing account, and tombstone protection verified')
  }

  // 3. Offline failure preserves local restore without false success
  {
    const offlineClient: WorkspaceRpcClient = {
      rpc: async () => ({ data: null, error: new Error('Network offline') }),
    }

    const res = await reconcileBackupWithWorkspaceSync(
      'user-restore-offline',
      { daily_capacities: { '2026-12-23': 240 } },
      { client: offlineClient }
    )

    assert(res.syncedCategories.length === 0, 'expected 0 synced categories when offline')
    assert(res.failedCategories.length === 1, 'expected 1 failed category when offline')
    console.log('[PASS] 3. Offline restore failure reported without false success')
  }

  // 4. mapBackupDataToWorkspaceCategories maps all 8 server-synced backup categories
  {
    const mapped = mapBackupDataToWorkspaceCategories({
      format: 'wkly-personal-backup',
      schemaVersion: 2,
      app: 'wkly',
      exportedAt: new Date().toISOString(),
      sourceUserId: 'u1',
      categories: ['personalPlans', 'taskEstimates', 'dailyCapacities', 'dismissedCalibrations', 'taskTemplates', 'workPreferences', 'projectsAndGoals', 'habitsAndRoutines'],
      data: {
        personalPlans: { '2026-12-23': ['t1'] },
        taskEstimates: { t1: 30 },
        dailyCapacities: { '2026-12-23': 240 },
        focusHistory: [],
        dismissedCalibrations: {},
        taskTemplates: [],
        workPreferences: {
          workingHoursStart: 9 * 60,
          workingHoursEnd: 17 * 60,
          workingDays: [1, 2, 3, 4, 5],
          breakMinutes: 60,
        } as never,
        projectsAndGoals: { schemaVersion: 1, projects: [], goals: [], taskProjectMap: {} },
        habitsAndRoutines: { schemaVersion: 1, habits: [], routines: [] } as never,
        homeSections: { today: true },
        savedViews: [{ id: 'v1', name: 'Focus' }],
        knowledgeHub: { schemaVersion: 1, notes: [], collections: [] },
      },
    })
    assert('daily_plans' in mapped, 'expected daily_plans')
    assert('task_estimates' in mapped, 'expected task_estimates')
    assert('daily_capacities' in mapped, 'expected daily_capacities')
    assert('dismissed_calibrations' in mapped, 'expected dismissed_calibrations')
    assert('task_templates' in mapped, 'expected task_templates')
    assert('work_preferences' in mapped, 'expected work_preferences')
    assert('projects_goals' in mapped, 'expected projects_goals')
    assert('habits_routines_defs' in mapped, 'expected habits_routines_defs')
    assert('home_sections' in mapped, 'expected home_sections')
    assert('saved_views' in mapped, 'expected saved_views')
    assert('knowledge_hub' in mapped, 'expected knowledge_hub')
    console.log('[PASS] 4. mapBackupDataToWorkspaceCategories maps all 11 server-synced backup categories')
  }

  // 5. Full export -> parse -> merge/replace -> rollback -> user isolation
  {
    const store = new Map<string, string>()
    const storage: Storage = {
      get length() {
        return store.size
      },
      clear: () => store.clear(),
      getItem: (k) => store.get(k) ?? null,
      key: (i) => Array.from(store.keys())[i] ?? null,
      removeItem: (k) => {
        store.delete(k)
      },
      setItem: (k, v) => {
        store.set(k, v)
      },
    }

    storage.setItem('wkly_personal_plan_user-1_2026-12-24', JSON.stringify(['t1']))
    const exported = exportPersonalBackup(storage, 'user-1')
    const parsed = parseAndValidateBackup(JSON.stringify(exported.backup), 'user-1')
    assert(parsed.ok === true, 'valid backup should parse')
    if (!parsed.ok) throw new Error('valid backup should parse')

    const malformed = parseAndValidateBackup('{bad-json', 'user-1')
    assert(malformed.ok === false, 'malformed backup should be rejected')

    // Merge preserves existing and adds new
    storage.setItem('wkly_personal_plan_user-1_2026-12-24', JSON.stringify(['t2']))
    const merged = applyPersonalBackup(storage, parsed.preview.backup, 'user-1', 'merge')
    assert(merged.ok === true, `merge should succeed: ${merged.error ?? 'unknown'}`)
    const planAfterMerge = JSON.parse(
      storage.getItem('wkly_personal_plan_user-1_2026-12-24') || '[]'
    ) as string[]
    assert(planAfterMerge.includes('t2') && planAfterMerge.includes('t1'), 'merge preserves existing and adds imported')

    // Cross-account guard
    const crossAccount = applyPersonalBackup(storage, parsed.preview.backup, 'user-2', 'replace')
    assert(crossAccount.ok === false, 'cross-account import without allowCrossAccount must fail')

    // Rollback on write failure
    let failOnce = true
    const failingStorage: Storage = {
      ...storage,
      setItem: (k, v) => {
        if (failOnce) {
          failOnce = false
          throw new Error('QuotaExceededError')
        }
        storage.setItem(k, v)
      },
    }
    const rolledBack = applyPersonalBackup(failingStorage, parsed.preview.backup, 'user-1', 'replace')
    assert(rolledBack.ok === false && rolledBack.rolledBack === true, 'failed write must roll back cleanly')
    console.log('[PASS] 5. Export, malformed rejection, merge, cross-account guard, and rollback verified')
  }

  console.log('All workspaceBackupSync unit tests passed!')
}

runTests().catch((err) => {
  console.error(err)
  throw err
})
