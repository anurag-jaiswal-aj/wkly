import type { Task } from '@/types'

function assertEqual<T>(actual: T, expected: T, msg?: string) {
  if (actual !== expected) {
    throw new Error(`${msg ?? 'Assertion failed'}: expected ${String(expected)}, got ${String(actual)}`)
  }
}
function assertNotEqual<T>(actual: T, expected: T, msg?: string) {
  if (actual === expected) {
    throw new Error(`${msg ?? 'Assertion failed'}: expected not equal to ${String(expected)}`)
  }
}
const assert = { equal: assertEqual, notEqual: assertNotEqual }
import {
  addTaskDependency,
  assignTaskToProject,
  computeGoalProgress,
  computeProjectHealth,
  computeProjectProgress,
  createEmptyProjectsGoalsState,
  deleteGoalSafe,
  deleteMilestone,
  deleteProjectSafe,
  getBlockedTaskIds,
  getProjectsGoalsStorageKey,
  getTaskDependencyStatus,
  loadProjectsGoalsState,
  normalizeDate,
  normalizeGoalMetric,
  removeTaskDependency,
  saveProjectsGoalsState,
  upsertGoal,
  upsertMilestone,
  upsertProject,
  type Goal,
  type Project,
} from './projectsAndGoals'

function makeTask(id: string, title: string, date: string, completed = false): Task {
  return {
    id,
    user_id: 'u1',
    title,
    description: null,
    date,
    priority: 'medium',
    completed,
    order_index: 0,
    recurrence: null,
    reminder_time: null,
    reminder_enabled: false,
    created_at: `${date}T09:00:00Z`,
  }
}

console.log('=== Projects & Goals Unit Tests ===')

// 1. User-scoped persistence & account isolation
const mem = new Map<string, string>()
const storage = {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => { mem.set(k, v) },
}
const keyA = getProjectsGoalsStorageKey('user-a')
const keyB = getProjectsGoalsStorageKey('user-b')
assert.equal(getProjectsGoalsStorageKey(null), null)
assert.notEqual(keyA, keyB)

const goal1: Goal = {
  id: 'goal_1',
  title: 'Ship v2',
  description: 'Launch major update',
  category: 'Product',
  targetDate: '2026-12-31',
  status: 'active',
  metric: { current: 2, target: 4, unit: 'releases' },
  milestones: [],
  createdAt: '2026-12-01T00:00:00Z',
  updatedAt: '2026-12-01T00:00:00Z',
}

let stateA = createEmptyProjectsGoalsState()
stateA = upsertGoal(stateA, goal1)

const proj1: Project = {
  id: 'proj_1',
  name: 'Navigation Overhaul',
  description: 'Sidebar and routes',
  swatch: 'ink',
  startDate: '2026-12-01',
  targetDate: '2026-12-25',
  status: 'active',
  goalId: 'goal_1',
  milestones: [],
  createdAt: '2026-12-01T00:00:00Z',
  updatedAt: '2026-12-01T00:00:00Z',
}
stateA = upsertProject(stateA, proj1)
saveProjectsGoalsState(storage, keyA, stateA)

assert.equal(loadProjectsGoalsState(storage, keyA).projects.length, 1)
assert.equal(loadProjectsGoalsState(storage, keyB).projects.length, 0)
console.log('[PASS] 1. User-scoped persistence and account isolation')

// 2. Malformed data, invalid dates & invalid metric targets
assert.equal(normalizeDate('2026-02-31'), null)
assert.equal(normalizeDate('not-a-date'), null)
assert.equal(normalizeDate('2026-12-19'), '2026-12-19')
assert.equal(normalizeGoalMetric({ current: -1, target: 10, unit: 'books' }), null)
assert.equal(normalizeGoalMetric({ current: 5, target: 0, unit: 'books' }), null)
assert.equal(normalizeGoalMetric({ current: 5, target: 10, unit: '   ' }), null)
storage.setItem(keyB!, '{invalid json')
assert.equal(loadProjectsGoalsState(storage, keyB).projects.length, 0)
console.log('[PASS] 2. Malformed storage, invalid dates, and invalid metrics handled safely')

// 3. Task-project assignment, moving between projects, and safe project deletion
const proj2: Project = { ...proj1, id: 'proj_2', name: 'QA Hardening' }
stateA = upsertProject(stateA, proj2)
stateA = assignTaskToProject(stateA, 't1', 'proj_1')
stateA = assignTaskToProject(stateA, 't2', 'proj_1')
assert.equal(stateA.taskProjectMap['t1'], 'proj_1')

