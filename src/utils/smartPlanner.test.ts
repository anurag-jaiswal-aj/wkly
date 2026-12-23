import type { Task } from '@/types'
import {
  categorizeTasksForPlanning,
  computeSmartDailyCapacity,
  computeWeeklyWorkload,
  generateSchedulingSuggestions,
} from './smartPlanner'
import type { TimeBlock } from './timeBlocks'

function assertEqual<T>(actual: T, expected: T, msg?: string) {
  if (actual !== expected) {
    throw new Error(`${msg ?? 'Assertion failed'}: expected ${String(expected)}, got ${String(actual)}`)
  }
}

function makeTask(id: string, title: string, date: string, priority: Task['priority'] = 'medium', completed = false): Task {
  return {
    id,
    user_id: 'u1',
    title,
    description: null,
    date,
    priority,
    completed,
    order_index: 0,
    recurrence: null,
    reminder_time: null,
    reminder_enabled: false,
    created_at: `${date}T09:00:00Z`,
  }
}

console.log('=== Smart Planning Engine Unit Tests ===')

const today = '2026-12-20'
const tasks: Task[] = [
  makeTask('t1', 'Overdue bugfix', '2026-12-18', 'medium', false),
  makeTask('t2', 'Quick reply', '2026-12-20', 'low', false),
  makeTask('t3', 'Big spec', '2026-12-20', 'high', false),
  makeTask('t4', 'Future prep', '2026-12-24', 'medium', false),
  makeTask('t5', 'Done task', '2026-12-20', 'high', true),
  makeTask('t6', 'Backlog note', '', 'low', false),
]
const estimates = { t2: 15, t3: 90 }
const blocks: TimeBlock[] = [
  { id: 'b1', taskId: 't3', date: today, startMinutes: 10 * 60, durationMinutes: 60 },
]

// 1. Smart task categorization
const groups = categorizeTasksForPlanning(tasks, {
  todayStr: today,
  estimates,
  timeBlocks: blocks,
})
assertEqual(groups.must_do.length, 2, 'Overdue + due-today high/blocked belong in Must Do')
assertEqual(groups.quick_wins.length, 1, '15m task belongs in Quick Wins')
assertEqual(groups.upcoming.length, 1, 'Future task belongs in Upcoming')
assertEqual(groups.deferred.length, 1, 'Unscheduled low-priority task belongs in Deferred')
console.log('[PASS] 1. Deterministic task prioritization and factual groupings')

// 2. Daily capacity does NOT double-count blocked task t3
const cap = computeSmartDailyCapacity(tasks, blocks, estimates, [{ id: 'f1', taskId: 't3', date: today, durationSeconds: 1800, completedAtMs: Date.parse('2026-12-20T11:00:00Z') }], today, 120)
assertEqual(cap.blockedMinutes, 60)
assertEqual(cap.estimatedUnblockedMinutes, 15, 't3 must not be double-counted')
assertEqual(cap.totalWorkloadMinutes, 75)
assertEqual(cap.remainingCapacityMinutes, 45)
assertEqual(cap.actualFocusMinutes, 30)
assertEqual(cap.isOverloaded, false)
console.log('[PASS] 2. Daily capacity avoids double-counting blocked tasks and separates focus time')

// 3. Smart Scheduling Assistant avoids past, completed, and overlaps
const pastSuggestions = generateSchedulingSuggestions(tasks, blocks, estimates, {
  targetDate: '2026-12-19',
  todayStr: today,
})
assertEqual(pastSuggestions.length, 0, 'Never suggest scheduling in the past')

const tomorrowSuggestions = generateSchedulingSuggestions(tasks, blocks, estimates, {
  targetDate: '2026-12-21',
  todayStr: today,
  maxSuggestions: 3,
})
assertEqual(tomorrowSuggestions.some((s) => s.taskId === 't5'), false, 'Never schedule completed tasks')
assertEqual(tomorrowSuggestions.some((s) => s.taskId === 't3'), false, 'Never double-schedule blocked task')
assertEqual(tomorrowSuggestions.length >= 2, true, 'Produces non-overlapping suggestions')
console.log('[PASS] 3. Smart scheduling respects past dates, completed tasks, and existing blocks')

// 4. Weekly workload and overload detection
const weekly = computeWeeklyWorkload(today, tasks, blocks, estimates, 60, today)
assertEqual(weekly.days.length, 7)
assertEqual(weekly.overloadedDays.includes(today), true, '75m > 60m capacity is overloaded')
assertEqual(weekly.totalTasks, 4, 'Only dated tasks inside the Dec 14–20 week are counted (excludes t4 next week and t6 unscheduled)')
console.log('[PASS] 4. Weekly workload detects overloaded days accurately')

console.log('\nAll 4 Smart Planning Engine unit tests passed!')

// 5. M158: Adaptive scheduling respects disabled days, lunch breaks, and stale validation
import { createDefaultWorkPreferences } from './workPreferences'
import { validateSchedulingSuggestion } from './smartPlanner'

const prefs = createDefaultWorkPreferences()
// Sunday 2026-12-20 is disabled -> returns empty suggestions
const sundaySuggestions = generateSchedulingSuggestions(tasks, blocks, estimates, {
  targetDate: '2026-12-20',
  todayStr: '2026-12-20',
  workPreferences: prefs,
})
assertEqual(sundaySuggestions.length, 0, 'Disabled working day returns zero suggestions')

