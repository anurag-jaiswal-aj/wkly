import { Task } from '@/types'
import { buildDailyPlan } from './dailyPlan'
import {
  addToPersonalPlan,
  getPersonalPlanStorageKey,
  loadPersonalPlanIds,
  movePersonalPlanItem,
  reconcilePersonalPlan,
  removeFromPersonalPlan,
  savePersonalPlanIds,
} from './personalPlan'

function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) {
    throw new Error(`${message}: expected ${String(expected)}, got ${String(actual)}`)
  }
}

function makeMemoryStorage(): Pick<Storage, 'getItem' | 'setItem'> {
  const map = new Map<string, string>()
  return {
    getItem: (k) => (map.has(k) ? map.get(k)! : null),
    setItem: (k, v) => {
      map.set(k, v)
    },
  }
}

function makeTask(id: string, date: string, priority: Task['priority'] = null, completed = false): Task {
  return {
    id,
    user_id: 'user-1',
    title: `Task ${id}`,
    description: null,
    date,
    completed,
    order_index: 0,
    reminder_time: null,
    recurrence: 'none',
    priority,
    created_at: '2026-12-16T08:00:00Z',
  }
}

console.log('=== Personal Daily Plan Unit Tests ===')

// 1. Add, remove, duplicate prevention, and custom ordering
{
  let ids: string[] = []
  ids = addToPersonalPlan(ids, 't1')
  ids = addToPersonalPlan(ids, 't2')
  ids = addToPersonalPlan(ids, 't1') // duplicate
  assertEqual(ids.join(','), 't1,t2', 'Duplicate task IDs prevented')

  ids = movePersonalPlanItem(ids, 1, 'up')
  assertEqual(ids.join(','), 't2,t1', 'Move up reorders')
  ids = movePersonalPlanItem(ids, 0, 'up') // out of bounds no-op
  assertEqual(ids.join(','), 't2,t1', 'Out of bounds move is no-op')

  ids = removeFromPersonalPlan(ids, 't2')
  assertEqual(ids.join(','), 't1', 'Remove from plan without deleting task')
  console.log('[PASS] 1. Add, remove, duplicate prevention, and custom ordering')
}

// 2. Persistence, account-switch isolation, and malformed data
{
  const storage = makeMemoryStorage()
  const keyA = getPersonalPlanStorageKey('user-a', '2026-12-16')
  const keyB = getPersonalPlanStorageKey('user-b', '2026-12-16')

  savePersonalPlanIds(storage, keyA, ['t1', 't2', 't1'])
  assertEqual(loadPersonalPlanIds(storage, keyA).join(','), 't1,t2', 'User A plan persisted & deduplicated')
  assertEqual(loadPersonalPlanIds(storage, keyB).length, 0, 'User B plan isolated from User A')

  storage.setItem(keyB, '{bad json')
  assertEqual(loadPersonalPlanIds(storage, keyB).length, 0, 'Malformed JSON degrades safely to []')
  console.log('[PASS] 2. Persistence, account-switch isolation, and malformed data')
}

// 3. Coexistence with M118 recommendations & completed/deleted task pruning
{
  const todayStr = '2026-12-16'
  const t1 = makeTask('t1', todayStr, 'low')
  const t2 = makeTask('t2', todayStr, 'high')
  const t3Done = makeTask('t3', todayStr, 'high', true)
  const plan = buildDailyPlan([t1, t2, t3Done], [], todayStr)

  const reconciled = reconcilePersonalPlan(['t1', 't3', 'deleted-id'], plan.recommendations)
  assertEqual(reconciled.myPlan.map(r => r.task.id).join(','), 't1', 'Completed and deleted tasks pruned from My Plan')
  assertEqual(reconciled.suggested.map(r => r.task.id).join(','), 't2', 'Remaining recommendations stay in Suggested')
  assertEqual(reconciled.nextRecommended?.task.id, 't1', 'Next recommended prioritizes My Plan first')
  console.log('[PASS] 3. Coexistence with M118 recommendations & completed/deleted pruning')
}

console.log('\nAll 3 personal daily plan unit tests passed!')