// Move task t2 to proj_2
stateA = assignTaskToProject(stateA, 't2', 'proj_2')
assert.equal(stateA.taskProjectMap['t2'], 'proj_2')

// Project progress calculation from real tasks (not invented)
const tasks = [
  makeTask('t1', 'Build AppShell', '2026-12-10', true),
  makeTask('t2', 'Verify routes', '2026-12-18', false),
]
const p1Progress = computeProjectProgress(stateA.projects[0], tasks, stateA.taskProjectMap, '2026-12-19')
assert.equal(p1Progress.totalTasks, 1)
assert.equal(p1Progress.completedTasks, 1)
assert.equal(p1Progress.completionPercent, 100)

const p2Progress = computeProjectProgress(stateA.projects[1], tasks, stateA.taskProjectMap, '2026-12-19')
assert.equal(p2Progress.totalTasks, 1)
assert.equal(p2Progress.overdueTasks, 1)
assert.equal(p2Progress.completionPercent, 0)

// Safe project deletion preserves task records & cleans map
stateA = deleteProjectSafe(stateA, 'proj_1')
assert.equal(stateA.projects.length, 1)
assert.equal(stateA.taskProjectMap['t1'], undefined)
assert.equal(stateA.taskProjectMap['t2'], 'proj_2')
assert.equal(tasks.length, 2) // Task array untouched
console.log('[PASS] 3. Task assignment, move, progress calculation, and safe delete')

// 4. Milestones lifecycle & Goal rollup
const ms1 = {
  id: 'ms_1',
  title: 'Routes live',
  description: null,
  targetDate: '2026-12-20',
  completed: true,
  orderIndex: 0,
  createdAt: '2026-12-01T00:00:00Z',
}
const updatedMs = upsertMilestone([], ms1)
assert.equal(updatedMs.length, 1)
assert.equal(deleteMilestone(updatedMs, 'ms_1').length, 0)

const goalProgress = computeGoalProgress(goal1, stateA, tasks)
assert.equal(goalProgress.metricPercent, 50)
assert.equal(goalProgress.linkedProjectCount, 1)
assert.equal(goalProgress.linkedTasksTotal, 1)

// Safe goal deletion unlinks projects without deleting projects
stateA = deleteGoalSafe(stateA, 'goal_1')
assert.equal(stateA.goals.length, 0)
assert.equal(stateA.projects[0].goalId, null)
console.log('[PASS] 4. Milestone lifecycle, goal rollup, and safe goal delete')

console.log('\nAll 4 Projects & Goals unit tests passed!')

// 5. M153: Project templates, relative dates, unique IDs, and upcoming summaries
import {
  addDaysIso,
  buildProjectFromTemplate,
  DEFAULT_PROJECT_TEMPLATES,
  getProjectsApproachingTarget,
  getUpcomingMilestones,
} from './projectsAndGoals'

assert.equal(addDaysIso('2026-12-20', 14), '2027-01-03')
const tpl = DEFAULT_PROJECT_TEMPLATES[0]
const plan1 = buildProjectFromTemplate(tpl, { startDate: '2026-12-20', name: 'Beta Launch' })
const plan2 = buildProjectFromTemplate(tpl, { startDate: '2026-12-20', name: 'GA Launch' })
assert.equal(plan1.project.name, 'Beta Launch')
assert.equal(plan1.project.targetDate, '2027-01-10')
assert.notEqual(plan1.project.id, plan2.project.id)
assert.notEqual(plan1.project.milestones[0].id, plan2.project.milestones[0].id)
assert.equal(plan1.tasks.length, tpl.tasks.length)
assert.equal(plan1.tasks[0].date, '2026-12-21')

let tplState = createEmptyProjectsGoalsState()
tplState = upsertProject(tplState, plan1.project)
const upcoming = getUpcomingMilestones(tplState, '2026-12-20', 14)
assert.equal(upcoming.length >= 1, true)
const approaching = getProjectsApproachingTarget(tplState, '2026-12-20', 30)
assert.equal(approaching.length, 1)
console.log('[PASS] 5. Project templates generate unique IDs, relative dates, and upcoming summaries')

// 6. M155: Project-wide task progress across future weeks, overdue, unscheduled, stale refs & duplicates
const mixedSliceAndFetched: Task[] = [
  makeTask('pw-1', 'Current week task', '2026-12-20', true),
  makeTask('pw-2', 'Future template task (+7d)', '2026-12-27', false),
  makeTask('pw-3', 'Future template task (+21d)', '2027-01-10', false),
  makeTask('pw-4', 'Overdue project task', '2026-12-15', false),
  makeTask('pw-5', 'Unscheduled task', '', false),
  // Duplicate ID simulating overlap between Planner live slice and fetched snapshot
  makeTask('pw-1', 'Current week task (stale copy)', '2026-12-20', false),
]

