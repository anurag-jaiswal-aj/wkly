import type { Task } from '../types'
import { createEmptyProjectsGoalsState } from './projectsAndGoals'
import { createDefaultWorkPreferences } from './workPreferences'
import {
  buildUpcomingOverdueOverview,
  createEmptyNotificationState,
  generateNotifications,
  getNotificationStateStorageKey,
  getReminderStatus,
  isWithinQuietHours,
  loadNotificationState,
  saveNotificationState,
  shouldSuppressDelivery,
} from './notificationCenter'

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg)
}

function test(name: string, fn: () => void) {
  fn()
  console.log(`[PASS] ${name}`)
}

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: 'task-1',
    user_id: 'user-1',
    title: 'Review roadmap',
    description: null,
    completed: false,
    date: '2026-12-24',
    order_index: 0,
    reminder_time: null,
    reminder_enabled: false,
    recurrence: null,
    created_at: '2026-12-20T10:00:00.000Z',
    ...overrides,
  }
}

test('generates deterministic deduplicated notifications for reminders, overdue, deadlines, milestones, and blocks', () => {
  const now = new Date('2026-12-24T10:00:00')
  const prefs = createDefaultWorkPreferences()
  const state = createEmptyNotificationState()
  const pg = createEmptyProjectsGoalsState()
  pg.projects.push({
    id: 'proj-1',
    name: 'Q1 Launch',
    description: null,
    swatch: 'slate',
    startDate: '2026-12-01',
    targetDate: '2026-12-30',
    status: 'active',
    goalId: null,
    milestones: [
      {
        id: 'ms-overdue',
        title: 'Spec freeze',
        description: null,
        targetDate: '2026-12-22',
        completed: false,
        orderIndex: 0,
        createdAt: '2026-12-01T00:00:00.000Z',
      },
      {
        id: 'ms-upcoming',
        title: 'Beta release',
        description: null,
        targetDate: '2026-12-27',
        completed: false,
        orderIndex: 1,
        createdAt: '2026-12-01T00:00:00.000Z',
      },
    ],
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  })

  const tasks: Task[] = [
    makeTask({
      id: 't-rem',
      title: 'Standup',
      date: '2026-12-24',
      reminder_time: '2026-12-24T09:30:00',
      reminder_enabled: true,
    }),
    makeTask({
      id: 't-overdue',
      title: 'Submit expenses',
      date: '2026-12-22',
    }),
    makeTask({
      id: 't-done',
      title: 'Completed task',
      date: '2026-12-22',
      completed: true,
      reminder_time: '2026-12-22T09:00:00',
      reminder_enabled: true,
    }),
  ]

  const first = generateNotifications({
    tasks,
    timeBlocks: [{ id: 'tb-1', taskId: 't-rem', date: '2026-12-24', startMinutes: 615, durationMinutes: 30 }],
    projectsGoalsState: pg,
    prefs,
    state,
    now,
  })
  const second = generateNotifications({
    tasks,
    timeBlocks: [{ id: 'tb-1', taskId: 't-rem', date: '2026-12-24', startMinutes: 615, durationMinutes: 30 }],
    projectsGoalsState: pg,
    prefs,
    state,
    now,
  })

  assert(
    JSON.stringify(first.map((n) => n.id)) === JSON.stringify(second.map((n) => n.id)),
    'deterministic IDs'
  )
  assert(first.some((n) => n.id === 'task-reminder:t-rem:2026-12-24:2026-12-24T09:30:00'), 'task reminder')
  assert(first.some((n) => n.id === 'task-overdue:t-overdue:2026-12-22'), 'task overdue')
  assert(first.some((n) => n.id === 'milestone-overdue:proj-1:ms-overdue:2026-12-22'), 'milestone overdue')
  assert(first.some((n) => n.id === 'milestone-upcoming:proj-1:ms-upcoming:2026-12-27'), 'milestone upcoming')
  assert(first.some((n) => n.id === 'timeblock-upcoming:tb-1:2026-12-24:615'), 'timeblock upcoming')
  assert(!first.some((n) => n.entityId === 't-done'), 'completed excluded')
})

