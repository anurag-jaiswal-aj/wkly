import {
  cancelWorkspaceSync,
  enqueueDurableWorkspaceMutation,
  flushWorkspaceCategorySync,
  getWorkspaceConflicts,
  loadDurableWorkspaceOutbox,
  replayDurableWorkspaceOutbox,
  scheduleWorkspaceCategorySync,
} from './workspaceSyncScheduler'
import { DEMO_USER_ID } from './demoMode'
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
  const uid = 'u-sched-1'

  // 1. Flush uploads local changes, handles PT409 merge, and updates baseSnapshot
  clearWorkspaceVersionCache()
  setWorkspaceVersionMeta(uid, 'work_preferences', { version: 1, schemaVersion: 1, deletedAt: null })
  setWorkspaceBaseSnapshot(uid, 'work_preferences', { defaultDurationMinutes: 30, bufferMinutes: 5 })

  let calls = 0
  const res1 = await flushWorkspaceCategorySync(
    uid,
    'work_preferences',
    { defaultDurationMinutes: 45, bufferMinutes: 5 },
    {
      client: {
        rpc: async (fn, params) => {
          if (fn === 'upsert_workspace_state') {
            calls += 1
            if (calls === 1) return { data: null, error: { code: 'PT409', message: 'Conflict' } }
            return {
              data: {
                category: 'work_preferences',
                data: params?.p_data,
                schema_version: 1,
                version: 3,
                updated_at: '2026-12-23T00:00:00Z',
                deleted_at: null,
              },
              error: null,
            }
          }
          return {
            data: [
              {
                category: 'work_preferences',
                data: { defaultDurationMinutes: 30, bufferMinutes: 15 },
                schema_version: 1,
                version: 2,
                updated_at: '2026-12-23T00:00:00Z',
                deleted_at: null,
              },
            ],
            error: null,
          }
        },
      },
    }
  )
  assert(res1.conflicts.length === 0 && res1.error === null, 'Expected clean merge')
  const snap = getWorkspaceBaseSnapshot(uid, 'work_preferences') as { bufferMinutes: number; defaultDurationMinutes: number }
  assert(snap.bufferMinutes === 15 && snap.defaultDurationMinutes === 45, 'Base snapshot updated after merge')
  console.log('[PASS] 1. Flush merges PT409 and updates baseSnapshot')

  // 2. Conflicts are retained and baseSnapshot is NOT updated
  const res2 = await flushWorkspaceCategorySync(
    uid,
    'work_preferences',
    { defaultDurationMinutes: 90, bufferMinutes: 15 },
    {
      client: {
        rpc: async (fn) => {
          if (fn === 'upsert_workspace_state') return { data: null, error: { code: 'PT409', message: 'Conflict' } }
          return {
            data: [
              {
                category: 'work_preferences',
                data: { defaultDurationMinutes: 120, bufferMinutes: 15 },
                schema_version: 1,
                version: 4,
                updated_at: '2026-12-23T00:00:00Z',
                deleted_at: null,
              },
            ],
            error: null,
          }
        },
      },
    }
  )
  assert(res2.conflicts.length === 1, 'Expected conflict retained')
  assert(getWorkspaceConflicts(uid).get('work_preferences')?.length === 1, 'Conflict stored in map')
  console.log('[PASS] 2. Same-field conflicts retained without overwriting')

  // 3. Account switch cancels pending debounced writes
  let cancelledWriteFired = false
  scheduleWorkspaceCategorySync(uid, 'home_sections', { recovery: false }, {
    debounceMs: 20,
    client: {
      rpc: async () => {
        cancelledWriteFired = true
        return { data: null, error: null }
      },
    },
  })
  cancelWorkspaceSync(uid)
  await new Promise((r) => setTimeout(r, 40))
  assert(!cancelledWriteFired, 'Cancelled sync must not fire after account switch')
  assert(getWorkspaceConflicts(uid).size === 0, 'Conflicts cleared on account switch')
  console.log('[PASS] 3. Account switch cancels pending writes and clears conflicts')

  // 4. Durable outbox lifecycle: deduplication, corrupt JSON fallback, single failure increment, null auto-ack
  const store = new Map<string, string>()
  const mockStorage: Storage = {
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

  assert(
    enqueueDurableWorkspaceMutation(DEMO_USER_ID, 'daily_plans', mockStorage) === null,
    'DEMO_USER_ID must not enqueue durable mutations'
  )
  const e1 = enqueueDurableWorkspaceMutation('user-outbox-1', 'daily_plans', mockStorage)
  const e2 = enqueueDurableWorkspaceMutation('user-outbox-1', 'daily_plans', mockStorage)
  assert(e1 !== null && e2 !== null && e1.mutationId === e2.mutationId, 'Outbox deduplicates by category')

  mockStorage.setItem('wkly_workspace_outbox_v1_user-corrupt', '{not-json')
  assert(loadDurableWorkspaceOutbox('user-corrupt', mockStorage).length === 0, 'Corrupt JSON falls back to []')

  const replayFail = await replayDurableWorkspaceOutbox(
    'user-outbox-1',
    () => ({ '2026-12-24': ['t1'] }),
    {
      storage: mockStorage,
      client: {
        rpc: async () => ({ data: null, error: { message: 'offline' } }),
      } as unknown as NonNullable<Parameters<typeof replayDurableWorkspaceOutbox>[2]>['client'],
    }
  )
  assert(replayFail.failed.includes('daily_plans'), 'Failed replay reports failed category')
  const afterFail = loadDurableWorkspaceOutbox('user-outbox-1', mockStorage)
  assert(afterFail.length === 1 && afterFail[0].attempts === 1, 'Failed replay increments attempts exactly once')

  const replayNull = await replayDurableWorkspaceOutbox('user-outbox-1', () => null, {
    storage: mockStorage,
  })
  assert(replayNull.replayed.length === 0 && loadDurableWorkspaceOutbox('user-outbox-1', mockStorage).length === 0, 'Null local data auto-acknowledges entry')
  console.log('[PASS] 4. Durable outbox deduplication, corrupt fallback, single-attempt failure, and null auto-ack verified')

  console.log('All 4 workspaceSyncScheduler unit tests passed!')
}

runTests().catch((err) => {
  console.error(err)
  throw err
})