let m155State = createEmptyProjectsGoalsState()
const m155Goal: Goal = {
  id: 'goal_m155',
  title: 'Ship Q1',
  description: null,
  category: 'Work',
  targetDate: '2027-01-31',
  status: 'active',
  metric: { current: 1, target: 3, unit: 'launches' },
  milestones: [],
  createdAt: '2026-12-20T00:00:00Z',
  updatedAt: '2026-12-20T00:00:00Z',
}
const m155Proj: Project = {
  id: 'proj_m155',
  name: 'Q1 Launch',
  description: null,
  swatch: 'ink',
  startDate: '2026-12-20',
  targetDate: '2027-01-10',
  status: 'active',
  goalId: 'goal_m155',
  milestones: [],
  createdAt: '2026-12-20T00:00:00Z',
  updatedAt: '2026-12-20T00:00:00Z',
}
m155State = upsertGoal(m155State, m155Goal)
m155State = upsertProject(m155State, m155Proj)
m155State = assignTaskToProject(m155State, 'pw-1', 'proj_m155')
m155State = assignTaskToProject(m155State, 'pw-2', 'proj_m155')
m155State = assignTaskToProject(m155State, 'pw-3', 'proj_m155')
m155State = assignTaskToProject(m155State, 'pw-4', 'proj_m155')
m155State = assignTaskToProject(m155State, 'pw-5', 'proj_m155')
// Stale / deleted task association should be ignored safely
m155State = assignTaskToProject(m155State, 'deleted-task-id', 'proj_m155')

const m155Progress = computeProjectProgress(m155Proj, mixedSliceAndFetched, m155State.taskProjectMap, '2026-12-20')
assert.equal(m155Progress.totalTasks, 5, 'Should count all 5 real tasks once (ignoring duplicate and stale ID)')
assert.equal(m155Progress.completedTasks, 1, 'First live slice copy (completed=true) wins over stale copy')
assert.equal(m155Progress.remainingTasks, 4)
assert.equal(m155Progress.overdueTasks, 1, 'Only dated past incomplete task counts as overdue')
assert.equal(m155Progress.completionPercent, 20)

const m155GoalProgress = computeGoalProgress(m155Goal, m155State, mixedSliceAndFetched)
assert.equal(m155GoalProgress.linkedTasksTotal, 5)
assert.equal(m155GoalProgress.linkedTasksCompleted, 1)
console.log('[PASS] 6. Project-wide progress counts future/unscheduled/overdue tasks once and ignores stale IDs')

// 7. M166: Task dependencies, cycle rejection, unblocking, and project health
let depState = createEmptyProjectsGoalsState()
const projH: Project = {
  id: 'proj-health',
  name: 'Core API',
  description: null,
  swatch: 'ink',
  startDate: '2026-12-01',
  targetDate: null,
  status: 'active',
  goalId: null,
  milestones: [],
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
}
depState = upsertProject(depState, projH)
depState = assignTaskToProject(depState, 't-a', 'proj-health')
depState = assignTaskToProject(depState, 't-b', 'proj-health')
depState = assignTaskToProject(depState, 't-c', 'proj-health')

assertEqual(addTaskDependency(depState, 't-a', 't-a').ok, false, 'Rejects self-dependency')
const r1 = addTaskDependency(depState, 't-b', 't-a')
assertEqual(r1.ok, true, 'Adds A -> B')
depState = r1.ok ? r1.state : depState
const r2 = addTaskDependency(depState, 't-c', 't-b')
assertEqual(r2.ok, true, 'Adds B -> C')
depState = r2.ok ? r2.state : depState
assertEqual(addTaskDependency(depState, 't-a', 't-c').ok, false, 'Rejects circular dependency A -> B -> C -> A')

const tA = makeTask('t-a', 'Design', '2026-12-20', false)
const tB = makeTask('t-b', 'Implement', '2026-12-21', false)
const tC = makeTask('t-c', 'Test', '2026-12-22', false)
const taskMap = new Map<string, Task>([['t-a', tA], ['t-b', tB], ['t-c', tC]])
assertEqual(getTaskDependencyStatus(depState, 't-b', taskMap).isBlocked, true, 't-b is blocked by incomplete t-a')
assertEqual(getBlockedTaskIds(depState, [tA, tB, tC]).has('t-b'), true, 't-b excluded from immediate execution')

