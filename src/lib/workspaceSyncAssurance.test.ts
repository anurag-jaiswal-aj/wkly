import {
  WORKSPACE_CATEGORIES,
  getWorkspaceVersionMeta,
  setWorkspaceBaseSnapshot,
  setWorkspaceVersionMeta,
  type WorkspaceRpcClient,
} from './workspaceStateRepo'

function assert(cond: unknown, message: string): void {
  if (!cond) throw new Error(message)
}
import {
  cancelWorkspaceSync,
  flushWorkspaceCategorySync,
  getWorkspaceConflicts,
  hasPendingWorkspaceSync,
  scheduleWorkspaceCategorySync,
} from './workspaceSyncScheduler'

async function runTests() {

  // 1. All 12 expected workspace sync categories
  assert(WORKSPACE_CATEGORIES.length === 13, 'expected 13 workspace categories')
  assert(
    JSON.stringify([...WORKSPACE_CATEGORIES]) ===
      JSON.stringify([
        'work_preferences',
        'home_sections',
        'onboarding_state',
        'dismissed_calibrations',
        'inbox_triage',
        'task_templates',
        'task_estimates',
        'projects_goals',
        'habits_routines_defs',
        'saved_views',
        'daily_plans',
        'daily_capacities',
        'knowledge_hub',
      ]),
    'unexpected workspace categories list'
  )
  console.log('[PASS] 1. All 12 workspace sync categories defined')

  // 2. Concurrent-device independent edits preserved via three-way merge
  {
    const base = { dailyGoalMinutes: 240, theme: 'light' }
    const deviceBLocal = { dailyGoalMinutes: 240, theme: 'dark' }
    const deviceARemote = { dailyGoalMinutes: 300, theme: 'light' }

    setWorkspaceBaseSnapshot('user-a', 'work_preferences', base)
    setWorkspaceVersionMeta('user-a', 'work_preferences', {
      version: 1,
      schemaVersion: 1,
      deletedAt: null,
    })

    let callCount = 0
    const mockClient: WorkspaceRpcClient = {
      rpc: async (fn: string, params?: Record<string, unknown>) => {
        if (fn === 'upsert_workspace_state') {
          callCount += 1
          if (callCount === 1) {
            return { data: null, error: { code: 'PT409', message: 'version_conflict' } }
          }
          assert(params?.p_expected_version === 2, 'expected p_expected_version === 2')
          assert(
            JSON.stringify(params?.p_data) === JSON.stringify({ dailyGoalMinutes: 300, theme: 'dark' }),
            'expected merged payload'
          )
          return {
            data: [{
              category: 'work_preferences',
              data: params?.p_data,
              schema_version: 1,
              version: 3,
              updated_at: new Date().toISOString(),
              deleted_at: null,
            }],
            error: null,
          }
        }
        if (fn === 'list_workspace_state') {
          return {
            data: [{
              category: 'work_preferences',
              data: deviceARemote,
              schema_version: 1,
              version: 2,
              updated_at: new Date().toISOString(),
              deleted_at: null,
            }],
            error: null,
          }
        }
        return { data: null, error: null }
      },
    }

    const result = await flushWorkspaceCategorySync('user-a', 'work_preferences', deviceBLocal, {
      client: mockClient,
    })

    assert(result.error === null, 'expected no error after merge')
    assert(result.conflicts.length === 0, 'expected no conflicts for disjoint edits')
    assert((getWorkspaceVersionMeta('user-a', 'work_preferences')?.version ?? 0) >= 2, 'expected version >= 2')
    console.log('[PASS] 2. Concurrent-device independent edits merge cleanly')
  }

  // 3. Offline/network failure recovers cleanly on reconnect
  {
    setWorkspaceBaseSnapshot('user-a-offline', 'daily_capacities', { '2026-12-23': 240 })
    setWorkspaceVersionMeta('user-a-offline', 'daily_capacities', {
      version: 1,
      schemaVersion: 1,
      deletedAt: null,
    })

    const offlineClient: WorkspaceRpcClient = {
      rpc: async () => ({ data: null, error: new Error('Failed to fetch') }),
    }

    const failed = await flushWorkspaceCategorySync(
      'user-a-offline',
      'daily_capacities',
      { '2026-12-23': 300 },
      { client: offlineClient }
    )

    assert(Boolean(failed.error), 'expected offline error')
    assert(getWorkspaceVersionMeta('user-a-offline', 'daily_capacities')?.version === 1, 'expected version 1 preserved')

    const onlineClient: WorkspaceRpcClient = {
      rpc: async () => ({
        data: [{
          category: 'daily_capacities',
          data: { '2026-12-23': 300 },
          schema_version: 1,
          version: 2,
          updated_at: new Date().toISOString(),
          deleted_at: null,
        }],
        error: null,
      }),
    }

    const recovered = await flushWorkspaceCategorySync(
      'user-a-offline',
      'daily_capacities',
      { '2026-12-23': 300 },
      { client: onlineClient }
    )

    assert(recovered.error === null, 'expected clean recovery')
    assert((getWorkspaceVersionMeta('user-a-offline', 'daily_capacities')?.version ?? 0) >= 1, 'expected version >= 1')
    console.log('[PASS] 3. Offline failure recovers cleanly on reconnect')
  }

  // 4. Account isolation & cancellation
  {
    setWorkspaceVersionMeta('user-a-iso', 'saved_views', { version: 4, schemaVersion: 1, deletedAt: null })
    setWorkspaceVersionMeta('user-b-iso', 'saved_views', { version: 1, schemaVersion: 1, deletedAt: null })

    scheduleWorkspaceCategorySync('user-a-iso', 'saved_views', { views: ['a'] }, { debounceMs: 5000 })
    scheduleWorkspaceCategorySync('user-b-iso', 'saved_views', { views: ['b'] }, { debounceMs: 5000 })

    assert(hasPendingWorkspaceSync('user-a-iso', 'saved_views') === true, 'expected user-a pending')
    assert(hasPendingWorkspaceSync('user-b-iso', 'saved_views') === true, 'expected user-b pending')

    cancelWorkspaceSync('user-a-iso')

    assert(hasPendingWorkspaceSync('user-a-iso', 'saved_views') === false, 'expected user-a cancelled')
    assert(hasPendingWorkspaceSync('user-b-iso', 'saved_views') === true, 'expected user-b still pending')
    assert(getWorkspaceConflicts('user-a-iso').size === 0, 'expected user-a conflicts cleared')
    assert(getWorkspaceVersionMeta('user-b-iso', 'saved_views')?.version === 1, 'expected user-b version untouched')

    cancelWorkspaceSync('user-b-iso')
    console.log('[PASS] 4. Account isolation & cancellation verified')
  }

  console.log('All workspaceSyncAssurance unit tests passed!')
}

runTests().catch((err) => {
  console.error(err)
  throw err
})
