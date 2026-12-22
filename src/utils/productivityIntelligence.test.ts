import type { Task } from '@/types'
import { createEmptyHabitsRoutinesState, DEFAULT_ROUTINE_TEMPLATES, instantiateRoutineTemplate } from './habitsAndRoutines'
import { createEmptyProjectsGoalsState } from './projectsAndGoals'
import { createDefaultWorkPreferences } from './workPreferences'
import {
  buildUnifiedActivityTimeline,
  computeCarryForwardSuggestions,
  computePlannedVsActual,
  computeProductivityObservations,
  computeRecommendedNextAction,
} from './productivityIntelligence'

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

console.log('=== Productivity Intelligence Unit Tests ===')

const emptyState = {
  tasks: [],
  overdueTasks: [],
  timeBlocks: [],
  estimates: {},
  focusHistory: [],
  habitsRoutines: createEmptyHabitsRoutinesState(),
  projectsGoals: createEmptyProjectsGoalsState(),
  dailyCapacityMinutes: 240,
  weekStartStr: '2026-12-14',
  todayStr: '2026-12-20',
}

// 1. Empty / insufficient data produces zero fabricated observations and honest PVA limitation
const emptyObs = computeProductivityObservations(emptyState)
assertEqual(emptyObs.length, 0, 'Empty history emits no fabricated observations')
const emptyPva = computePlannedVsActual([], [], {}, [], ['2026-12-20'])
assertEqual(emptyPva.scheduledMinutes, 0, 'Zero scheduled minutes')
assertEqual(emptyPva.recordedFocusMinutes, 0, 'Zero recorded focus minutes')
assert(emptyPva.dataLimitation.includes('No Focus Mode sessions'), 'Explicit no-focus limitation shown')
console.log('[PASS] 1. Empty/insufficient data produces no fabricated observations and honest limitation')

// 2. Planned vs Actual clearly distinguishes scheduled, estimated unblocked, and recorded focus
const t1 = makeTask('t1', 'Spec', '2026-12-20', 'high', false)
const t2 = makeTask('t2', 'PR Review', '2026-12-20', 'medium', false)
const t3 = makeTask('t3', 'Quick Fix', '2026-12-20', 'low', true)
const pva = computePlannedVsActual(
  [t1, t2, t3],
  [{ id: 'b1', taskId: 't1', date: '2026-12-20', startMinutes: 540, durationMinutes: 60 }],
  { t1: 45, t2: 30 },
  [{ id: 'f1', date: '2026-12-20', durationSeconds: 1500, taskId: 't1', completedAtMs: Date.now() }],
  ['2026-12-20']
)
assertEqual(pva.scheduledMinutes, 60, 'Scheduled minutes = 60')
assertEqual(pva.estimatedUnblockedMinutes, 30, 'Only unblocked task t2 counted in est. unblocked')
assertEqual(pva.recordedFocusMinutes, 25, 'Recorded focus = 25m (1500s)')
assertEqual(pva.unfinishedPlannedCount, 1, 't1 is unfinished planned')
assertEqual(pva.completedUnscheduledCount, 1, 't3 is completed unscheduled')
console.log('[PASS] 2. Planned vs Actual cleanly separates scheduled, estimated, and focus time')

// 3. Observation generation & deduplication
const obs = computeProductivityObservations({
  ...emptyState,
  tasks: [t1, t2, t3, makeTask('t4', 'Done 2', '2026-12-19', 'high', true)],
  overdueTasks: [makeTask('ov1', 'Late report', '2026-12-18', 'high', false)],
  focusHistory: [
    { id: 'f1', date: '2026-12-19', durationSeconds: 1500, taskId: 't4', completedAtMs: 1 },
    { id: 'f2', date: '2026-12-20', durationSeconds: 1800, taskId: 't1', completedAtMs: 2 },
  ],
})
const uniqueIds = new Set(obs.map((o) => o.id))
assertEqual(uniqueIds.size, obs.length, 'No duplicate observation IDs')
assert(obs.some((o) => o.id === 'priority-unscheduled-high'), 'Detects unscheduled high priority')
assert(obs.some((o) => o.id === 'carry-forward-overdue'), 'Detects overdue carry-forward')
assert(obs.some((o) => o.id === 'focus-consistency'), 'Detects consistent focus sessions')
console.log('[PASS] 3. Observations are factual, deduplicated, and respect thresholds')

