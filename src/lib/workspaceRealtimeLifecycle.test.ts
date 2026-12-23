import {
  cancelWorkspaceSync,
  hasPendingWorkspaceSync,
  reconcileRemoteWorkspaceCategory,
  scheduleWorkspaceCategorySync,
} from './workspaceSyncScheduler'
import {
  clearWorkspaceVersionCache,
  getWorkspaceBaseSnapshot,
  setWorkspaceBaseSnapshot,
  setWorkspaceVersionMeta,
} from './workspaceStateRepo'

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(`Assertion failed: ${msg}`)
}

async function runTests() {
  const uid = 'u-rt-1'

  // 1. Stale Realtime version is skipped without RPC refetch
  clearWorkspaceVersionCache()
  setWorkspaceVersionMeta(uid, 'work_preferences', { version: 3, schemaVersion: 1, deletedAt: null })
  let listCalled = false
  const staleRes = await reconcileRemoteWorkspaceCategory(uid, 'work_preferences', 2, {
    client: {
      rpc: async () => {
        listCalled = true
        return { data: [], error: null }
      },
    },
  })
  assert(staleRes.status === 'skipped' && !listCalled, 'Stale version must be skipped')
  console.log('[PASS] 1. Stale Realtime version skipped without refetch')

  // 2. Newer Realtime event reconciles clean remote update
  const cleanRes = await reconcileRemoteWorkspaceCategory(uid, 'work_preferences', 4, {
    client: {
      rpc: async () => ({
        data: [
          {
            category: 'work_preferences',
            data: { defaultDurationMinutes: 45 },
            schema_version: 1,
            version: 4,
            updated_at: '2026-12-23T00:00:00Z',
            deleted_at: null,
          },
        ],
        error: null,
      }),
    },
  })
  assert(cleanRes.status === 'reconciled', 'Clean remote update reconciled')
  assert((getWorkspaceBaseSnapshot(uid, 'work_preferences') as { defaultDurationMinutes: number }).defaultDurationMinutes === 45, 'Base snapshot updated')
  console.log('[PASS] 2. Newer Realtime event reconciles clean remote update')

  // 3. Pending local edit + remote event merges cleanly without erasing local edit
  setWorkspaceVersionMeta(uid, 'home_sections', { version: 1, schemaVersion: 1, deletedAt: null })
  setWorkspaceBaseSnapshot(uid, 'home_sections', { recovery: true, habits: true })
  scheduleWorkspaceCategorySync(uid, 'home_sections', { recovery: false, habits: true }, { debounceMs: 5000 })
  assert(hasPendingWorkspaceSync(uid, 'home_sections'), 'Expected pending sync tracked')

  let mergedWritten: unknown = null
  const mergeRes = await reconcileRemoteWorkspaceCategory(uid, 'home_sections', 2, {
    client: {
      rpc: async (fn, params) => {
        if (fn === 'list_workspace_state') {
          return {
            data: [
              {
                category: 'home_sections',
                data: { recovery: true, habits: false },
                schema_version: 1,
                version: 2,
                updated_at: '2026-12-23T00:00:00Z',
                deleted_at: null,
              },
            ],
            error: null,
          }
        }
        if (fn === 'upsert_workspace_state') {
          mergedWritten = params?.p_data
          return {
            data: {
              category: 'home_sections',
              data: params?.p_data,
              schema_version: 1,
              version: 3,
              updated_at: '2026-12-23T00:00:00Z',
              deleted_at: null,
            },
            error: null,
          }
        }
        return { data: null, error: null }
      },
    },
  })
  assert(mergeRes.status === 'reconciled', 'Disjoint pending local + remote should merge')
  assert(
    (mergedWritten as { recovery: boolean; habits: boolean }).recovery === false &&
      (mergedWritten as { recovery: boolean; habits: boolean }).habits === false,
    'Merged result must preserve both local and remote edits'
  )
  cancelWorkspaceSync(uid)
  assert(!hasPendingWorkspaceSync(uid, 'home_sections'), 'Cancel clears pending sync')
  console.log('[PASS] 3. Pending local edit + remote event merges cleanly & cancel cleans up')

  console.log('All 3 workspaceRealtimeLifecycle unit tests passed!')
}

runTests().catch((err) => {
  console.error(err)
  throw err
})
