function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg)
}
import type { Task } from '../types'
import { buildAutoSchedulePlan, buildDailyWorkspaceSummary, buildScheduleRecoveryPlan } from './dailyWorkspace'
import { createEmptyProjectsGoalsState } from './projectsAndGoals'
import { createEmptyHabitsRoutinesState } from './habitsAndRoutines'

function makeTask(overrides: Partial<Task> & { id: string; title: string }): Task {
  return {
    user_id: 'test-user',
    description: null,
    date: '2026-12-21',
    completed: false,
    order_index: 0,
    reminder_time: null,
    reminder_enabled: false,
    recurrence: null,
    recurrence_parent_id: null,
    version: 1,
    created_at: '2026-12-21T08:00:00Z',
    ...overrides,
  }
}

console.log('=== Daily Workspace Unit Tests ===')

// 1. Blocked-task exclusion & priority ordering
{
  const blocker = makeTask({ id: 't1', title: 'Blocker', priority: 'medium' })
  const blocked = makeTask({ id: 't2', title: 'Blocked High', priority: 'high' })
  const readyHigh = makeTask({ id: 't3', title: 'Ready High', priority: 'high' })
  const doneTask = makeTask({ id: 't4', title: 'Done Task', completed: true })

  const summary = buildDailyWorkspaceSummary({
    dateStr: '2026-12-21',
    todayStr: '2026-12-21',
    tasks: [blocker, blocked, readyHigh, doneTask],
    overdueTasks: [],
    timeBlocks: [
      {
        id: 'b1',
        taskId: 't3',
        date: '2026-12-21',
        startMinutes: 9 * 60,
        durationMinutes: 60,
      },
    ],
    estimates: { t1: 30, t2: 45, t3: 60 },
    focusHistory: [
      {
        id: 'f1',
        date: '2026-12-21',
        durationSeconds: 1500,
        taskId: 't3',
        completedAtMs: Date.now(),
      },
    ],
    projectsGoals: {
      ...createEmptyProjectsGoalsState(),
      taskDependencies: { t2: ['t1'] },
    },
    habitsRoutines: createEmptyHabitsRoutinesState(),
  })

  assert(summary.isToday === true, 'isToday')
  assert(summary.prevDateStr === '2026-12-20', 'prevDateStr')
  assert(summary.nextDateStr === '2026-12-22', 'nextDateStr')
  assert(summary.totalTasks === 4, 'totalTasks')
  assert(summary.completedCount === 1, 'completedCount')
  assert(summary.remainingCount === 3, 'remainingCount')
  assert(summary.blockedTasks.length === 1, 'blockedTasks.length')
  assert(summary.blockedTasks[0].id === 't2', 'blockedTasks[0].id')
  assert(summary.priorities.length === 2, 'priorities.length')
  assert(summary.priorities.some((p) => p.task.id === 't3'), 'has t3')
  assert(!summary.priorities.some((p) => p.task.id === 't2'), 'excludes t2')
  assert(summary.unscheduledTasks.length === 1, 'unscheduledTasks.length')
  assert(summary.unscheduledTasks[0].task.id === 't1', 'unscheduledTasks[0]')
  assert(summary.dayBlocks.length === 1, 'dayBlocks.length')
  assert(summary.review.focusSessionCount === 1, 'focusSessionCount')
  assert(summary.review.focusMinutes === 25, 'focusMinutes')
  assert(summary.review.completedTasks.length === 1, 'completedTasks')
  assert(summary.review.unfinishedTasks.length === 3, 'unfinishedTasks')
  console.log('[PASS] 1. Blocked-task exclusion, priority ordering, schedule gaps, and review')
}

// 2. Overload advice when planned minutes exceed available capacity
{
  const t1 = makeTask({ id: 'o1', title: 'Big Task', priority: 'high' })
  const summary = buildDailyWorkspaceSummary({
    dateStr: '2026-12-21',
    todayStr: '2026-12-21',
    tasks: [t1],
    overdueTasks: [],
    timeBlocks: [],
    estimates: { o1: 120 },
    focusHistory: [],
    projectsGoals: createEmptyProjectsGoalsState(),
    habitsRoutines: createEmptyHabitsRoutinesState(),
    dailyCapacityMinutes: 60,
  })

  assert(summary.capacity.isOverloaded === true, 'isOverloaded')
  assert(summary.overloadAdvice && summary.overloadAdvice.length > 0, 'overloadAdvice')
  console.log('[PASS] 2. Overload advice computed when planned exceeds capacity')
}

// 3. Multi-task auto-schedule plan proposes non-overlapping slots
{
  const t1 = makeTask({ id: 'a1', title: 'First', priority: 'high' })
  const t2 = makeTask({ id: 'a2', title: 'Second', priority: 'medium' })
  const plan = buildAutoSchedulePlan({
    unscheduledTasks: [{ task: t1 }, { task: t2 }],
    timeBlocks: [],
    dateStr: '2026-12-21',
    estimates: { a1: 60, a2: 30 },
  })
  assert(plan.proposals.length === 2, '2 proposals')
  assert(plan.proposals[1].startMinutes >= plan.proposals[0].startMinutes + 60, 'non-overlapping')
  assert(plan.totalProposedMinutes === 90, 'totalProposedMinutes === 90')
  console.log('[PASS] 3. Multi-task auto-schedule plan proposes non-overlapping slots')
}

// 4. Schedule recovery excludes completed tasks and proposes replacement slots
{
  const missedOpen = makeTask({ id: 'r1', title: 'Missed Open', date: '2026-12-20', completed: false })
  const missedDone = makeTask({ id: 'r2', title: 'Missed Done', date: '2026-12-20', completed: true })
  const recovery = buildScheduleRecoveryPlan({
    tasks: [missedOpen, missedDone],
    timeBlocks: [
      { id: 'rb1', taskId: 'r1', date: '2026-12-20', startMinutes: 9 * 60, durationMinutes: 30 },
      { id: 'rb2', taskId: 'rb2', date: '2026-12-20', startMinutes: 10 * 60, durationMinutes: 30 },
    ],
    todayStr: '2026-12-21',
    estimates: {},
  })
  assert(recovery.proposals.length === 1, 'only 1 incomplete missed task proposed')
  assert(recovery.proposals[0].task.id === 'r1', 'proposed r1')
  assert(recovery.proposals[0].targetDate === '2026-12-21', 'targeted today')
  console.log('[PASS] 4. Schedule recovery excludes completed tasks and proposes replacement slots')
}

console.log('All dailyWorkspace unit tests passed!')