taskMap.set('t-a', makeTask('t-a', 'Design', '2026-12-20', true))
assertEqual(getTaskDependencyStatus(depState, 't-b', taskMap).isBlocked, false, 'Completing t-a unblocks t-b')

taskMap.delete('t-a')
assertEqual(getTaskDependencyStatus(depState, 't-b', taskMap).isBlocked, false, 'Deleted prerequisite does not block')

const blockedHealth = computeProjectHealth(projH, [tA, tB, tC], depState, '2026-12-20')
assertEqual(blockedHealth.status, 'blocked', 'Project with blocked tasks is blocked')
depState = removeTaskDependency(depState, 't-b', 't-a')
depState = removeTaskDependency(depState, 't-c', 't-b')
const onTrackHealth = computeProjectHealth(projH, [tA, tB, tC], depState, '2026-12-20')
assertEqual(onTrackHealth.status, 'on_track', 'Project without blockers or overdue items is on_track')
const idleHealth = computeProjectHealth(projH, [], depState, '2026-12-20')
assertEqual(idleHealth.status, 'idle', 'Project with no active tasks or milestones is idle')
console.log('[PASS] 7. Task dependencies, cycle rejection, unblocking, and project health')

// 8. Offline temporary task ID remapping
{
  const { remapProjectsGoalsTaskIds } = await import('./projectsAndGoals')
  let offlineState = createEmptyProjectsGoalsState()
  offlineState = {
    ...offlineState,
    projects: [
      {
        id: 'proj-1',
        name: 'Offline Project',
        description: '',
        status: 'active',
        swatch: 'ink',
        goalId: null,
        startDate: '2026-12-01',
        targetDate: null,
        milestones: [],
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: '2026-12-01T00:00:00.000Z',
      },
    ],
  }
  offlineState = assignTaskToProject(offlineState, 'temp-a', 'proj-1')
  offlineState = assignTaskToProject(offlineState, 'temp-b', 'proj-1')
  const depRes = addTaskDependency(offlineState, 'temp-b', 'temp-a')
  if (depRes.ok) offlineState = depRes.state

  assertEqual(
    remapProjectsGoalsTaskIds(offlineState, {}),
    offlineState,
    'Empty remap returns same state reference'
  )

  const remapped = remapProjectsGoalsTaskIds(offlineState, {
    'temp-a': 'srv-a',
    'temp-b': 'srv-b',
  })
  assertEqual(remapped.taskProjectMap['temp-a'], undefined, 'Removes old temp-a from taskProjectMap')
  assertEqual(remapped.taskProjectMap['srv-a'], 'proj-1', 'Maps srv-a to proj-1')
  assertEqual(remapped.taskProjectMap['srv-b'], 'proj-1', 'Maps srv-b to proj-1')
  assertEqual(remapped.taskDependencies?.['temp-b'], undefined, 'Removes old temp-b dependency key')
  assertEqual(remapped.taskDependencies?.['srv-b']?.[0], 'srv-a', 'Remaps both taskId and dependsOnTaskId')

  const remappedTasks = new Map([
    ['srv-a', makeTask('srv-a', 'Prereq', '2026-12-20', false)],
    ['srv-b', makeTask('srv-b', 'Dependent', '2026-12-20', false)],
  ])
  assertEqual(
    getTaskDependencyStatus(remapped, 'srv-b', remappedTasks).isBlocked,
    true,
    'Remapped dependency still blocks srv-b when srv-a is incomplete'
  )
  console.log('[PASS] 8. Offline temporary task ID remapping preserves project & dependency links')
}

// 9. M250: assignTaskToProject assigns and clears project association cleanly
{
  let pg = createEmptyProjectsGoalsState()
  const proj = upsertProject(pg, {
    id: 'proj-m250',
    name: 'M250 Project',
    description: '',
    status: 'active',
    swatch: 'ink',
    startDate: '2026-12-20',
    targetDate: null,
    goalId: null,
    milestones: [],
    createdAt: '2026-12-20T00:00:00Z',
    updatedAt: '2026-12-20T00:00:00Z',
  })
  pg = proj
  pg = assignTaskToProject(pg, 'task-new-1', 'proj-m250')
  assertEqual(pg.taskProjectMap['task-new-1'], 'proj-m250', 'Assigns project on task creation')
  pg = assignTaskToProject(pg, 'task-new-1', null)
  assertEqual(pg.taskProjectMap['task-new-1'], undefined, 'Clears project association when null')
  console.log('[PASS] 9. M250: assignTaskToProject assigns and clears project association cleanly')
}