// Monday 2026-12-21 with a 90m task starting at 12:00 must NOT cross 13:00-14:00 lunch
const lunchTasks = [makeTask('lunch-t1', 'Deep Work 90m', '2026-12-21', 'high', false)]
const mondaySlots = generateSchedulingSuggestions(lunchTasks, [], { 'lunch-t1': 90 }, {
  targetDate: '2026-12-21',
  todayStr: '2026-12-20',
  nowMinutes: 12 * 60,
  workPreferences: {
    ...prefs,
    days: { ...prefs.days, 1: { enabled: true, startMinutes: 12 * 60, endMinutes: 17 * 60 } },
  },
})
assertEqual(mondaySlots.length, 1)
assertEqual(mondaySlots[0].startMinutes, 14 * 60, '90m task skips 13:00-14:00 lunch break and starts at 14:00')

const tasksById = new Map(lunchTasks.map((t) => [t.id, t]))
assertEqual(validateSchedulingSuggestion(mondaySlots[0], [], tasksById).ok, true)
assertEqual(
  validateSchedulingSuggestion(
    mondaySlots[0],
    [{ id: 'dup', taskId: 'lunch-t1', date: '2026-12-21', startMinutes: 14 * 60, durationMinutes: 90 }],
    tasksById
  ).ok,
  false,
  'Duplicate block rejected before commit'
)
console.log('[PASS] 5. Adaptive scheduling skips disabled days, avoids lunch breaks, and validates stale slots')

// 6. M162: Data-backed planning insights
import { computePlanningInsights, type WeeklyWorkloadSummary } from './smartPlanner'

const emptyWorkload: WeeklyWorkloadSummary = {
  days: [],
  overloadedDays: [],
  lighterAlternativeDays: [],
  totalTasks: 0,
  completedTasks: 0,
}
const emptyInsights = computePlanningInsights(emptyWorkload, 0)
assertEqual(emptyInsights.length, 1, 'Empty week returns single insight')
assertEqual(emptyInsights[0].id, 'no-data', 'Empty week returns honest no-data insight')

const activeWorkload: WeeklyWorkloadSummary = {
  days: [
    {
      date: '2026-12-15',
      taskCount: 4,
      completedCount: 4,
      blockedMinutes: 240,
      estimatedUnblockedMinutes: 60,
      totalMinutes: 300,
      capacityMinutes: 240,
      isOverloaded: true,
      isWorkingDay: true,
      availableMinutes: 480,
    },
    {
      date: '2026-12-16',
      taskCount: 2,
      completedCount: 1,
      blockedMinutes: 60,
      estimatedUnblockedMinutes: 0,
      totalMinutes: 60,
      capacityMinutes: 240,
      isOverloaded: false,
      isWorkingDay: true,
      availableMinutes: 480,
    },
  ],
  overloadedDays: ['2026-12-15'],
  lighterAlternativeDays: ['2026-12-16'],
  totalTasks: 6,
  completedTasks: 5,
}
const activeInsights = computePlanningInsights(activeWorkload, 2)
assertEqual(activeInsights.length, 3, 'Returns up to 3 data-backed insights')
assertEqual(activeInsights[0].id, 'overloaded-days', 'Highlights overloaded day')
assertEqual(activeInsights[1].id, 'unscheduled-high-priority', 'Highlights unscheduled high-priority tasks')
assertEqual(activeInsights[2].message.includes('2026-12-15'), true, 'Identifies strongest completion day')
console.log('[PASS] 6. Data-backed planning insights cover empty, overloaded, unscheduled, and strongest-day states')

// 7. computeSmartDailyCapacity: no double-counting, excludes completed tasks, handles missing estimates & overload
{
  const day = '2026-12-23'
  const tasks = [
    { id: 't1', title: 'Blocked active', date: day, completed: false, order_index: 0, created_at: '', user_id: 'u1' },
    { id: 't2', title: 'Unblocked estimated', date: day, completed: false, order_index: 1, created_at: '', user_id: 'u1' },
    { id: 't3', title: 'Blocked completed', date: day, completed: true, order_index: 2, created_at: '', user_id: 'u1' },
    { id: 't4', title: 'Unblocked no estimate', date: day, completed: false, order_index: 3, created_at: '', user_id: 'u1' },
  ] as Parameters<typeof computeSmartDailyCapacity>[0]
  const blocks = [
    { id: 'b1', taskId: 't1', date: day, startMinutes: 540, durationMinutes: 60 },
    { id: 'b2', taskId: 't3', date: day, startMinutes: 600, durationMinutes: 45 },
  ] as Parameters<typeof computeSmartDailyCapacity>[1]
  const estimates = { t1: 90, t2: 30, t3: 45 }
  const cap = computeSmartDailyCapacity(tasks, blocks, estimates, [], day, 80)
  assertEqual(cap.blockedMinutes, 60, 'Excludes completed task time blocks from blockedMinutes')
  assertEqual(cap.estimatedUnblockedMinutes, 30, 'Does not double-count t1 or invent duration for t4')
  assertEqual(cap.totalWorkloadMinutes, 90, 'Sums active blocked + unblocked estimated minutes')
  assertEqual(cap.remainingCapacityMinutes, -10, 'Computes negative remaining capacity on overload')
  assertEqual(cap.isOverloaded, true, 'Flags overloaded day')
  console.log('[PASS] 7. computeSmartDailyCapacity excludes completed tasks, avoids double-counting, and detects overload')
}
