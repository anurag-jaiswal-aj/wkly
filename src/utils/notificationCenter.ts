import { addDays, format, parseISO } from 'date-fns'
import type { Task } from '../types'
import type { TimeBlock } from './timeBlocks'
import type { Milestone, Project, ProjectsGoalsState } from './projectsAndGoals'
import type { WorkPreferences } from './workPreferences'
import { isTaskReminderDue, parseTaskReminderDateTime } from './reminderUtils'

export type NotificationCategory =
  | 'task_reminder'
  | 'task_deadline'
  | 'overdue'
  | 'milestone'
  | 'scheduled'

export type NotificationEntityType = 'task' | 'project' | 'milestone' | 'time_block'

export type NotificationNavTarget =
  | { view: 'planner'; date?: string; taskId?: string }
  | { view: 'calendar'; date?: string; taskId?: string }
  | { view: 'projects'; projectId: string; milestoneId?: string }

export interface WklyNotification {
  id: string // deterministic deduplication key
  category: NotificationCategory
  title: string
  description: string
  dateStr: string // YYYY-MM-DD
  timestampIso: string
  priority: 'high' | 'medium' | 'low'
  entityType: NotificationEntityType
  entityId: string
  navTarget: NotificationNavTarget
  isRead: boolean
  isDismissed: boolean
}

export interface MilestoneReminderConfig {
  enabled: boolean
  reminderTime: string | null // 'HH:mm'
}

export interface NotificationState {
  schemaVersion: 1
  readIds: Record<string, string>
  dismissedIds: Record<string, string>
  triggeredIds: Record<string, string>
  milestoneReminders: Record<string, MilestoneReminderConfig>
}

export type ReminderLifecycleStatus =
  | 'upcoming'
  | 'due'
  | 'triggered'
  | 'dismissed'
  | 'completed'
  | 'disabled'

export const NOTIFICATIONS_SYNC_CHANNEL = 'wkly-notifications-sync'
export const NOTIFICATIONS_UPDATED_EVENT = 'wkly-notifications-updated'
const RETENTION_MS = 30 * 24 * 60 * 60 * 1000

export function getNotificationStateStorageKey(userId: string | null | undefined): string {
  const uid = userId?.trim() || 'anon'
  return `wkly_notifications_state_v1_${uid}`
}

export function createEmptyNotificationState(): NotificationState {
  return {
    schemaVersion: 1,
    readIds: {},
    dismissedIds: {},
    triggeredIds: {},
    milestoneReminders: {},
  }
}

function pruneTimestampMap(map: Record<string, string>, nowMs: number): Record<string, string> {
  const next: Record<string, string> = {}
  for (const [key, iso] of Object.entries(map)) {
    const t = Date.parse(iso)
    if (Number.isFinite(t) && nowMs - t <= RETENTION_MS) {
      next[key] = iso
    }
  }
  return next
}

export function loadNotificationState(
  storage: Pick<Storage, 'getItem'> | null | undefined,
  userId: string | null | undefined,
  now: Date = new Date()
): NotificationState {
  if (!storage) return createEmptyNotificationState()
  try {
    const raw = storage.getItem(getNotificationStateStorageKey(userId))
    if (!raw) return createEmptyNotificationState()
    const parsed = JSON.parse(raw) as Partial<NotificationState>
    const nowMs = now.getTime()
    return {
      schemaVersion: 1,
      readIds: parsed.readIds && typeof parsed.readIds === 'object' ? pruneTimestampMap(parsed.readIds, nowMs) : {},
      dismissedIds: parsed.dismissedIds && typeof parsed.dismissedIds === 'object' ? pruneTimestampMap(parsed.dismissedIds, nowMs) : {},
      triggeredIds: parsed.triggeredIds && typeof parsed.triggeredIds === 'object' ? pruneTimestampMap(parsed.triggeredIds, nowMs) : {},
      milestoneReminders: parsed.milestoneReminders && typeof parsed.milestoneReminders === 'object' ? parsed.milestoneReminders : {},
    }
  } catch {
    return createEmptyNotificationState()
  }
}

