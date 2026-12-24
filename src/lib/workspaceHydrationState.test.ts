import { DEMO_USER_ID } from './demoMode'
import {
  beginWorkspaceHydration,
  completeWorkspaceHydration,
  failWorkspaceHydration,
  getWorkspaceHydrationSnapshot,
  isWorkspaceReadyForUser,
  resetWorkspaceHydration,
} from './workspaceHydrationState'
import { runWorkspaceHydrationCycle } from '../hooks/useWorkspaceSyncLifecycle'
import {
  buildAllDailyPlansSnapshot,
  getPersonalPlanStorageKey,
  savePersonalPlanIds,
} from '../utils/personalPlan'
import {
  buildAllDailyCapacitiesSnapshot,
  getDailyCapacityStorageKey,
  saveDailyCapacity,
} from '../utils/timeBudget'
import {
  cancelWorkspaceSync,
  enqueueDurableWorkspaceMutation,
  hasPendingWorkspaceSync,
  loadDurableWorkspaceOutbox,
  replayDurableWorkspaceOutbox,
  scheduleWorkspaceCategorySync,
} from './workspaceSyncScheduler'

const assert = {
  equal<T>(actual: T, expected: T, message?: string): void {
    if (actual !== expected) {
      throw new Error(message ?? `Expected ${String(expected)}, got ${String(actual)}`)
    }
  },
  deepEqual(actual: unknown, expected: unknown, message?: string): void {
    if (JSON.stringify(actual) !== JSON.stringify(expected)) {
      throw new Error(
        message ?? `Expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`
      )
    }
  },
}

function createMockStorage(): Storage {
  const store = new Map<string, string>()
  return {
    get length() {
      return store.size
    },
    clear() {
      store.clear()
    },
    getItem(key: string) {
      return store.get(key) ?? null
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null
    },
    removeItem(key: string) {
      store.delete(key)
    },
    setItem(key: string, value: string) {
      store.set(key, value)
    },
  }
}

