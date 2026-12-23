import { hydrateUserWorkspace } from './workspaceHydration'
import { clearWorkspaceVersionCache, getWorkspaceVersionMeta, listWorkspaceState, upsertWorkspaceState } from './workspaceStateRepo'
import { DEMO_USER_ID } from './demoMode'

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(`Assertion failed: ${msg}`)
}

function createMemoryStorage(initial: Record<string, string> = {}) {
  const map = new Map<string, string>(Object.entries(initial))
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v)
    },
    removeItem: (k: string) => {
      map.delete(k)
    },
  }
}

async function runTests() {
  const uid = '11111111-1111-1111-1111-111111111111'

  // 1. Demo mode & unauthenticated skipped
  const demoRes = await hydrateUserWorkspace(DEMO_USER_ID, createMemoryStorage())
  assert(demoRes.status === 'skipped', 'Demo mode should skip hydration')

  // 2. Network failure preserves local data and does not seed
  const netStorage = createMemoryStorage({ [`wkly_work_prefs_${uid}`]: '{"defaultDurationMinutes":45}' })
  let upsertCalled = false
  const netRes = await hydrateUserWorkspace(uid, netStorage, {
    client: {
      rpc: async (fn) => {
        if (fn === 'upsert_workspace_state') upsertCalled = true
        return { data: null, error: { message: 'Failed to fetch' } }
      },
    },
  })
  assert(netRes.status === 'error', 'Network failure should return error')
  assert(!upsertCalled, 'Network failure must not attempt seeding')
  assert(netStorage.getItem(`wkly_work_prefs_${uid}`) === '{"defaultDurationMinutes":45}', 'Local data preserved')
  console.log('[PASS] 1-2. Demo mode skipped & network failure preserves local state')

  // 3. Case A & B: Server row hydrates local, missing server row seeds meaningful local, empty local skipped
  clearWorkspaceVersionCache()
  const seedStorage = createMemoryStorage({
    [`wkly_work_prefs_${uid}`]: '{"defaultDurationMinutes":99}',
    [`wkly_home_sections_v1_${uid}`]: '{"recovery":false,"unscheduled":true,"habits":true,"capacity":true}',
    [`wkly_task_estimates_${uid}`]: '{}',
  })
  const seededCats: string[] = []
  const resAB = await hydrateUserWorkspace(uid, seedStorage, {
    client: {
      rpc: async (fn, params) => {
        if (fn === 'list_workspace_state') {
          return {
            data: [
              {
                category: 'work_preferences',
                data: { defaultDurationMinutes: 25 },
                schema_version: 1,
                version: 3,
                updated_at: '2026-12-23T00:00:00Z',
                deleted_at: null,
              },
              {
                category: 'saved_views',
                data: [],
                schema_version: 1,
                version: 2,
                updated_at: '2026-12-23T00:00:00Z',
                deleted_at: '2026-12-23T00:00:00Z',
              },
            ],
            error: null,
          }
        }
        if (fn === 'upsert_workspace_state') {
          const cat = String(params?.p_category)
          seededCats.push(cat)
          return {
            data: {
              category: cat,
              data: params?.p_data,
              schema_version: 1,
              version: 1,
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
  assert(resAB.status === 'hydrated', 'Expected hydrated')
  assert(seedStorage.getItem(`wkly_work_prefs_${uid}`) === '{"defaultDurationMinutes":25}', 'Server wins over local')
  assert(getWorkspaceVersionMeta(uid, 'work_preferences')?.version === 3, 'Version metadata retained')
  assert(seededCats.length === 1 && seededCats[0] === 'home_sections', 'Only meaningful local category seeded')
  assert(resAB.tombstonedCategories.includes('saved_views'), 'Tombstoned category tracked')
  console.log('[PASS] 3. Server hydrates local, meaningful local seeds, empty local skipped, tombstones respected')

  // 4. Case C: Simultaneous first-device seeding PT409 converges on server state
  clearWorkspaceVersionCache()
  const raceStorage = createMemoryStorage({
    [`wkly_home_sections_v1_${uid}`]: '{"recovery":false,"unscheduled":true,"habits":true,"capacity":true}',
  })
  let listCalls = 0
  const raceRes = await hydrateUserWorkspace(uid, raceStorage, {
    client: {
      rpc: async (fn) => {
        if (fn === 'list_workspace_state') {
          listCalls += 1
          if (listCalls === 1) return { data: [], error: null }
          return {
            data: [
              {
                category: 'home_sections',
                data: { recovery: true, unscheduled: false, habits: true, capacity: true },
                schema_version: 1,
                version: 1,
                updated_at: '2026-12-23T00:00:00Z',
                deleted_at: null,
              },
            ],
            error: null,
          }
        }
        if (fn === 'upsert_workspace_state') {
          return { data: null, error: { code: 'PT409', message: 'Conflict' } }
        }
        return { data: null, error: null }
      },
    },
  })
  assert(raceRes.hydratedCategories.includes('home_sections'), 'PT409 loser should hydrate from server winner')
  assert(
    raceStorage.getItem(`wkly_home_sections_v1_${uid}`) === '{"recovery":true,"unscheduled":false,"habits":true,"capacity":true}',
    'Server winner written to localStorage'
  )
  console.log('[PASS] 4. Simultaneous seeding PT409 converges on server state')

  // 5. Case E: Account switch cancellation prevents stale writes
  clearWorkspaceVersionCache()
  const cancelStorage = createMemoryStorage()
  const cancelRes = await hydrateUserWorkspace(uid, cancelStorage, {
    isCancelled: () => true,
    client: {
      rpc: async () => ({
        data: [
          {
            category: 'work_preferences',
            data: { defaultDurationMinutes: 15 },
            schema_version: 1,
            version: 1,
            updated_at: '2026-12-23T00:00:00Z',
            deleted_at: null,
          },
        ],
        error: null,
      }),
    },
  })
  assert(cancelRes.status === 'skipped', 'Cancelled hydration should skip')
  assert(cancelStorage.getItem(`wkly_work_prefs_${uid}`) === null, 'Cancelled hydration must not write localStorage')
  console.log('[PASS] 5. Account switch cancellation prevents stale writes')

  // 6. Repo error normalization
  const errList = await listWorkspaceState(uid, undefined, {
    rpc: async () => ({ data: null, error: { code: '28000', message: 'Auth required' } }),
  })
  assert(errList.error?.kind === 'auth', 'Expected auth error normalized')
  const errUpsert = await upsertWorkspaceState(uid, 'work_preferences', {}, {}, {
    rpc: async () => ({ data: null, error: { code: 'PT409', message: 'Conflict' } }),
  })
  assert(errUpsert.error?.kind === 'conflict', 'Expected PT409 normalized')
  console.log('[PASS] 6. Repository error normalization verified')
  console.log('All 6 workspaceHydration unit tests passed!')
}

runTests().catch((err) => {
  console.error(err)
  throw err
})
