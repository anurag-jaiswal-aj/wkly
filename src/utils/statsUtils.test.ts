import { Task } from '@/types'
import {
  getFocusHistoryStorageKey,
  loadFocusHistory,
  recordCompletedFocusSession,
  FocusSessionRecord,
} from './focusTimer'
import {
  computeWeeklyTaskStats,
  computeWeeklyFocusStats,
  getDailyBarHeights,
  formatFocusedDuration,
} from './statsUtils'

function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) {
    throw new Error(`Assertion failed: ${message} (expected ${String(expected)}, got ${String(actual)})`)
  }
}

function makeTask(
  id: string,
  date: string,
  completed: boolean,
  recurrence: Task['recurrence'] = null
): Task {
  return {
    id,
    user_id: 'u1',
    title: `Task ${id}`,
    description: null,
    date,
    completed,
    order_index: 0,
    reminder_time: null,
    recurrence,
    created_at: `${date}T09:00:00Z`,
  }
}

console.log('=== Statistics & Focus Aggregation Unit Tests ===')

// 1. Weekly task stats: completed vs incomplete, rate, avg, recurring
const weekStart = new Date(2026, 11, 2) // Wed Dec 2, 2026 -> week Mon Nov 30 .. Sun Dec 6
const tasks: Task[] = [
  { ...makeTask('1', '2026-11-30', true, 'weekly'), priority: 'high' },
  { ...makeTask('2', '2026-12-01', true), priority: 'low' },
  { ...makeTask('3', '2026-12-02', false, 'daily'), priority: 'high' },
  makeTask('4', '2026-12-05', true),
  makeTask('5', '2026-12-07', true), // Next week, excluded
]
const nowDec2 = new Date(2026, 11, 2, 12, 0, 0)
const stats = computeWeeklyTaskStats(tasks, weekStart, nowDec2)
assertEqual(stats.totalWeekTasks, 4, 'Total week tasks')
assertEqual(stats.completedWeekTasks, 3, 'Completed week tasks')
assertEqual(stats.completionRate, 75, 'Completion rate 75%')
assertEqual(stats.avgTasksPerDay, '0.6', 'Avg tasks per day')
assertEqual(stats.recurringCompletedCount, 1, '1 recurring completed')
assertEqual(stats.recurringTotalCount, 2, '2 recurring total')
assertEqual(stats.highPriorityTotal, 2, '2 high priority total')
assertEqual(stats.highPriorityCompleted, 1, '1 high priority completed')
console.log('[PASS] 1. Weekly task aggregation & recurring completion count')

// 2. Daily bar heights avoid double-scaling bug
const bars = getDailyBarHeights(2, 2, 4)
assertEqual(bars.outerHeightPercent, 50, 'Outer bar height 50% of maxTasks')
assertEqual(bars.completedInnerPercent, 100, 'Inner completed bar 100% of outer bar')
const zeroBars = getDailyBarHeights(0, 0, 0)
assertEqual(zeroBars.outerHeightPercent, 0, 'Zero tasks -> 0% outer')
assertEqual(zeroBars.completedInnerPercent, 0, 'Zero tasks -> 0% inner')
console.log('[PASS] 2. Daily bar heights scale accurately without double-scaling')

// 3. Streak across Dec -> Jan transition & leap-year Feb 29
const decJanTasks = [
  makeTask('d1', '2025-12-30', true),
  makeTask('d2', '2025-12-31', true),
  makeTask('d3', '2026-01-01', true),
  makeTask('d4', '2026-01-02', true),
]
const jan2Stats = computeWeeklyTaskStats(decJanTasks, new Date(2026, 0, 2), new Date(2026, 0, 2, 23, 59))
assertEqual(jan2Stats.streak, 4, 'Streak crosses Dec 31 -> Jan 1 boundary')

const leapTasks = [
  makeTask('l1', '2024-02-28', true),
  makeTask('l2', '2024-02-29', true),
  makeTask('l3', '2024-03-01', true),
]
const mar1Stats = computeWeeklyTaskStats(leapTasks, new Date(2024, 2, 1), new Date(2024, 2, 1, 10, 0))
assertEqual(mar1Stats.streak, 3, 'Streak crosses leap-year Feb 29')
console.log('[PASS] 3. Streak handles Dec->Jan and leap-year Feb 29 boundaries')