async function runTests() {
  console.log('=== Workspace Hydration State & Integration Tests ===')

  resetWorkspaceHydration()
  assert.equal(getWorkspaceHydrationSnapshot().status, 'NOT_STARTED')
  assert.equal(isWorkspaceReadyForUser('user-a'), false)
  console.log('[PASS] 1. Initial NOT_STARTED state blocks persistence')

  const epochA = beginWorkspaceHydration('user-a')
  assert.equal(getWorkspaceHydrationSnapshot().status, 'HYDRATING')
  assert.equal(isWorkspaceReadyForUser('user-a'), false)
  console.log('[PASS] 2. HYDRATING state blocks persistence before completion')

  assert.equal(completeWorkspaceHydration('user-a', epochA), true)
  assert.equal(getWorkspaceHydrationSnapshot().status, 'READY')
  assert.equal(isWorkspaceReadyForUser('user-a'), true)
  assert.equal(isWorkspaceReadyForUser('user-b'), false)
  assert.equal(isWorkspaceReadyForUser(DEMO_USER_ID), false)
  assert.equal(isWorkspaceReadyForUser(null), false)
  console.log('[PASS] 3. READY enables persistence only for active authenticated user')

  resetWorkspaceHydration('user-a')
  assert.equal(getWorkspaceHydrationSnapshot().status, 'NOT_STARTED')
  assert.equal(isWorkspaceReadyForUser('user-a'), false)

  const epochB = beginWorkspaceHydration('user-b')
  assert.equal(completeWorkspaceHydration('user-a', epochA), false)
  assert.equal(getWorkspaceHydrationSnapshot().status, 'HYDRATING')
  assert.equal(getWorkspaceHydrationSnapshot().userId, 'user-b')
  assert.equal(isWorkspaceReadyForUser('user-b'), false)

  assert.equal(completeWorkspaceHydration('user-b', epochB), true)
  assert.equal(isWorkspaceReadyForUser('user-b'), true)
  console.log('[PASS] 4. User switch and delayed previous-user completion are isolated')

  resetWorkspaceHydration('user-b')
  const epochFail = beginWorkspaceHydration('user-c')
  assert.equal(failWorkspaceHydration('user-c', epochFail, 'network error'), true)
  assert.equal(getWorkspaceHydrationSnapshot().status, 'FAILED')
  assert.equal(isWorkspaceReadyForUser('user-c'), false)
  console.log('[PASS] 5. Failed hydration blocks persistence')

  // Integration with runWorkspaceHydrationCycle (useWorkspaceSyncLifecycle)
  resetWorkspaceHydration()
  const cycleEpoch = beginWorkspaceHydration('user-cycle')
  let replayDone = false
  await runWorkspaceHydrationCycle({
    userId: 'user-cycle',
    epoch: cycleEpoch,
    isCancelled: () => false,
    replay: async () => {
      replayDone = true
      // Replay completion alone must not mark READY
      assert.equal(isWorkspaceReadyForUser('user-cycle'), false)
    },
    hydrate: async () => {
      assert.equal(replayDone, true)
      return { status: 'hydrated' }
    },
  })
  assert.equal(isWorkspaceReadyForUser('user-cycle'), true)
  console.log('[PASS] 6. runWorkspaceHydrationCycle gates READY on hydrateUserWorkspace after replay')

  // Failed cycle -> reconnect recovery
  resetWorkspaceHydration()
  const reconnectEpoch = beginWorkspaceHydration('user-reconnect')
  await runWorkspaceHydrationCycle({
    userId: 'user-reconnect',
    epoch: reconnectEpoch,
    isCancelled: () => false,
    replay: async () => {},
    hydrate: async () => ({ status: 'error', error: 'offline' }),
  })
  assert.equal(getWorkspaceHydrationSnapshot().status, 'FAILED')
  assert.equal(isWorkspaceReadyForUser('user-reconnect'), false)

  await runWorkspaceHydrationCycle({
    userId: 'user-reconnect',
    epoch: reconnectEpoch,
    isCancelled: () => false,
    replay: async () => {},
    hydrate: async () => ({ status: 'hydrated' }),
  })
  assert.equal(getWorkspaceHydrationSnapshot().status, 'READY')
  assert.equal(isWorkspaceReadyForUser('user-reconnect'), true)
  console.log('[PASS] 7. Reconnect recovery transitions FAILED -> READY on success')

  // Historical daily_plans & daily_capacities snapshot builders used by Planner.tsx
  const storage = createMockStorage()
  savePersonalPlanIds(storage, getPersonalPlanStorageKey('user-hist', '2026-12-20'), ['t-past'])
  savePersonalPlanIds(storage, getPersonalPlanStorageKey('user-hist', '2026-12-24'), ['t-today'])
  savePersonalPlanIds(storage, getPersonalPlanStorageKey('user-hist', '2026-12-28'), ['t-future'])
  savePersonalPlanIds(storage, getPersonalPlanStorageKey('other-user', '2026-12-20'), ['t-other'])

  const plansSnapshot = buildAllDailyPlansSnapshot(storage, 'user-hist', '2026-12-24', [
    't-today-updated',
  ])
  assert.deepEqual(plansSnapshot, {
    '2026-12-24': ['t-today-updated'],
    '2026-12-20': ['t-past'],
    '2026-12-28': ['t-future'],
  })

  saveDailyCapacity(storage, getDailyCapacityStorageKey('user-hist', '2026-12-20'), 180)
  saveDailyCapacity(storage, getDailyCapacityStorageKey('user-hist', '2026-12-24'), 240)
  saveDailyCapacity(storage, getDailyCapacityStorageKey('user-hist', '2026-12-28'), 300)
  saveDailyCapacity(storage, getDailyCapacityStorageKey('other-user', '2026-12-20'), 999)

  const capacitiesSnapshot = buildAllDailyCapacitiesSnapshot(storage, 'user-hist', '2026-12-24', 210)
  assert.deepEqual(capacitiesSnapshot, {
    '2026-12-24': 210,
    '2026-12-20': 180,
    '2026-12-28': 300,
  })
  console.log('[PASS] 8. Planner snapshot builders preserve historical/future dates and isolate users')

  // 9. Production scheduling boundary: scheduleWorkspaceCategorySync + durable outbox
  const schedUser = 'user-sched-boundary'
  const schedStorage = createMockStorage()
  resetWorkspaceHydration()
  assert.equal(isWorkspaceReadyForUser(schedUser), false)
  assert.equal(hasPendingWorkspaceSync(schedUser, 'daily_plans'), false)

  // After READY, scheduling daily_plans & daily_capacities reaches scheduler + outbox
  const schedEpoch = beginWorkspaceHydration(schedUser)
  await runWorkspaceHydrationCycle({
    userId: schedUser,
    epoch: schedEpoch,
    isCancelled: () => false,
    replay: async () => {},
    hydrate: async () => ({ status: 'hydrated' }),
  })
  assert.equal(isWorkspaceReadyForUser(schedUser), true)

  savePersonalPlanIds(schedStorage, getPersonalPlanStorageKey(schedUser, '2026-12-20'), ['t-past'])
  savePersonalPlanIds(schedStorage, getPersonalPlanStorageKey(schedUser, '2026-12-24'), [])
  savePersonalPlanIds(schedStorage, getPersonalPlanStorageKey(schedUser, '2026-12-28'), ['t-future'])

  const emptyTodayPlans = buildAllDailyPlansSnapshot(schedStorage, schedUser, '2026-12-24', [])
  assert.deepEqual(emptyTodayPlans, {
    '2026-12-24': [],
    '2026-12-20': ['t-past'],
    '2026-12-28': ['t-future'],
  })
  scheduleWorkspaceCategorySync(schedUser, 'daily_plans', emptyTodayPlans)
  assert.equal(hasPendingWorkspaceSync(schedUser, 'daily_plans'), true)

  saveDailyCapacity(schedStorage, getDailyCapacityStorageKey(schedUser, '2026-12-20'), 180)
  saveDailyCapacity(schedStorage, getDailyCapacityStorageKey(schedUser, '2026-12-28'), 300)
  const clearedTodayCap = buildAllDailyCapacitiesSnapshot(schedStorage, schedUser, '2026-12-24', null)
  assert.deepEqual(clearedTodayCap, {
    '2026-12-24': null,
    '2026-12-20': 180,
    '2026-12-28': 300,
  })
  scheduleWorkspaceCategorySync(schedUser, 'daily_capacities', clearedTodayCap)
  assert.equal(hasPendingWorkspaceSync(schedUser, 'daily_capacities'), true)
  cancelWorkspaceSync(schedUser)
  console.log('[PASS] 9. Production scheduling boundary preserves historical dates even on empty/null today')

  // 10. Outbox conflict/error preservation: replayDurableWorkspaceOutbox does not acknowledge failed entries
  const outboxUser = 'user-outbox-conflict'
  const outboxStorage = createMockStorage()
  enqueueDurableWorkspaceMutation(outboxUser, 'daily_plans', outboxStorage)
  const failingClient = {
    rpc: async () => ({ data: null, error: { message: 'simulated rpc failure' } }),
  } as unknown as NonNullable<Parameters<typeof replayDurableWorkspaceOutbox>[2]>['client']
  const replayRes = await replayDurableWorkspaceOutbox(
    outboxUser,
    () => ({ '2026-12-24': ['t1'] }),
    { storage: outboxStorage, client: failingClient }
  )
  assert.equal(replayRes.failed.includes('daily_plans'), true)
  assert.equal(
    loadDurableWorkspaceOutbox(outboxUser, outboxStorage).some((e) => e.category === 'daily_plans'),
    true
  )
  console.log('[PASS] 10. Outbox replay retains failed/conflicted mutations without premature acknowledgement')

  resetWorkspaceHydration()
  console.log('\nAll 10 workspace hydration & integration tests passed!')
}

void runTests()