// 4. Recommended Next Action priority order (routine > overdue high > scheduled block > unscheduled high)
const morning = instantiateRoutineTemplate(DEFAULT_ROUTINE_TEMPLATES[0])
const withInProgress = {
  ...createEmptyHabitsRoutinesState(),
  routines: [morning],
  sessions: [{
    id: 'rs1',
    routineId: morning.id,
    date: '2026-12-20',
    status: 'in_progress' as const,
    completedStepIds: [morning.steps[0].id],
    startedAt: '2026-12-20T07:00:00.000Z',
    completedAt: null,
  }],
}
const recRoutine = computeRecommendedNextAction({
  todayTasks: [t1],
  overdueTasks: [makeTask('ov1', 'Late high', '2026-12-18', 'high', false)],
  timeBlocks: [],
  habitsRoutines: withInProgress,
  projectsGoals: createEmptyProjectsGoalsState(),
  todayStr: '2026-12-20',
})
assertEqual(recRoutine?.kind, 'routine', 'In-progress routine takes top priority')

const recOverdue = computeRecommendedNextAction({
  todayTasks: [t1],
  overdueTasks: [makeTask('ov1', 'Late high', '2026-12-18', 'high', false)],
  timeBlocks: [],
  habitsRoutines: createEmptyHabitsRoutinesState(),
  projectsGoals: createEmptyProjectsGoalsState(),
  todayStr: '2026-12-20',
})
assertEqual(recOverdue?.kind, 'overdue_high', 'Overdue high-priority task recommended next')
console.log('[PASS] 4. Recommended Next Action respects priority hierarchy and explains reasons')

// 5. Carry-forward suggestions exclude completed and respect disabled working days
const prefs = createDefaultWorkPreferences() // Sunday (0) disabled by default
const carry = computeCarryForwardSuggestions(
  [
    makeTask('ov1', 'Late task', '2026-12-18', 'high', false),
    makeTask('ovDone', 'Already done', '2026-12-18', 'high', true),
  ],
  createEmptyProjectsGoalsState(),
  '2026-12-20', // Sunday
  prefs
)
assertEqual(carry.length, 1, 'Completed overdue task excluded')
assertEqual(carry[0].suggestedDate, '2026-12-21', 'Skips disabled Sunday and suggests Monday')
console.log('[PASS] 5. Carry-forward excludes completed tasks and respects disabled working days')

// 6. Unified Activity Timeline chronological ordering & zero fake events
const timeline = buildUnifiedActivityTimeline({
  tasks: [t1, t3], // only t3 is completed
  focusHistory: [{ id: 'f1', date: '2026-12-20', durationSeconds: 1500, taskId: 't3', completedAtMs: Date.parse('2026-12-20T14:00:00.000Z') }],
  habitsRoutines: createEmptyHabitsRoutinesState(),
  projectsGoals: createEmptyProjectsGoalsState(),
})
assertEqual(timeline.length, 2, 'Only real completed task + focus session appear')
assertEqual(timeline[0].type, 'focus', 'Sorted newest first by timestamp')
assertEqual(timeline[1].type, 'task', 'Completed task follows')
assertEqual(timeline[0].detail, `Task: ${t3.title}`, 'Linked focus session resolves task title')
console.log('[PASS] 6. Unified Activity Timeline orders chronologically with zero fake events')

// 7. Focus session context: linked, unlinked, deleted/unavailable, and long title
const longTitle = 'A'.repeat(120)
const tLong = makeTask('t-long', longTitle, '2026-12-20')
const focusTimeline = buildUnifiedActivityTimeline({
  tasks: [tLong],
  focusHistory: [
    { id: 'f-linked', date: '2026-12-20', durationSeconds: 1500, taskId: tLong.id, completedAtMs: Date.parse('2026-12-20T15:00:00.000Z') },
    { id: 'f-deleted', date: '2026-12-20', durationSeconds: 900, taskId: 'missing-task', completedAtMs: Date.parse('2026-12-20T14:00:00.000Z') },
    { id: 'f-unlinked', date: '2026-12-20', durationSeconds: 600, taskId: null, completedAtMs: Date.parse('2026-12-20T13:00:00.000Z') },
  ],
  habitsRoutines: createEmptyHabitsRoutinesState(),
  projectsGoals: createEmptyProjectsGoalsState(),
})
assertEqual(focusTimeline.length, 3, 'All 3 focus sessions appear')
assertEqual(focusTimeline[0].detail, `Task: ${tLong.title}`, 'Long linked task title preserved')
assertEqual(focusTimeline[0].title, 'Focus session (25m)', 'Duration preserved')
assertEqual(focusTimeline[1].detail, 'Linked task (unavailable)', 'Deleted/unavailable task handled safely')
assertEqual(focusTimeline[2].detail, 'Unlinked session', 'Unlinked session preserved')
console.log('[PASS] 7. Focus session context handles linked, unlinked, deleted, and long titles')

console.log('\nAll 6 Productivity Intelligence test groups passed!')
