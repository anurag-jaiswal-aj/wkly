import { addDays, format, subDays } from 'date-fns'
import type { User } from '@supabase/supabase-js'
import type { Task, Tag, Subtask } from '@/types'
import { getFocusHistoryStorageKey } from '@/utils/focusTimer'

export const DEMO_EMAIL = 'demo@wkly.local'
export const DEMO_PASSWORD = 'WklyDemo@2026'
export const DEMO_USER_ID = 'wkly-local-demo-user'

const DEMO_SESSION_KEY = 'wkly_demo_session_active'
const DEMO_TASKS_KEY = 'wkly_demo_tasks'
const DEMO_TAGS_KEY = 'wkly_demo_tags'

export function isDemoModeAllowed(isDev: boolean = import.meta.env.DEV): boolean {
  return Boolean(isDev)
}

export function validateDemoCredentials(
  email: string,
  password: string,
  isDev: boolean = import.meta.env.DEV
): boolean {
  if (!isDemoModeAllowed(isDev)) return false
  return email.trim().toLowerCase() === DEMO_EMAIL && password === DEMO_PASSWORD
}

export function isDemoUser(user: Pick<User, 'id'> | null | undefined): boolean {
  return Boolean(user && user.id === DEMO_USER_ID)
}

export function createDemoAuthUser(): User {
  return {
    id: DEMO_USER_ID,
    app_metadata: { provider: 'demo' },
    user_metadata: { full_name: 'Wkly Demo User', demo: true },
    aud: 'authenticated',
    created_at: '2026-01-01T00:00:00.000Z',
    email: DEMO_EMAIL,
  } as User
}

export function getDemoSession(): boolean {
  if (!isDemoModeAllowed()) return false
  try {
    return window.localStorage.getItem(DEMO_SESSION_KEY) === 'true'
  } catch {
    return false
  }
}

export function setDemoSession(): void {
  if (!isDemoModeAllowed()) return
  try {
    window.localStorage.setItem(DEMO_SESSION_KEY, 'true')
  } catch {
    // Ignore storage errors
  }
}

export function clearDemoSession(): void {
  try {
    window.localStorage.removeItem(DEMO_SESSION_KEY)
  } catch {
    // Ignore storage errors
  }
}

