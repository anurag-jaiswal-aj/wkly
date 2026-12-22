import {
  computeHabitStats,
  computeWeeklyHabitInsights,
  createEmptyHabitsRoutinesState,
  DEFAULT_ROUTINE_TEMPLATES,
  formatHabitFrequency,
  getHabitsRoutinesStorageKey,
  getHabitStatusForDate,
  getRoutineEstimatedMinutes,
  instantiateRoutineTemplate,
  isHabitScheduledOnDate,
  isRoutineScheduledOnDate,
  loadHabitsRoutinesState,
  recordHabitCompletion,
  removeHabitCompletion,
  sanitizeHabitsRoutinesState,
  saveHabitsRoutinesState,
  type Habit,
  type HabitsRoutinesState,
} from './habitsAndRoutines'

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(`Assertion failed: ${message}`)
}

function assertEqual<T>(actual: T, expected: T, message: string) {
  if (actual !== expected) {
    throw new Error(`${message}: expected ${String(expected)}, got ${String(actual)}`)
  }
}

function createMemoryStorage(initial: Record<string, string> = {}) {
  const map = new Map<string, string>(Object.entries(initial))
  return {
    get length() { return map.size },
    key: (i: number) => Array.from(map.keys())[i] ?? null,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => { map.set(k, v) },
    removeItem: (k: string) => { map.delete(k) },
  }
}

console.log('=== Habits & Routines Unit Tests ===')

const dailyHabit: Habit = {
  id: 'hab-read',
  name: 'Read 20 pages',
  description: 'Before bed',
  category: 'Learning',
  frequency: { type: 'daily' },
  preferredTime: '21:00',
  estimatedDurationMinutes: 20,
  status: 'active',
  reminderEnabled: true,
  createdAt: '2026-12-10T00:00:00.000Z',
  updatedAt: '2026-12-10T00:00:00.000Z',
}

const weekdayHabit: Habit = {
  ...dailyHabit,
  id: 'hab-gym',
  name: 'Workout',
  category: 'Fitness',
  frequency: { type: 'weekdays', days: [1, 3, 5] }, // Mon, Wed, Fri
}

const pausedHabit: Habit = {
  ...dailyHabit,
  id: 'hab-paused',
  name: 'Paused habit',
  status: 'paused',
}

// 1. Frequency formatting & scheduling
assertEqual(formatHabitFrequency(dailyHabit.frequency), 'Every day', 'Daily format')
assertEqual(formatHabitFrequency(weekdayHabit.frequency), 'Mon, Wed, Fri', 'Weekdays format')
assertEqual(formatHabitFrequency({ type: 'weekly_target', targetPerWeek: 4 }), '4× / week', 'Weekly target format')
assertEqual(isHabitScheduledOnDate(weekdayHabit, '2026-12-14'), true, 'Monday scheduled')
assertEqual(isHabitScheduledOnDate(weekdayHabit, '2026-12-15'), false, 'Tuesday not scheduled')
assertEqual(isHabitScheduledOnDate(pausedHabit, '2026-12-14'), false, 'Paused habit not scheduled')
assertEqual(isHabitScheduledOnDate(dailyHabit, '2026-12-09'), false, 'Date before createdAt not scheduled')
console.log('[PASS] 1. Frequency formatting, weekday scheduling, createdAt, and paused guards')

// 2. Completion recording, deduplication, correction & removal
let state: HabitsRoutinesState = {
  ...createEmptyHabitsRoutinesState(),
  habits: [dailyHabit, weekdayHabit, pausedHabit],
}
state = recordHabitCompletion(state, 'hab-read', '2026-12-18', 'completed', 'Chapter 1')
state = recordHabitCompletion(state, 'hab-read', '2026-12-18', 'skipped', 'Changed to skipped')
assertEqual(state.records.length, 1, 'Duplicate (habitId, date) prevented')
assertEqual(state.records[0].status, 'skipped', 'Correction updates status in place')
state = recordHabitCompletion(state, 'hab-read', '2026-12-18', 'completed')
state = recordHabitCompletion(state, 'hab-read', '2026-12-19', 'completed')
state = recordHabitCompletion(state, 'hab-read', '2026-12-20', 'completed')
assertEqual(getHabitStatusForDate(state.records, 'hab-read', '2026-12-20', '2026-12-20', true), 'completed', 'Completed status')
assertEqual(getHabitStatusForDate(state.records, 'hab-read', '2026-12-17', '2026-12-20', true), 'missed', 'Past unlogged scheduled day is missed')
assertEqual(getHabitStatusForDate(state.records, 'hab-read', '2026-12-21', '2026-12-20', true), 'pending', 'Future day is never missed')
state = removeHabitCompletion(state, 'hab-read', '2026-12-19')
assertEqual(getHabitStatusForDate(state.records, 'hab-read', '2026-12-19', '2026-12-20', true), 'missed', 'Removal reverts past day to missed')
console.log('[PASS] 2. Completion recording, dedup, correction, missed vs pending, and removal')

