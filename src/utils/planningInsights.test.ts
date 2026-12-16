import {
  computeTaskEstimateAccuracy,
  computeAllTaskEstimateAccuracies,
  computeDailyExecutionSummary,
  computeWeeklyExecutionSummary,
  generatePlanningInsights,
  getDismissedCalibrationKey,
  loadDismissedCalibrations,
  saveDismissedCalibrations,
} from './planningInsights'
import { FocusSessionRecord } from './focusTimer'

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`)
  }
}

function assertEqual<T>(actual: T, expected: T, message: string) {
  if (actual !== expected) {
    throw new Error(`Assertion failed: ${message}. Expected ${String(expected)}, got ${String(actual)}`)
  }
}

function createMemoryStorage() {
  const map = new Map<string, string>()
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v)
    },
  }
}

console.log('=== Planning Insights & Estimate Calibration Unit Tests ===')

const records: FocusSessionRecord[] = [
  { id: 's1', date: '2026-12-14', durationSeconds: 1800, taskId: 't1', completedAtMs: 1000 },
  { id: 's2', date: '2026-12-15', durationSeconds: 1800, taskId: 't1', completedAtMs: 2000 },
  { id: 's3', date: '2026-12-16', durationSeconds: 2100, taskId: 't1', completedAtMs: 3000 },
  // Duplicate id should be ignored
  { id: 's3', date: '2026-12-16', durationSeconds: 2100, taskId: 't1', completedAtMs: 3000 },
  // Invalid duration should be ignored
  { id: 's-bad', date: '2026-12-16', durationSeconds: 0, taskId: 't1', completedAtMs: 4000 },
  // Single session task -> insufficient_data
  { id: 's4', date: '2026-12-16', durationSeconds: 1500, taskId: 't2', completedAtMs: 5000 },
  // Outlier-heavy task: 2 normal (20m, 20m) + 1 huge outlier (120m)
  { id: 's5', date: '2026-12-15', durationSeconds: 1200, taskId: 't3', completedAtMs: 6000 },
  { id: 's6', date: '2026-12-16', durationSeconds: 1200, taskId: 't3', completedAtMs: 7000 },
  { id: 's7', date: '2026-12-16', durationSeconds: 7200, taskId: 't3', completedAtMs: 8000 },
]

// 1. Task-level estimate accuracy & deduplication
const acc1 = computeTaskEstimateAccuracy('t1', 'Implement auth', 60, records)
assert(acc1 !== null, 't1 accuracy computed')
assertEqual(acc1.sessionCount, 3, 'Deduplicates s3 and excludes 0s')
assertEqual(acc1.totalActualMinutes, 95, 'Total actual 95m')
assertEqual(acc1.activeDaysCount, 3, '3 active days')
assertEqual(acc1.status, 'too_low', '60m est vs 95m actual is too_low')
assertEqual(acc1.suggestedMinutes, 95, 'Total actual 95m suggested')
console.log('[PASS] 1. Task-level estimate accuracy & deduplication')

// 2. Minimum sample requirement & missing estimate
const acc2 = computeTaskEstimateAccuracy('t2', 'Write docs', 30, records)
assert(acc2 !== null, 't2 accuracy computed')
assertEqual(acc2.status, 'insufficient_data', '1 session is insufficient_data')
assertEqual(acc2.suggestedMinutes, null, 'No suggestion when insufficient')
assertEqual(computeTaskEstimateAccuracy('t1', 'No est', null, records), null, 'Missing estimate returns null')
console.log('[PASS] 2. Minimum sample requirement & missing estimate')

// 3. Variable session lengths: suggestedMinutes aligns with totalActualMinutes
const acc3 = computeTaskEstimateAccuracy('t3', 'Debug sync', 45, records)
assert(acc3 !== null, 't3 accuracy computed')
assertEqual(acc3.medianSessionSeconds, 1200, 'Median session duration is 20m')
assertEqual(acc3.totalActualMinutes, 160, 'Total actual is 160m')
assertEqual(acc3.suggestedMinutes, 160, 'Suggested estimate aligns with totalActualMinutes (160m)')
console.log('[PASS] 3. Variable session lengths & totalActualMinutes calibration')

// 4. Deleted task handling
const allAcc = computeAllTaskEstimateAccuracies([], { t1: 60 }, records)
assertEqual(allAcc.length, 1, 'Deleted task still evaluated')
assertEqual(allAcc[0].taskTitle, 'Deleted task', 'Falls back to Deleted task label')
console.log('[PASS] 4. Deleted task handling')

// 5. Daily & Weekly execution summaries (active days only)
const daily = computeDailyExecutionSummary(records, '2026-12-16', { t1: 60, t2: 30, t3: 45 })
assertEqual(daily.sessionCount, 4, '4 valid sessions on 2026-12-16')
assertEqual(daily.totalFocusedSeconds, 12000, '12000s focused on 2026-12-16')

const weekly = computeWeeklyExecutionSummary(
  [{ id: 't1', title: 'Implement auth' }],
  records,
  new Date('2026-12-14T00:00:00'),
  { t1: 60 }
)
assertEqual(weekly.activeDaysCount, 3, 'Only 3 active days counted (not 7)')
assertEqual(weekly.sessionCount, 7, '7 valid sessions in week')
assertEqual(weekly.avgDailyFocusedSeconds, Math.round(weekly.totalFocusedSeconds / 3), 'Avg across active days only')

const insights = generatePlanningInsights(daily, weekly, allAcc)
assert(insights.length >= 2, 'Generates evidence-backed insights')
console.log('[PASS] 5. Daily & Weekly summaries and insights')

// 6. Dismissal persistence & user isolation
const storage = createMemoryStorage()
const keyA = getDismissedCalibrationKey('user-a')
const keyB = getDismissedCalibrationKey('user-b')
saveDismissedCalibrations(storage, keyA, { t1: 3 })
assertEqual(loadDismissedCalibrations(storage, keyA).t1, 3, 'User A dismissal persisted')
assertEqual(loadDismissedCalibrations(storage, keyB).t1, undefined, 'User B isolated from User A')
assertEqual(Object.keys(loadDismissedCalibrations({ getItem: () => '{bad' }, keyA)).length, 0, 'Malformed JSON safe')
console.log('[PASS] 6. Dismissal persistence & user isolation')

console.log('\nAll 6 planning insights & calibration tests passed!')
