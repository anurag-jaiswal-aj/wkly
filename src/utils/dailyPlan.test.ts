import { Task } from '@/types'
import { buildDailyPlan } from './dailyPlan'

function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) {
    throw new Error(`${message}: expected ${String(expected)}, got ${String(actual)}`)
  }
}

function assertTrue(condition: boolean, message: string): void {
  if (!condition) {
    throw new Error(message)
  }
}

function makeTask(overrides: Partial<Task> & { id: string; date: string }): Task {
  return {
    user_id: 'user-1',
    title: `Task ${overrides.id}`,
    description: null,
    completed: false,
    order_index: 0,
    reminder_time: null,
    recurrence: 'none',
    created_at: '2026-12-16T08:00:00Z',
    ...overrides,
  }
}

console.log('=== Daily Plan Engine Unit Tests ===')

const todayStr = '2026-12-16'

// 1. Overdue > Due Today, High Priority > Low Priority, Completed excluded
{
  const todayTasks = [
    makeTask({ id: 't-done', date: todayStr, completed: true, priority: 'high' }),
    makeTask({ id: 't-low', date: todayStr, priority: 'low', order_index: 0 }),
    makeTask({ id: 't-high', date: todayStr, priority: 'high', order_index: 1 }),
  ]
  const overdueTasks = [
    makeTask({ id: 'o-med', date: '2026-12-14', priority: 'medium' }),
    makeTask({ id: 'o-high', date: '2026-12-15', priority: 'high' }),
  ]
  const plan = buildDailyPlan(todayTasks, overdueTasks, todayStr)
  assertEqual(plan.totalPendingCount, 4, 'Completed task must be excluded')
  assertEqual(plan.overdueCount, 2, 'Overdue count')
  assertEqual(plan.dueTodayPendingCount, 2, 'Due today pending count')
  assertEqual(plan.highPriorityPendingCount, 2, 'High priority pending count')
  assertEqual(plan.recommendations.map(r => r.task.id).join(','), 'o-high,o-med,t-high,t-low', 'Deterministic ordering')
  assertEqual(plan.topRecommendation?.task.id, 'o-high', 'Top recommendation')
  assertTrue(plan.topRecommendation?.reason.includes('Overdue (due 2026-12-15)') ?? false, 'Overdue reason')
  assertTrue(plan.topRecommendation?.reason.includes('High priority') ?? false, 'High priority reason')
  console.log('[PASS] 1. Overdue/today ordering, completed exclusion, and explainable reasons')
}

// 2. Deduplication across todayTasks and overdueTasks + stable tie-breaking
{
  const shared = makeTask({ id: 'shared-1', date: '2026-12-15', priority: 'high', order_index: 2 })
  const tieA = makeTask({ id: 'a-task', date: todayStr, priority: 'medium', order_index: 1 })
  const tieB = makeTask({ id: 'b-task', date: todayStr, priority: 'medium', order_index: 1 })
  const plan = buildDailyPlan([shared, tieB, tieA], [shared], todayStr)
  assertEqual(plan.totalPendingCount, 3, 'Shared task should be deduplicated')
  assertEqual(plan.recommendations.map(r => r.task.id).join(','), 'shared-1,a-task,b-task', 'Stable tie-breaking by id')
  console.log('[PASS] 2. Deduplication and stable tie-breaking')
}

// 3. Empty and overloaded thresholds
{
  const emptyPlan = buildDailyPlan([], [], todayStr)
  assertEqual(emptyPlan.totalPendingCount, 0, 'Empty plan count')
  assertEqual(emptyPlan.topRecommendation, null, 'No top recommendation when empty')
  assertEqual(emptyPlan.isOverloaded, false, 'Empty plan is not overloaded')

  const manyToday = Array.from({ length: 8 }, (_, i) => makeTask({ id: `m-${i}`, date: todayStr }))
  const heavyPlan = buildDailyPlan(manyToday, [], todayStr)
  assertEqual(heavyPlan.isOverloaded, true, '8+ pending tasks marks day as overloaded')
  console.log('[PASS] 3. Empty and overloaded daily plan thresholds')
}

console.log('\nAll 3 daily plan unit tests passed!')