test('respects quiet hours (overnight and same-day) and Focus Mode suppression', () => {
  const prefs = {
    ...createDefaultWorkPreferences(),
    notificationsQuietHoursEnabled: true,
    notificationsQuietHoursStart: '22:00',
    notificationsQuietHoursEnd: '08:00',
    notificationsRespectFocusMode: true,
  }

  assert(isWithinQuietHours(new Date('2026-12-24T23:30:00'), prefs), 'late night quiet')
  assert(isWithinQuietHours(new Date('2026-12-24T07:15:00'), prefs), 'early morning quiet')
  assert(!isWithinQuietHours(new Date('2026-12-24T12:00:00'), prefs), 'midday active')

  assert(shouldSuppressDelivery(prefs, new Date('2026-12-24T12:00:00'), true), 'suppressed in focus')
  assert(!shouldSuppressDelivery(prefs, new Date('2026-12-24T12:00:00'), false), 'allowed out of focus')
})

test('tracks reminder lifecycle states deterministically', () => {
  const now = new Date('2026-12-24T10:00:00')
  const state = createEmptyNotificationState()

  const upcoming = makeTask({ id: 't1', date: '2026-12-24', reminder_time: '2026-12-24T14:00:00', reminder_enabled: true })
  assert(getReminderStatus(upcoming, now, state) === 'upcoming', 'upcoming')

  const due = makeTask({ id: 't2', date: '2026-12-24', reminder_time: '2026-12-24T10:00:00', reminder_enabled: true })
  assert(getReminderStatus(due, now, state) === 'due', 'due')

  state.triggeredIds['task-reminder:t2:2026-12-24:2026-12-24T10:00:00'] = now.toISOString()
  assert(getReminderStatus(due, now, state) === 'triggered', 'triggered')

  state.dismissedIds['task-reminder:t2:2026-12-24:2026-12-24T10:00:00'] = now.toISOString()
  assert(getReminderStatus(due, now, state) === 'dismissed', 'dismissed')

  assert(getReminderStatus({ ...due, completed: true }, now, state) === 'completed', 'completed')
  assert(getReminderStatus({ ...due, reminder_enabled: false }, now, state) === 'disabled', 'disabled')
})

test('isolates notification state per user and prunes entries older than 30 days', () => {
  const store = new Map<string, string>()
  const mockStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v)
    },
  }
  const now = new Date('2026-12-24T10:00:00Z')
  const state = createEmptyNotificationState()
  state.readIds['fresh'] = '2026-12-20T10:00:00Z'
  state.readIds['stale'] = '2026-10-01T10:00:00Z'

  saveNotificationState(mockStorage, 'user-a', state, now)
  assert(getNotificationStateStorageKey('user-a') !== getNotificationStateStorageKey('user-b'), 'user-scoped keys')

  const loadedA = loadNotificationState(mockStorage, 'user-a', now)
  const loadedB = loadNotificationState(mockStorage, 'user-b', now)
  assert(loadedA.readIds['fresh'] === '2026-12-20T10:00:00Z', 'fresh kept')
  assert(loadedA.readIds['stale'] === undefined, 'stale pruned')
  assert(loadedB.readIds['fresh'] === undefined, 'isolated per user')
})

test('builds upcoming and overdue overview accurately', () => {
  const now = new Date('2026-12-24T10:00:00')
  const pg = createEmptyProjectsGoalsState()
  const tasks = [
    makeTask({ id: 'o1', date: '2026-12-23' }),
    makeTask({ id: 't1', date: '2026-12-24' }),
    makeTask({ id: 'tm1', date: '2026-12-25' }),
    makeTask({ id: 'n1', date: '2026-12-28' }),
    makeTask({ id: 'f1', date: '2027-01-15' }),
  ]
  const overview = buildUpcomingOverdueOverview(tasks, pg, now)
  assert(JSON.stringify(overview.overdueTasks.map((t) => t.id)) === '["o1"]', 'overdue')
  assert(JSON.stringify(overview.dueTodayTasks.map((t) => t.id)) === '["t1"]', 'today')
  assert(JSON.stringify(overview.dueTomorrowTasks.map((t) => t.id)) === '["tm1"]', 'tomorrow')
  assert(JSON.stringify(overview.dueNext7DaysTasks.map((t) => t.id)) === '["n1"]', 'next7')
})