export function createDemoSeedData(now: Date = new Date()): {
  tasks: Task[]
  tags: Tag[]
} {
  const fmt = (d: Date) => format(d, 'yyyy-MM-dd')
  const today = fmt(now)
  const yesterday = fmt(subDays(now, 1))
  const twoDaysAgo = fmt(subDays(now, 2))
  const threeDaysAgo = fmt(subDays(now, 3))
  const tomorrow = fmt(addDays(now, 1))
  const inTwoDays = fmt(addDays(now, 2))
  const inThreeDays = fmt(addDays(now, 3))
  const inFourDays = fmt(addDays(now, 4))
  const inFiveDays = fmt(addDays(now, 5))
  const nextWeek = fmt(addDays(now, 7))
  const nowIso = now.toISOString()

  const tags: Tag[] = [
    { id: 'demo-tag-deep-work', user_id: DEMO_USER_ID, name: 'Deep Work', color: '#111827', created_at: nowIso },
    { id: 'demo-tag-eng', user_id: DEMO_USER_ID, name: 'Engineering', color: '#2563eb', created_at: nowIso },
    { id: 'demo-tag-personal', user_id: DEMO_USER_ID, name: 'Personal', color: '#059669', created_at: nowIso },
    { id: 'demo-tag-health', user_id: DEMO_USER_ID, name: 'Health', color: '#d97706', created_at: nowIso },
  ]

  const makeSubtask = (taskId: string, idx: number, title: string, completed: boolean): Subtask => ({
    id: `demo-sub-${taskId}-${idx}`,
    task_id: taskId,
    title,
    completed,
    order_index: idx,
    created_at: nowIso,
  })

  const rawTasks: Array<Partial<Task> & Pick<Task, 'id' | 'title' | 'date' | 'completed' | 'order_index'>> = [
    {
      id: 'demo-task-1', user_id: DEMO_USER_ID, title: 'Review Q4 architecture RFC',
      description: 'Focus on outbox sync and OCC conflict handling', date: today,
      completed: false, order_index: 0, priority: 'high', recurrence: 'none',
      reminder_time: `${today}T09:00:00`, version: 1, created_at: nowIso,
      tags: [tags[0], tags[1]],
      subtasks: [
        makeSubtask('demo-task-1', 0, 'Read migration 015 diff', true),
        makeSubtask('demo-task-1', 1, 'Verify RLS policies', false),
        makeSubtask('demo-task-1', 2, 'Leave sign-off comment', false),
      ],
    },
    {
      id: 'demo-task-2', user_id: DEMO_USER_ID, title: 'Ship weekly sprint notes',
      date: today, completed: true, order_index: 1, priority: 'medium', recurrence: 'weekly',
      reminder_time: `${today}T11:00:00`, version: 1, created_at: nowIso,
      tags: [tags[1]], subtasks: [],
    },
    {
      id: 'demo-task-3', user_id: DEMO_USER_ID, title: '30-minute strength workout',
      date: today, completed: false, order_index: 2, priority: 'low', recurrence: 'daily',
      reminder_time: `${today}T17:30:00`, version: 1, created_at: nowIso,
      tags: [tags[3]], subtasks: [],
    },
    {
      id: 'demo-task-4', user_id: DEMO_USER_ID, title: 'Prepare design critique deck',
      date: today, completed: false, order_index: 3, priority: 'high', recurrence: 'none',
      version: 1, created_at: nowIso,
      tags: [tags[0]],
      subtasks: [
        makeSubtask('demo-task-4', 0, 'Export mobile screenshots', true),
        makeSubtask('demo-task-4', 1, 'Summarize accessibility audit', false),
      ],
    },
    {
      id: 'demo-task-5', user_id: DEMO_USER_ID, title: 'Order coffee beans',
      date: today, completed: true, order_index: 4, recurrence: 'none',
      version: 1, created_at: nowIso,
      tags: [tags[2]], subtasks: [],
    },
    {
      id: 'demo-task-6', user_id: DEMO_USER_ID, title: 'Triage GitHub issues',
      date: yesterday, completed: true, order_index: 0, priority: 'medium', recurrence: 'none',
      reminder_time: `${yesterday}T10:00:00`, version: 1, created_at: nowIso,
      tags: [tags[1]], subtasks: [],
    },
    {
      id: 'demo-task-7', user_id: DEMO_USER_ID, title: 'Evening run (5km)',
      date: yesterday, completed: true, order_index: 1, priority: 'low', recurrence: 'none',
      version: 1, created_at: nowIso,
      tags: [tags[3]], subtasks: [],
    },
    {
      id: 'demo-task-8', user_id: DEMO_USER_ID, title: 'Refactor calendar grid helpers',
      date: twoDaysAgo, completed: true, order_index: 0, priority: 'high', recurrence: 'none',
      version: 1, created_at: nowIso,
      tags: [tags[0], tags[1]], subtasks: [],
    },
    {
      id: 'demo-task-9', user_id: DEMO_USER_ID, title: 'Grocery shopping',
      date: twoDaysAgo, completed: true, order_index: 1, recurrence: 'none',
      version: 1, created_at: nowIso,
      tags: [tags[2]], subtasks: [],
    },
    {
      id: 'demo-task-10', user_id: DEMO_USER_ID, title: '1:1 with Engineering Manager',
      date: threeDaysAgo, completed: true, order_index: 0, priority: 'medium', recurrence: 'weekly',
      reminder_time: `${threeDaysAgo}T14:00:00`, version: 1, created_at: nowIso,
      tags: [tags[1]], subtasks: [],
    },
    {
      id: 'demo-task-11', user_id: DEMO_USER_ID, title: 'Deep work: Focus timer polish',
      date: tomorrow, completed: false, order_index: 0, priority: 'high', recurrence: 'none',
      reminder_time: `${tomorrow}T09:30:00`, version: 1, created_at: nowIso,
      tags: [tags[0], tags[1]], subtasks: [],
    },
    {
      id: 'demo-task-12', user_id: DEMO_USER_ID, title: 'Dentist appointment',
      date: tomorrow, completed: false, order_index: 1, priority: 'medium', recurrence: 'none',
      reminder_time: `${tomorrow}T15:00:00`, version: 1, created_at: nowIso,
      tags: [tags[3]], subtasks: [],
    },
    {
      id: 'demo-task-13', user_id: DEMO_USER_ID, title: 'Update dependency lockfile',
      date: tomorrow, completed: false, order_index: 2, priority: 'low', recurrence: 'none',
      version: 1, created_at: nowIso,
      tags: [tags[1]], subtasks: [],
    },
    {
      id: 'demo-task-14', user_id: DEMO_USER_ID, title: 'Plan weekend hike',
      date: inTwoDays, completed: false, order_index: 0, priority: 'low', recurrence: 'none',
      version: 1, created_at: nowIso,
      tags: [tags[2], tags[3]], subtasks: [],
    },
    {
      id: 'demo-task-15', user_id: DEMO_USER_ID, title: 'Write release readiness checklist',
      date: inTwoDays, completed: false, order_index: 1, priority: 'high', recurrence: 'none',
      reminder_time: `${inTwoDays}T10:00:00`, version: 1, created_at: nowIso,
      tags: [tags[0], tags[1]], subtasks: [],
    },
    {
      id: 'demo-task-16', user_id: DEMO_USER_ID, title: 'Pay utility bills',
      date: inThreeDays, completed: false, order_index: 0, priority: 'medium', recurrence: 'monthly',
      version: 1, created_at: nowIso,
      tags: [tags[2]], subtasks: [],
    },
    {
      id: 'demo-task-17', user_id: DEMO_USER_ID, title: 'Code review: Offline queue',
      date: inThreeDays, completed: false, order_index: 1, priority: 'high', recurrence: 'none',
      version: 1, created_at: nowIso,
      tags: [tags[1]], subtasks: [],
    },
    {
      id: 'demo-task-18', user_id: DEMO_USER_ID, title: 'Meal prep for next week',
      date: inFourDays, completed: false, order_index: 0, priority: 'low', recurrence: 'weekly',
      version: 1, created_at: nowIso,
      tags: [tags[2], tags[3]], subtasks: [],
    },
    {
      id: 'demo-task-19', user_id: DEMO_USER_ID, title: 'Benchmark Vite bundle size',
      date: inFiveDays, completed: false, order_index: 0, priority: 'medium', recurrence: 'none',
      version: 1, created_at: nowIso,
      tags: [tags[1]], subtasks: [],
    },
    {
      id: 'demo-task-20', user_id: DEMO_USER_ID, title: 'Quarterly roadmap sync',
      date: nextWeek, completed: false, order_index: 0, priority: 'high', recurrence: 'none',
      reminder_time: `${nextWeek}T10:30:00`, version: 1, created_at: nowIso,
      tags: [tags[0]], subtasks: [],
    },
  ]

  const tasks: Task[] = rawTasks.map((t) => ({
    description: null,
    reminder_time: null,
    priority: undefined,
    recurrence: 'none',
    version: 1,
    created_at: nowIso,
    tags: [],
    subtasks: [],
    ...t,
    user_id: DEMO_USER_ID,
  }))

  return { tasks, tags }
}