export function saveNotificationState(
  storage: Pick<Storage, 'setItem'> | null | undefined,
  userId: string | null | undefined,
  state: NotificationState,
  now: Date = new Date()
): void {
  if (!storage) return
  const nowMs = now.getTime()
  const pruned: NotificationState = {
    schemaVersion: 1,
    readIds: pruneTimestampMap(state.readIds, nowMs),
    dismissedIds: pruneTimestampMap(state.dismissedIds, nowMs),
    triggeredIds: pruneTimestampMap(state.triggeredIds, nowMs),
    milestoneReminders: state.milestoneReminders,
  }
  try {
    storage.setItem(getNotificationStateStorageKey(userId), JSON.stringify(pruned))
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(NOTIFICATIONS_UPDATED_EVENT, { detail: { userId: userId ?? null } }))
    }
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel(NOTIFICATIONS_SYNC_CHANNEL)
      ch.postMessage({ type: 'notifications-updated', userId: userId ?? null })
      ch.close()
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function isWithinQuietHours(now: Date, prefs: WorkPreferences): boolean {
  if (!prefs.notificationsQuietHoursEnabled) return false
  const startStr = prefs.notificationsQuietHoursStart || '22:00'
  const endStr = prefs.notificationsQuietHoursEnd || '08:00'
  const [sh, sm] = startStr.split(':').map(Number)
  const [eh, em] = endStr.split(':').map(Number)
  if (!Number.isFinite(sh) || !Number.isFinite(sm) || !Number.isFinite(eh) || !Number.isFinite(em)) {
    return false
  }
  const nowMin = now.getHours() * 60 + now.getMinutes()
  const startMin = sh * 60 + sm
  const endMin = eh * 60 + em
  if (startMin === endMin) return false
  if (startMin < endMin) {
    return nowMin >= startMin && nowMin < endMin
  }
  // Overnight quiet hours (e.g., 22:00 to 08:00)
  return nowMin >= startMin || nowMin < endMin
}

export function shouldSuppressDelivery(prefs: WorkPreferences, now: Date, isFocusRunning: boolean): boolean {
  if (prefs.notificationsInAppEnabled === false) return true
  if (isWithinQuietHours(now, prefs)) return true
  if (prefs.notificationsRespectFocusMode !== false && isFocusRunning) return true
  return false
}

export function getReminderStatus(
  task: Task,
  now: Date,
  state: NotificationState
): ReminderLifecycleStatus {
  if (task.completed) return 'completed'
  if (!task.reminder_time || task.reminder_enabled === false) return 'disabled'
  const dedupKey = `task-reminder:${task.id}:${task.date}:${task.reminder_time}`
  if (state.dismissedIds[dedupKey]) return 'dismissed'
  if (state.triggeredIds[dedupKey]) return 'triggered'
  if (isTaskReminderDue(task, now)) return 'due'
  const dt = parseTaskReminderDateTime(task.date, task.reminder_time)
  if (dt && dt.getTime() < now.getTime()) return 'due'
  return 'upcoming'
}

export interface GenerateNotificationsInput {
  tasks: Task[]
  timeBlocks: TimeBlock[]
  projectsGoalsState: ProjectsGoalsState
  prefs: WorkPreferences
  state: NotificationState
  now?: Date
}

