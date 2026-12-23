import type { Task } from '@/types'
import { DEFAULT_ROUTINE_TEMPLATES, instantiateRoutineTemplate, HABITS_ROUTINES_SCHEMA_VERSION, type HabitsRoutinesState } from './habitsAndRoutines'
import { PROJECTS_GOALS_SCHEMA_VERSION, type ProjectsGoalsState } from './projectsAndGoals'
import { createDefaultWorkPreferences } from './workPreferences'
import {
  buildCalendarDaySummaries,
  buildCalendarEvents,
  DEFAULT_CALENDAR_FILTERS,
  getCalendarDateRange,
  stepCalendarPeriod,
  validateCalendarTimeBlockPlacement,
  type UnifiedCalendarInput,
} from './unifiedCalendar'

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(`Assertion failed: ${message}`)
}

function assertEqual<T>(actual: T, expected: T, message: string) {
  if (actual !== expected) {
    throw new Error(`${message}: expected ${String(expected)}, got ${String(actual)}`)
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
    recurrence_parent_id: null,
    reminder_time: null,
    reminder_enabled: false,
    version: 1,
    created_at: `${date}T08:00:00.000Z`,
  }
}

console.log('=== Unified Calendar Unit Tests ===')

// 1. Date ranges & navigation
const dayRange = getCalendarDateRange('2026-12-20', 'day')
assertEqual(dayRange.dates.length, 1, 'Day range has 1 date')
const weekRange = getCalendarDateRange('2026-12-20', 'week')
assertEqual(weekRange.dates.length, 7, 'Week range has 7 dates')
assertEqual(weekRange.startDateStr, '2026-12-14', 'Week starts Monday')
assertEqual(weekRange.endDateStr, '2026-12-20', 'Week ends Sunday')
const monthRange = getCalendarDateRange('2026-12-20', 'month')
assert(monthRange.dates.length >= 28 && monthRange.dates.length <= 42, 'Month range spans full calendar grid')
assertEqual(stepCalendarPeriod('2026-12-20', 'day', 1), '2026-12-21', 'Step day forward')
assertEqual(stepCalendarPeriod('2026-12-20', 'week', -1), '2026-12-13', 'Step week backward')
assertEqual(stepCalendarPeriod('2026-12-20', 'month', 1), '2027-01-20', 'Step month forward across year boundary')
console.log('[PASS] 1. Day/Week/Month date ranges and period stepping')

// 2. All 5 event types & deduplication
const morning = instantiateRoutineTemplate(DEFAULT_ROUTINE_TEMPLATES[0])
const hr: HabitsRoutinesState = {
  schemaVersion: HABITS_ROUTINES_SCHEMA_VERSION,
  habits: [{
    id: 'hab-1',
    name: 'Journal',
    description: null,
    category: 'Personal',
    frequency: { type: 'daily' },
    preferredTime: '08:00',
    estimatedDurationMinutes: 15,
    status: 'active',
    reminderEnabled: false,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  }],
  records: [],
  routines: [morning],
  sessions: [],
}
const pg: ProjectsGoalsState = {
  schemaVersion: PROJECTS_GOALS_SCHEMA_VERSION,
  goals: [],
  projects: [{
    id: 'proj-1',
    name: 'Launch',
    description: null,
    swatch: 'ink',
    startDate: '2026-12-01',
    targetDate: '2026-12-30',
    status: 'active',
    goalId: null,
    milestones: [{
      id: 'ms-1',
      title: 'Beta freeze',
      description: null,
      targetDate: '2026-12-20',
      completed: false,
      orderIndex: 0,
      createdAt: '2026-12-01T00:00:00.000Z',
    }],
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  }],
  taskProjectMap: { t1: 'proj-1' },
}
const t1 = makeTask('t1', 'Ship RFC', '2026-12-20', 'high', false)
const tDone = makeTask('t2', 'Old done task', '2026-12-20', 'low', true)
const tOverdue = makeTask('t3', 'Late task', '2026-12-18', 'high', false)

const input: UnifiedCalendarInput = {
  tasks: [t1, t1, tDone, tDone, tOverdue], // duplicates included intentionally
  timeBlocks: [{ id: 'blk-1', taskId: 't1', date: '2026-12-20', startMinutes: 540, durationMinutes: 90 }],
  estimates: { t1: 60, tOverdue: 30 },
  habitsRoutines: hr,
  projectsGoals: pg,
  workPreferences: createDefaultWorkPreferences(),
  dailyCapacityMinutes: 60,
  todayStr: '2026-12-20',
}

const allEvents = buildCalendarEvents(input, weekRange.dates, DEFAULT_CALENDAR_FILTERS)
assert(allEvents.some((e) => e.type === 'time_block'), 'Includes time_block')
assert(allEvents.some((e) => e.type === 'task'), 'Includes task')
assert(allEvents.some((e) => e.type === 'habit'), 'Includes habit')
assert(allEvents.some((e) => e.type === 'routine'), 'Includes routine')
assert(allEvents.some((e) => e.type === 'milestone'), 'Includes milestone')
assertEqual(allEvents.filter((e) => e.taskId === 't1').length, 1, 'TimeBlocked task emits only 1 event (no duplicate task event)')
assertEqual(allEvents.filter((e) => e.type === 'task' && e.taskId === 't2').length, 1, 'Duplicate unblocked task deduplicated')
console.log('[PASS] 2. Generates all 5 event types with task & time_block deduplication')

