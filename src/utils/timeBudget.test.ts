import { Task } from '@/types'
import {
  getPersonalPlanStorageKey,
  loadPersonalPlanIds,
  savePersonalPlanIds,
} from './personalPlan'
import {
  computeTimeBudget,
  formatMinutes,
  getDailyCapacityStorageKey,
  getTaskEstimatesStorageKey,
  loadDailyCapacity,
  loadTaskEstimates,
  saveDailyCapacity,
  saveTaskEstimates,
  setTaskEstimate,
} from './timeBudget'

function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) {
    throw new Error(`${message}: expected ${String(expected)}, got ${String(actual)}`)
  }
}

function makeMemoryStorage(): Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> {
  const map = new Map<string, string>()
  return {
    getItem: (k) => (map.has(k) ? map.get(k)! : null),
    setItem: (k, v) => {
      map.set(k, v)
    },
    removeItem: (k) => {
      map.delete(k)
    },
  }
}

function makeTask(id: string, completed = false): Task {
  return {
    id,
    user_id: 'user-1',
    title: `Task ${id}`,
    description: null,
    date: '2026-12-16',
    completed,
    order_index: 0,
    reminder_time: null,
    recurrence: 'none',
    created_at: '2026-12-16T08:00:00Z',
  }
}

console.log('=== Time-Aware Planning & Capacity Unit Tests ===')

// 1. Task duration estimates: save, load, update, clear, user isolation, malformed recovery
{
  const storage = makeMemoryStorage()
  const keyA = getTaskEstimatesStorageKey('user-a')
  const keyB = getTaskEstimatesStorageKey('user-b')

  let est = setTaskEstimate({}, 't1', 45)
  est = setTaskEstimate(est, 't2', 90)
  est = setTaskEstimate(est, 't1', 60) // update
  est = setTaskEstimate(est, 't2', null) // clear
  saveTaskEstimates(storage, keyA, est)

  const loadedA = loadTaskEstimates(storage, keyA)
  assertEqual(loadedA['t1'], 60, 'Updated estimate persisted')
  assertEqual(loadedA['t2'], undefined, 'Cleared estimate removed')
  assertEqual(Object.keys(loadTaskEstimates(storage, keyB)).length, 0, 'User B estimates isolated')

  storage.setItem(keyB, '{corrupt')
  assertEqual(Object.keys(loadTaskEstimates(storage, keyB)).length, 0, 'Malformed estimates degrade to {}')
  console.log('[PASS] 1. Task estimates persistence, update, clear, and user isolation')
}

// 2. Daily capacity: save, load, clear, user & date isolation, malformed recovery
{
  const storage = makeMemoryStorage()
  const keyA1 = getDailyCapacityStorageKey('user-a', '2026-12-16')
  const keyA2 = getDailyCapacityStorageKey('user-a', '2026-12-17')
  const keyB1 = getDailyCapacityStorageKey('user-b', '2026-12-16')

  saveDailyCapacity(storage, keyA1, 240)
  assertEqual(loadDailyCapacity(storage, keyA1), 240, 'Capacity persisted')
  assertEqual(loadDailyCapacity(storage, keyA2), null, 'Different date isolated')
  assertEqual(loadDailyCapacity(storage, keyB1), null, 'Different user isolated')

  saveDailyCapacity(storage, keyA1, null)
  assertEqual(loadDailyCapacity(storage, keyA1), null, 'Clearing capacity removes it')

  storage.setItem(keyB1, '-50')
  assertEqual(loadDailyCapacity(storage, keyB1), null, 'Negative capacity rejected')
  console.log('[PASS] 2. Daily capacity persistence, user/date isolation, and validation')
}