// 3. Streak & consistency calculations (skips don't break streak)
let streakState: HabitsRoutinesState = {
  ...createEmptyHabitsRoutinesState(),
  habits: [dailyHabit],
}
streakState = recordHabitCompletion(streakState, 'hab-read', '2026-12-17', 'completed')
streakState = recordHabitCompletion(streakState, 'hab-read', '2026-12-18', 'skipped')
streakState = recordHabitCompletion(streakState, 'hab-read', '2026-12-19', 'completed')
streakState = recordHabitCompletion(streakState, 'hab-read', '2026-12-20', 'completed')
const stats = computeHabitStats(dailyHabit, streakState.records, '2026-12-20', 4)
assertEqual(stats.completedCount, 3, '3 completed days')
assertEqual(stats.skippedCount, 1, '1 skipped day excluded from missed')
assertEqual(stats.currentStreak, 3, 'Current streak skips deliberate skip')
assertEqual(stats.bestStreak, 3, 'Best streak matches')
console.log('[PASS] 3. Streak & consistency math respect deliberate skips and exclude future days')

// 4. Routines, templates, scheduling & estimated duration
const morning = instantiateRoutineTemplate(DEFAULT_ROUTINE_TEMPLATES[0])
assert(morning.steps.length === 3, 'Template creates 3 ordered steps')
assertEqual(getRoutineEstimatedMinutes(morning), 45, 'Estimated duration sums step durations')
assertEqual(isRoutineScheduledOnDate(morning, '2026-12-20'), true, 'Morning routine scheduled on Sunday')
const withRoutine: HabitsRoutinesState = {
  ...streakState,
  routines: [morning],
  sessions: [
    {
      id: 'rses-1',
      routineId: morning.id,
      date: '2026-12-20',
      status: 'completed',
      completedStepIds: [morning.steps[0].id, morning.steps[1].id],
      startedAt: '2026-12-20T07:00:00.000Z',
      completedAt: '2026-12-20T07:30:00.000Z',
    },
  ],
}
const insights = computeWeeklyHabitInsights(withRoutine, '2026-12-14', '2026-12-20')
assertEqual(insights.weeklyRoutineSessions, 1, 'Counts completed routine session')
assert(insights.observations.length >= 1, 'Produces factual observations')
console.log('[PASS] 4. Routines, templates, session history, and factual weekly insights')

// 5. Persistence, account isolation & malformed recovery
const storage = createMemoryStorage()
const keyA = getHabitsRoutinesStorageKey('user-a')
const keyB = getHabitsRoutinesStorageKey('user-b')
assert(getHabitsRoutinesStorageKey('') === null, 'Blank userId fails closed')
saveHabitsRoutinesState(storage, keyA, withRoutine)
assertEqual(loadHabitsRoutinesState(storage, keyA).habits.length, 1, 'User A loaded')
assertEqual(loadHabitsRoutinesState(storage, keyB).habits.length, 0, 'User B isolated from A')
storage.setItem(keyB!, '{broken-json')
assertEqual(loadHabitsRoutinesState(storage, keyB).habits.length, 0, 'Malformed JSON recovers cleanly')
const sanitized = sanitizeHabitsRoutinesState({
  habits: [{ id: 'h1', name: 'Valid' }, { id: '__proto__', name: 'Unsafe' }, null],
  records: [
    { id: 'r1', habitId: 'h1', date: '2026-12-20', status: 'completed' },
    { id: 'r2', habitId: 'h1', date: '2026-12-20', status: 'skipped' }, // duplicate
    { id: 'r3', habitId: 'missing', date: '2026-12-20', status: 'completed' }, // orphan
  ],
  routines: [],
  sessions: [],
})
assertEqual(sanitized.state.habits.length, 1, 'Unsafe habit filtered')
assertEqual(sanitized.state.records.length, 1, 'Duplicate and orphaned records filtered')
assert(sanitized.invalidRecordCount >= 4, 'Invalid record count tracked')
console.log('[PASS] 5. Persistence, account isolation, malformed recovery & sanitization')

console.log('\nAll 5 Habits & Routines test groups passed!')