export function generateNotifications({
  tasks,
  timeBlocks,
  projectsGoalsState,
  prefs,
  state,
  now = new Date(),
}: GenerateNotificationsInput): WklyNotification[] {
  const todayStr = format(now, 'yyyy-MM-dd')
  const tomorrowStr = format(addDays(now, 1), 'yyyy-MM-dd')
  const next7Str = format(addDays(now, 7), 'yyyy-MM-dd')
  const items: WklyNotification[] = []

  const taskById = new Map(tasks.map((t) => [t.id, t]))

  // 1. Task Reminders (due or triggered today/past)
  if (prefs.notificationsTaskReminders !== false) {
    for (const task of tasks) {
      if (task.completed || !task.reminder_time || task.reminder_enabled === false) continue
      const dt = parseTaskReminderDateTime(task.date, task.reminder_time)
      if (!dt) continue
      if (dt.getTime() <= now.getTime()) {
        const id = `task-reminder:${task.id}:${task.date}:${task.reminder_time}`
        items.push({
          id,
          category: 'task_reminder',
          title: `Reminder: ${task.title}`,
          description: `Scheduled for ${format(dt, 'MMM d, h:mm a')}`,
          dateStr: task.date,
          timestampIso: dt.toISOString(),
          priority: task.priority === 'high' ? 'high' : 'medium',
          entityType: 'task',
          entityId: task.id,
          navTarget: { view: 'planner', date: task.date, taskId: task.id },
          isRead: Boolean(state.readIds[id]),
          isDismissed: Boolean(state.dismissedIds[id]),
        })
      }
    }
  }

  // 2. Overdue Tasks
  if (prefs.notificationsOverdue !== false) {
    for (const task of tasks) {
      if (task.completed || !task.date || task.date >= todayStr) continue
      const id = `task-overdue:${task.id}:${task.date}`
      items.push({
        id,
        category: 'overdue',
        title: `Overdue: ${task.title}`,
        description: `Was due on ${task.date}`,
        dateStr: task.date,
        timestampIso: `${task.date}T09:00:00`,
        priority: 'high',
        entityType: 'task',
        entityId: task.id,
        navTarget: { view: 'planner', date: task.date, taskId: task.id },
        isRead: Boolean(state.readIds[id]),
        isDismissed: Boolean(state.dismissedIds[id]),
      })
    }
  }

  // 3. Upcoming Task Deadlines (today & tomorrow)
  if (prefs.notificationsUpcomingDeadlines !== false) {
    for (const task of tasks) {
      if (task.completed || !task.date) continue
      if (task.date === todayStr || task.date === tomorrowStr) {
        const id = `task-deadline:${task.id}:${task.date}`
        const whenLabel = task.date === todayStr ? 'Due today' : 'Due tomorrow'
        items.push({
          id,
          category: 'task_deadline',
          title: task.title,
          description: whenLabel,
          dateStr: task.date,
          timestampIso: `${task.date}T08:00:00`,
          priority: task.priority === 'high' || task.date === todayStr ? 'high' : 'medium',
          entityType: 'task',
          entityId: task.id,
          navTarget: { view: 'planner', date: task.date, taskId: task.id },
          isRead: Boolean(state.readIds[id]),
          isDismissed: Boolean(state.dismissedIds[id]),
        })
      }
    }
  }

  // 4. Project Milestones (overdue & upcoming within 7 days + custom milestone reminders)
  if (prefs.notificationsMilestones !== false) {
    for (const project of projectsGoalsState.projects) {
      if (project.status === 'completed' || project.status === 'archived') continue
      for (const milestone of project.milestones) {
        if (milestone.completed || !milestone.targetDate) continue
        if (milestone.targetDate < todayStr) {
          const id = `milestone-overdue:${project.id}:${milestone.id}:${milestone.targetDate}`
          items.push({
            id,
            category: 'overdue',
            title: `Overdue milestone: ${milestone.title}`,
            description: `${project.name} · Target ${milestone.targetDate}`,
            dateStr: milestone.targetDate,
            timestampIso: `${milestone.targetDate}T09:00:00`,
            priority: 'high',
            entityType: 'milestone',
            entityId: milestone.id,
            navTarget: { view: 'projects', projectId: project.id, milestoneId: milestone.id },
            isRead: Boolean(state.readIds[id]),
            isDismissed: Boolean(state.dismissedIds[id]),
          })
        } else if (milestone.targetDate <= next7Str) {
          const id = `milestone-upcoming:${project.id}:${milestone.id}:${milestone.targetDate}`
          const whenLabel = milestone.targetDate === todayStr ? 'Due today' : `Target ${milestone.targetDate}`
          items.push({
            id,
            category: 'milestone',
            title: `Milestone: ${milestone.title}`,
            description: `${project.name} · ${whenLabel}`,
            dateStr: milestone.targetDate,
            timestampIso: `${milestone.targetDate}T08:00:00`,
            priority: milestone.targetDate === todayStr ? 'high' : 'medium',
            entityType: 'milestone',
            entityId: milestone.id,
            navTarget: { view: 'projects', projectId: project.id, milestoneId: milestone.id },
            isRead: Boolean(state.readIds[id]),
            isDismissed: Boolean(state.dismissedIds[id]),
          })
        }
      }
    }
  }

  // 5. Scheduled TimeBlocks for today
  const nowMinutes = now.getHours() * 60 + now.getMinutes()
  for (const block of timeBlocks) {
    if (block.date !== todayStr) continue
    const task = taskById.get(block.taskId)
    if (!task || task.completed) continue
    // Surface blocks starting within the next 60 minutes or currently in progress
    if (block.startMinutes + block.durationMinutes >= nowMinutes && block.startMinutes <= nowMinutes + 60) {
      const id = `timeblock-upcoming:${block.id}:${block.date}:${block.startMinutes}`
      const hh = String(Math.floor(block.startMinutes / 60)).padStart(2, '0')
      const mm = String(block.startMinutes % 60).padStart(2, '0')
      items.push({
        id,
        category: 'scheduled',
        title: `Scheduled: ${task.title}`,
        description: `Time block at ${hh}:${mm} (${block.durationMinutes}m)`,
        dateStr: block.date,
        timestampIso: `${block.date}T${hh}:${mm}:00`,
        priority: 'medium',
        entityType: 'time_block',
        entityId: block.id,
        navTarget: { view: 'calendar', date: block.date, taskId: task.id },
        isRead: Boolean(state.readIds[id]),
        isDismissed: Boolean(state.dismissedIds[id]),
      })
    }
  }

  // Sort: unread first, then high priority, then newest date
  return items.sort((a, b) => {
    if (a.isRead !== b.isRead) return a.isRead ? 1 : -1
    const prioRank = { high: 0, medium: 1, low: 2 }
    if (prioRank[a.priority] !== prioRank[b.priority]) return prioRank[a.priority] - prioRank[b.priority]
    return b.timestampIso.localeCompare(a.timestampIso)
  })
}

