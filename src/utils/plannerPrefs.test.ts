import { format } from 'date-fns'
import { readPlannerViewPrefs } from './plannerPrefs'

function assertEqual<T>(actual: T, expected: T, message?: string) {
  if (actual !== expected) {
    throw new Error(message || `Expected ${String(expected)}, got ${String(actual)}`)
  }
}

function createMemoryStorage(initial: Record<string, string> = {}): Pick<Storage, 'getItem'> {
  const map = new Map<string, string>(Object.entries(initial))
  return {
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null
    },
  }
}

console.log('=== Planner View Prefs Unit Tests ===')

// 1. Missing storage returns defaults ('week' and fallbackDate)
{
  const fallback = new Date('2026-12-16T00:00:00')
  const storage = createMemoryStorage()
  const prefs = readPlannerViewPrefs(storage, 'wkly_planner_view_userB', 'wkly_planner_date_userB', fallback)
  assertEqual(prefs.viewMode, 'week')
  assertEqual(format(prefs.weekStart, 'yyyy-MM-dd'), '2026-12-16')
  console.log('[PASS] 1. Missing storage resets to defaults')
}

// 2. Account A -> Account B -> Account A preserves isolated preferences
{
  const fallback = new Date('2026-12-16T00:00:00')
  const storage = createMemoryStorage({
    wkly_planner_view_userA: 'month',
    wkly_planner_date_userA: '2026-11-01',
    wkly_planner_view_userB: 'day',
    wkly_planner_date_userB: '2026-12-25',
  })

  const prefsA = readPlannerViewPrefs(storage, 'wkly_planner_view_userA', 'wkly_planner_date_userA', fallback)
  assertEqual(prefsA.viewMode, 'month')
  assertEqual(format(prefsA.weekStart, 'yyyy-MM-dd'), '2026-11-01')

  const prefsB = readPlannerViewPrefs(storage, 'wkly_planner_view_userB', 'wkly_planner_date_userB', fallback)
  assertEqual(prefsB.viewMode, 'day')
  assertEqual(format(prefsB.weekStart, 'yyyy-MM-dd'), '2026-12-25')

  const prefsABack = readPlannerViewPrefs(storage, 'wkly_planner_view_userA', 'wkly_planner_date_userA', fallback)
  assertEqual(prefsABack.viewMode, 'month')
  assertEqual(format(prefsABack.weekStart, 'yyyy-MM-dd'), '2026-11-01')
  console.log('[PASS] 2. Account A <-> Account B preserves isolated preferences')
}

// 3. Malformed or incomplete preferences fall back safely without throwing
{
  const fallback = new Date('2026-12-16T00:00:00')
  const storage = createMemoryStorage({
    wkly_planner_view_bad: 'invalid_mode',
    wkly_planner_date_bad: 'not-a-date',
  })
  const prefs = readPlannerViewPrefs(storage, 'wkly_planner_view_bad', 'wkly_planner_date_bad', fallback)
  assertEqual(prefs.viewMode, 'week')
  assertEqual(format(prefs.weekStart, 'yyyy-MM-dd'), '2026-12-16')
  console.log('[PASS] 3. Malformed preferences fall back to defaults')
}

console.log('\nAll 3 planner view prefs unit tests passed!')