// 3. Workload calculations: completed excluded, unestimated disclosed, within vs over capacity
{
  const t1 = makeTask('t1', false)
  const t2 = makeTask('t2', false)
  const t3Done = makeTask('t3', true)
  const estimates = { t1: 120, t2: 75, t3: 60 }

  // Capacity not set
  const noCap = computeTimeBudget([t1, t2, t3Done], estimates, null)
  assertEqual(noCap.plannedTaskCount, 2, 'Completed task excluded')
  assertEqual(noCap.estimatedMinutes, 195, 'Sum of incomplete My Plan tasks')
  assertEqual(noCap.status, 'capacity_not_set', 'Status when capacity is null')

  // Within capacity (4h = 240m)
  const within = computeTimeBudget([t1, t2, t3Done], estimates, 240)
  assertEqual(within.remainingMinutes, 45, 'Remaining 45m')
  assertEqual(within.status, 'within_capacity', 'Within capacity')
  assertEqual(formatMinutes(within.estimatedMinutes), '3h 15m', 'Formatted duration')

  // Over capacity (3h = 180m)
  const over = computeTimeBudget([t1, t2], estimates, 180)
  assertEqual(over.remainingMinutes, -15, 'Over by 15m')
  assertEqual(over.status, 'over_capacity', 'Over capacity')

  // Estimates incomplete
  const incomplete = computeTimeBudget([t1, makeTask('t-unest')], { t1: 60 }, 240)
  assertEqual(incomplete.unestimatedCount, 1, '1 unestimated task disclosed')
  assertEqual(incomplete.status, 'estimates_incomplete', 'Estimates incomplete status')
  console.log('[PASS] 3. Planned workload calculations and status transitions')
}

// 4. M253.4: Multi-day daily_plans & daily_capacities date-keyed preservation
{
  const map = new Map<string, string>()
  const storage = {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => { map.set(k, v) },
    removeItem: (k: string) => { map.delete(k) },
  }
  const uid = 'user-m253-4'
  const dates = ['2026-12-20', '2026-12-24', '2026-12-28']
  savePersonalPlanIds(storage, getPersonalPlanStorageKey(uid, dates[0]), ['task-hist'])
  savePersonalPlanIds(storage, getPersonalPlanStorageKey(uid, dates[1]), ['task-today'])
  savePersonalPlanIds(storage, getPersonalPlanStorageKey(uid, dates[2]), ['task-future'])

  saveDailyCapacity(storage, getDailyCapacityStorageKey(uid, dates[0]), 240)
  saveDailyCapacity(storage, getDailyCapacityStorageKey(uid, dates[1]), 360)
  saveDailyCapacity(storage, getDailyCapacityStorageKey(uid, dates[2]), 300)

  // Updating today's plan & capacity preserves historical and future dates
  savePersonalPlanIds(storage, getPersonalPlanStorageKey(uid, dates[1]), ['task-today-updated'])
  saveDailyCapacity(storage, getDailyCapacityStorageKey(uid, dates[1]), 420)

  assertEqual(loadPersonalPlanIds(storage, getPersonalPlanStorageKey(uid, dates[0]))[0], 'task-hist', 'Historical plan preserved')
  assertEqual(loadPersonalPlanIds(storage, getPersonalPlanStorageKey(uid, dates[1]))[0], 'task-today-updated', 'Current plan updated')
  assertEqual(loadPersonalPlanIds(storage, getPersonalPlanStorageKey(uid, dates[2]))[0], 'task-future', 'Future plan preserved')

  assertEqual(loadDailyCapacity(storage, getDailyCapacityStorageKey(uid, dates[0])), 240, 'Historical capacity preserved')
  assertEqual(loadDailyCapacity(storage, getDailyCapacityStorageKey(uid, dates[1])), 420, 'Current capacity updated')
  assertEqual(loadDailyCapacity(storage, getDailyCapacityStorageKey(uid, dates[2])), 300, 'Future capacity preserved')
  console.log('[PASS] 4. M253.4: Multi-day daily_plans & daily_capacities date-keyed preservation')
}

console.log('\nAll 4 time-aware planning unit tests passed!')