export interface UpcomingOverdueOverview {
  overdueTasks: Task[]
  overdueMilestones: Array<{ project: Project; milestone: Milestone }>
  dueTodayTasks: Task[]
  dueTomorrowTasks: Task[]
  dueNext7DaysTasks: Task[]
  upcomingMilestones: Array<{ project: Project; milestone: Milestone }>
}

export function buildUpcomingOverdueOverview(
  tasks: Task[],
  projectsGoalsState: ProjectsGoalsState,
  now: Date = new Date()
): UpcomingOverdueOverview {
  const todayStr = format(now, 'yyyy-MM-dd')
  const tomorrowStr = format(addDays(now, 1), 'yyyy-MM-dd')
  const next7Str = format(addDays(now, 7), 'yyyy-MM-dd')

  const incompleteTasks = tasks.filter((t) => !t.completed && Boolean(t.date))
  const overdueTasks = incompleteTasks.filter((t) => t.date < todayStr)
  const dueTodayTasks = incompleteTasks.filter((t) => t.date === todayStr)
  const dueTomorrowTasks = incompleteTasks.filter((t) => t.date === tomorrowStr)
  const dueNext7DaysTasks = incompleteTasks.filter((t) => t.date > tomorrowStr && t.date <= next7Str)

  const overdueMilestones: Array<{ project: Project; milestone: Milestone }> = []
  const upcomingMilestones: Array<{ project: Project; milestone: Milestone }> = []

  for (const project of projectsGoalsState.projects) {
    if (project.status === 'completed' || project.status === 'archived') continue
    for (const milestone of project.milestones) {
      if (milestone.completed || !milestone.targetDate) continue
      if (milestone.targetDate < todayStr) {
        overdueMilestones.push({ project, milestone })
      } else if (milestone.targetDate <= next7Str) {
        upcomingMilestones.push({ project, milestone })
      }
    }
  }

  return {
    overdueTasks,
    overdueMilestones,
    dueTodayTasks,
    dueTomorrowTasks,
    dueNext7DaysTasks,
    upcomingMilestones,
  }
}

export function getNextLocalDateStr(dateStr: string, deltaDays: number): string {
  return format(addDays(parseISO(dateStr), deltaDays), 'yyyy-MM-dd')
}
