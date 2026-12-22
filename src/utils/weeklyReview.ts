import { addDays, format, startOfWeek } from 'date-fns'
import type { Task } from '@/types'
import type { FocusSessionRecord } from './focusTimer'
import { computeWeeklyFocusStats, formatFocusedDuration } from './statsUtils'

export interface WeeklyReviewSummary {
  weekStartStr: string
  weekEndStr: string
  nextMondayStr: string
  completedTasks: Task[]
  incompleteTasks: Task[]
  overdueTasks: Task[]
  totalWeekTasks: number
  completionRate: number
  highPriorityTotal: number
  highPriorityCompleted: number
  focusSeconds: number
  focusFormatted: string
  focusSessions: number
  highlights: string[]
  attentionItems: string[]
}

/**
 * Computes a deterministic, factual Weekly Review summary from existing tasks and focus history.
 * Does not invent synthetic productivity scores.
 */
export function computeWeeklyReviewSummary(
  tasks: Task[],
  overdueTasks: Task[],
  focusHistory: FocusSessionRecord[],
  referenceDate: Date,
  todayStr: string
): WeeklyReviewSummary {
  const weekStart = startOfWeek(referenceDate, { weekStartsOn: 1 })
  const weekEnd = addDays(weekStart, 6)
  const nextMonday = addDays(weekStart, 7)
  const weekStartStr = format(weekStart, 'yyyy-MM-dd')
  const weekEndStr = format(weekEnd, 'yyyy-MM-dd')
  const nextMondayStr = format(nextMonday, 'yyyy-MM-dd')

  const seen = new Set<string>()
  const weekTasks: Task[] = []
  for (const t of tasks) {
    if (seen.has(t.id)) continue
    seen.add(t.id)
    if (t.date >= weekStartStr && t.date <= weekEndStr) {
      weekTasks.push(t)
    }
  }

  const completedTasks = weekTasks.filter((t) => t.completed)
  const incompleteTasks = weekTasks.filter((t) => !t.completed)
  const highPriority = weekTasks.filter((t) => t.priority === 'high')
  const highPriorityCompleted = highPriority.filter((t) => t.completed).length

  const totalWeekTasks = weekTasks.length
  const completionRate =
    totalWeekTasks === 0 ? 0 : Math.round((completedTasks.length / totalWeekTasks) * 100)

  const overdueSeen = new Set<string>()
  const activeOverdue = overdueTasks.filter((t) => {
    if (overdueSeen.has(t.id) || t.completed || t.date >= todayStr) return false
    overdueSeen.add(t.id)
    return true
  })

  const focusStats = computeWeeklyFocusStats(focusHistory, weekStart)

  const highlights: string[] = []
  if (completedTasks.length > 0) {
    highlights.push(
      `Completed ${completedTasks.length} of ${totalWeekTasks} tasks (${completionRate}%).`
    )
  }
  if (highPriority.length > 0 && highPriorityCompleted > 0) {
    highlights.push(
      `Finished ${highPriorityCompleted} of ${highPriority.length} high-priority tasks.`
    )
  }
  if (focusStats.sessionsCompleted > 0) {
    highlights.push(
      `Logged ${formatFocusedDuration(focusStats.totalDurationSeconds)} across ${focusStats.sessionsCompleted} focus ${
        focusStats.sessionsCompleted === 1 ? 'session' : 'sessions'
      }.`
    )
  }

  const attentionItems: string[] = []
  if (activeOverdue.length > 0) {
    attentionItems.push(
      `${activeOverdue.length} overdue ${activeOverdue.length === 1 ? 'task needs' : 'tasks need'} rescheduling or completion.`
    )
  }
  const openHighPriority = highPriority.length - highPriorityCompleted
  if (openHighPriority > 0) {
    attentionItems.push(
      `${openHighPriority} high-priority ${openHighPriority === 1 ? 'task remains' : 'tasks remain'} open this week.`
    )
  }
  if (incompleteTasks.length > 0 && openHighPriority === 0) {
    attentionItems.push(
      `${incompleteTasks.length} ${incompleteTasks.length === 1 ? 'task is' : 'tasks are'} still open for carry-over or completion.`
    )
  }

  return {
    weekStartStr,
    weekEndStr,
    nextMondayStr,
    completedTasks,
    incompleteTasks,
    overdueTasks: activeOverdue,
    totalWeekTasks,
    completionRate,
    highPriorityTotal: highPriority.length,
    highPriorityCompleted,
    focusSeconds: focusStats.totalDurationSeconds,
    focusFormatted: focusStats.formattedDuration,
    focusSessions: focusStats.sessionsCompleted,
    highlights,
    attentionItems,
  }
}