// 4. Focus session history deduplication & weekly aggregation
const mem = new Map<string, string>()
const storage = {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => {
    mem.set(k, v)
  },
}
const rec1: FocusSessionRecord = {
  id: 'focus-1000',
  date: '2026-12-05',
  durationSeconds: 1500,
  taskId: 'task-a',
  completedAtMs: 1000,
}
const rec2: FocusSessionRecord = {
  id: 'focus-2000',
  date: '2026-12-05',
  durationSeconds: 1500,
  taskId: 'task-a',
  completedAtMs: 2000,
}
const recNextWeek: FocusSessionRecord = {
  id: 'focus-3000',
  date: '2026-12-08',
  durationSeconds: 1500,
  taskId: 'task-b',
  completedAtMs: 3000,
}
recordCompletedFocusSession(storage, 'h1', rec1)
recordCompletedFocusSession(storage, 'h1', rec1) // duplicate ignored
recordCompletedFocusSession(storage, 'h1', rec2)
recordCompletedFocusSession(storage, 'h1', recNextWeek)

const loaded = loadFocusHistory(storage, 'h1')
assertEqual(loaded.length, 3, 'Duplicate session prevented')

const focusStats = computeWeeklyFocusStats(loaded, weekStart)
assertEqual(focusStats.sessionsCompleted, 2, '2 sessions in current week')
assertEqual(focusStats.totalDurationSeconds, 3000, '3000s total focused')
assertEqual(focusStats.formattedDuration, '50m', 'Formatted duration 50m')
assertEqual(focusStats.taskDurationSeconds['task-a'], 3000, 'Task-associated duration tracked')
assertEqual(formatFocusedDuration(4500), '1h 15m', 'Hour+minute formatting')
console.log('[PASS] 4. Focus history deduplication, weekly aggregation & task attribution')

// 5. Malformed & failing storage handled safely
const badStorage = {
  getItem: () => '{"not":"an-array"}',
  setItem: () => {
    throw new Error('QuotaExceeded')
  },
}
assertEqual(loadFocusHistory(badStorage, 'h1').length, 0, 'Malformed non-array returns []')
const brokenJsonStorage = { getItem: () => '{bad json' }
assertEqual(loadFocusHistory(brokenJsonStorage, 'h1').length, 0, 'Invalid JSON returns []')
console.log('[PASS] 5. Malformed or failing storage degrades safely')

// 6. User isolation & account switching preserves each user's history
const keyA = getFocusHistoryStorageKey('user-a')
const keyB = getFocusHistoryStorageKey('user-b')
assertEqual(keyA !== keyB, true, 'Distinct storage keys per user')
recordCompletedFocusSession(storage, keyA, rec1)
recordCompletedFocusSession(storage, keyB, recNextWeek)
assertEqual(loadFocusHistory(storage, keyA).length, 1, 'User A has 1 session')
assertEqual(loadFocusHistory(storage, keyB).length, 1, 'User B has 1 session')
assertEqual(loadFocusHistory(storage, keyA)[0].id, 'focus-1000', 'User A history intact after User B writes')
console.log('[PASS] 6. User-scoped keys isolate and preserve history across account switching')

// 7. Partially invalid stored array retains valid records and drops malformed entries
const mixedStorage = {
  getItem: () =>
    JSON.stringify([
      rec1,
      { id: 123, date: '2026-12-05', durationSeconds: 1500, completedAtMs: 1000 },
      { id: 'bad-dur', date: '2026-12-05', durationSeconds: 0, completedAtMs: 1000 },
      null,
    ]),
}
const mixedLoaded = loadFocusHistory(mixedStorage, 'mixed')
assertEqual(mixedLoaded.length, 1, 'Only valid record retained from mixed array')
assertEqual(mixedLoaded[0].id, 'focus-1000', 'Valid record preserved')
console.log('[PASS] 7. Partially invalid history array filters malformed items safely')

// 8. DST spring-forward week aggregates all 7 local days cleanly
const dstWeekStart = new Date(2026, 2, 8) // Sun Mar 8, 2026 (US DST spring-forward)
const dstTasks = [
  makeTask('dst1', '2026-03-02', true),
  makeTask('dst2', '2026-03-08', true),
]
const dstStats = computeWeeklyTaskStats(dstTasks, dstWeekStart, new Date(2026, 2, 8, 12, 0))
assertEqual(dstStats.totalWeekTasks, 2, 'Both tasks in DST week counted')
assertEqual(dstStats.completedWeekTasks, 2, 'Both completed tasks in DST week counted')
console.log('[PASS] 8. DST spring-forward week aggregates local calendar days cleanly')

console.log('\nAll 8 statistics & focus aggregation unit tests passed!')