// 3. Filtering (completed, overdue, projectId, event types)
const noCompleted = buildCalendarEvents(input, weekRange.dates, { ...DEFAULT_CALENDAR_FILTERS, completed: false })
assert(!noCompleted.some((e) => e.taskId === 't2'), 'Completed task filtered out')
const noOverdue = buildCalendarEvents(input, weekRange.dates, { ...DEFAULT_CALENDAR_FILTERS, overdue: false })
assert(!noOverdue.some((e) => e.taskId === 't3'), 'Overdue task filtered out')
const projOnly = buildCalendarEvents(input, weekRange.dates, { ...DEFAULT_CALENDAR_FILTERS, projectId: 'proj-1' })
assert(projOnly.every((e) => e.projectId === 'proj-1'), 'Project filter restricts strictly to proj-1')
console.log('[PASS] 3. Filters honor completed, overdue, and project scoping')

// 4. Capacity, non-working day & overloaded detection (no double counting of blocked task t1)
const summaries = buildCalendarDaySummaries(input, weekRange.dates, allEvents)
const sunSummary = summaries.get('2026-12-20')!
assertEqual(sunSummary.isWorkingDay, false, 'Sunday flagged as non-working day')
assertEqual(sunSummary.plannedMinutes, 90, 'Planned minutes uses 90m block without double-counting t1 60m estimate')
assertEqual(sunSummary.isOverloaded, true, '90m > 60m capacity flagged overloaded')
console.log('[PASS] 4. Capacity summaries avoid double-counting and detect non-working/overloaded days')

// 5. M165.1: Placement validation (non-working day, working hours, break collision, overlap, min duration, self-move)
const prefs = createDefaultWorkPreferences()
const existingBlocks = [
  { id: 'blk-a', taskId: 't1', date: '2026-12-21', startMinutes: 9 * 60, durationMinutes: 60 },
  { id: 'blk-b', taskId: 't2', date: '2026-12-21', startMinutes: 11 * 60, durationMinutes: 60 },
]
assert(
  !validateCalendarTimeBlockPlacement({
    date: '2026-12-20', // Sunday (disabled)
    startMinutes: 10 * 60,
    durationMinutes: 60,
    existingBlocks,
    workPreferences: prefs,
  }).ok,
  'Rejects non-working day'
)
assert(
  !validateCalendarTimeBlockPlacement({
    date: '2026-12-21',
    startMinutes: 6 * 60, // before 09:00
    durationMinutes: 60,
    existingBlocks,
    workPreferences: prefs,
  }).ok,
  'Rejects before working hours'
)
assert(
  !validateCalendarTimeBlockPlacement({
    date: '2026-12-21',
    startMinutes: 12 * 60 + 45, // overlaps 13:00-14:00 Lunch break
    durationMinutes: 60,
    existingBlocks,
    workPreferences: prefs,
  }).ok,
  'Rejects break overlap'
)
assert(
  !validateCalendarTimeBlockPlacement({
    date: '2026-12-21',
    startMinutes: 9 * 60 + 30, // overlaps blk-a
    durationMinutes: 60,
    existingBlocks,
    excludeBlockId: 'blk-b',
    workPreferences: prefs,
  }).ok,
  'Rejects overlap with other time block'
)
assert(
  validateCalendarTimeBlockPlacement({
    date: '2026-12-21',
    startMinutes: 10 * 60, // fits cleanly between blk-a (09-10) and blk-b (11-12)
    durationMinutes: 60,
    existingBlocks,
    excludeBlockId: 'blk-b',
    workPreferences: prefs,
  }).ok,
  'Accepts valid adjacent non-overlapping slot'
)
assert(
  validateCalendarTimeBlockPlacement({
    date: '2026-12-21',
    startMinutes: 9 * 60, // self-edit resizing blk-a
    durationMinutes: 45,
    existingBlocks,
    excludeBlockId: 'blk-a',
    workPreferences: prefs,
  }).ok,
  'Accepts valid self-resize excluding own block ID'
)
console.log('[PASS] 5. Placement validation enforces working days, hours, breaks, overlaps, and self-edit exclusion')

// 6. TimeBlock + reminder_time deduplication & reminder-only startMinutes
{
  const remTask = { ...makeTask('t-rem', 'Call dentist', '2026-12-20', 'medium', false), reminder_time: '14:30', reminder_enabled: true }
  const remDisabled = { ...makeTask('t-rem-off', 'Disabled reminder', '2026-12-20', 'low', false), reminder_time: '16:00', reminder_enabled: false }
  const bothTask = { ...makeTask('t-both', 'Blocked + reminder', '2026-12-20', 'high', false), reminder_time: '09:00', reminder_enabled: true }
  const events6 = buildCalendarEvents(
    {
      ...input,
      tasks: [remTask, remDisabled, bothTask],
      timeBlocks: [{ id: 'blk-both', taskId: 't-both', date: '2026-12-20', startMinutes: 600, durationMinutes: 45 }],
    },
    ['2026-12-20'],
    DEFAULT_CALENDAR_FILTERS
  )
  const remEv = events6.find((e) => e.taskId === 't-rem')
  assertEqual(remEv?.startMinutes, 14 * 60 + 30, 'Reminder-only task retains startMinutes')
  assert(remEv?.subtitle.includes('14:30'), 'Reminder-only task includes time in subtitle')
  const remOffEv = events6.find((e) => e.taskId === 't-rem-off')
  assertEqual(remOffEv?.startMinutes, null, 'Disabled reminder does not set startMinutes')
  const bothEvents = events6.filter((e) => e.taskId === 't-both')
  assertEqual(bothEvents.length, 1, 'Task with both TimeBlock and reminder_time emits only 1 event')
  assertEqual(bothEvents[0].type, 'time_block', 'TimeBlock is authoritative over reminder_time')
  assertEqual(bothEvents[0].startMinutes, 600, 'Uses TimeBlock startMinutes')
  console.log('[PASS] 6. TimeBlock + reminder_time deduplication and reminder-only startMinutes')
}

console.log('\nAll 6 Unified Calendar test groups passed!')