export function seedDemoFocusHistory(now: Date = new Date()): void {
  const key = getFocusHistoryStorageKey(DEMO_USER_ID)
  const sessions = [
    {
      id: 'demo-focus-1',
      date: format(subDays(now, 2), 'yyyy-MM-dd'),
      durationSeconds: 1500,
      completedAtMs: subDays(now, 2).getTime(),
      taskId: 'demo-task-8',
      taskTitle: 'Refactor calendar grid helpers',
    },
    {
      id: 'demo-focus-2',
      date: format(subDays(now, 1), 'yyyy-MM-dd'),
      durationSeconds: 1500,
      completedAtMs: subDays(now, 1).getTime(),
      taskId: 'demo-task-6',
      taskTitle: 'Triage GitHub issues',
    },
    {
      id: 'demo-focus-3',
      date: format(now, 'yyyy-MM-dd'),
      durationSeconds: 1500,
      completedAtMs: now.getTime(),
      taskId: 'demo-task-1',
      taskTitle: 'Review Q4 architecture RFC',
    },
  ]
  try {
    window.localStorage.setItem(key, JSON.stringify(sessions))
  } catch {
    // Ignore storage errors
  }
}

export function ensureDemoDataSeeded(): { tasks: Task[]; tags: Tag[] } {
  try {
    const rawTasks = window.localStorage.getItem(DEMO_TASKS_KEY)
    const rawTags = window.localStorage.getItem(DEMO_TAGS_KEY)
    if (rawTasks && rawTags) {
      return {
        tasks: JSON.parse(rawTasks) as Task[],
        tags: JSON.parse(rawTags) as Tag[],
      }
    }
  } catch {
    // Re-seed on parse error
  }
  return resetDemoData()
}

export function resetDemoData(): { tasks: Task[]; tags: Tag[] } {
  const seed = createDemoSeedData()
  try {
    window.localStorage.setItem(DEMO_TASKS_KEY, JSON.stringify(seed.tasks))
    window.localStorage.setItem(DEMO_TAGS_KEY, JSON.stringify(seed.tags))
    seedDemoFocusHistory()
  } catch {
    // Ignore storage errors
  }
  return seed
}

export function loadDemoTasks(): Task[] {
  return ensureDemoDataSeeded().tasks
}

export function saveDemoTasks(tasks: Task[]): void {
  try {
    window.localStorage.setItem(DEMO_TASKS_KEY, JSON.stringify(tasks))
  } catch {
    // Ignore storage errors
  }
}

export function loadDemoTags(): Tag[] {
  return ensureDemoDataSeeded().tags
}

export function saveDemoTags(tags: Tag[]): void {
  try {
    window.localStorage.setItem(DEMO_TAGS_KEY, JSON.stringify(tags))
  } catch {
    // Ignore storage errors
  }
}
