import {
  startOfWeek,
  endOfWeek,
  eachDayOfInterval,
  isSameDay,
  isValid,
  parseISO,
  startOfDay,
  subDays,
} from 'date-fns'
import { Task } from '@/types'
import { FocusSessionRecord } from './focusTimer'

export interface DailyTaskSummary {
  date: Date
  total: number
  completed: number
}

export interface WeeklyTaskStats {
  totalWeekTasks: number
  completedWeekTasks: number
  completionRate: number
  avgTasksPerDay: string
  tasksByDay: DailyTaskSummary[]
  streak: number
  recurringCompletedCount: number
}

export interface WeeklyFocusStats {
  sessionsCompleted: number
  totalDurationSeconds: number
  formattedDuration: string
  taskDurationSeconds: Record<string, number>
}

export function formatFocusedDuration(totalSeconds: number): string {
  if (totalSeconds <= 0) return '0m'
  const totalMinutes = Math.round(totalSeconds / 60)
  if (totalMinutes < 60) return `${totalMinutes}m`
  const hours = Math.floor(totalMinutes / 60)
  const mins = totalMinutes % 60
  return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`
}

export function computeWeeklyTaskStats(
  tasks: Task[],
  weekStart: Date,
  now: Date = new Date()
): WeeklyTaskStats {
  const weekStartBound = startOfWeek(weekStart, { weekStartsOn: 1 })
  const weekEndBound = endOfWeek(weekStart, { weekStartsOn: 1 })
  const weekDays = eachDayOfInterval({ start: weekStartBound, end: weekEndBound })

  const weekTasks = tasks.filter((task) => {
    const taskDate = parseISO(task.date)
    return isValid(taskDate) && taskDate >= weekStartBound && taskDate <= weekEndBound
  })

  const totalWeekTasks = weekTasks.length
  const completedWeekTasks = weekTasks.filter((t) => t.completed).length
  const completionRate =
    totalWeekTasks > 0 ? Math.round((completedWeekTasks / totalWeekTasks) * 100) : 0
  const avgTasksPerDay = totalWeekTasks > 0 ? (totalWeekTasks / 7).toFixed(1) : '0'
  const recurringCompletedCount = weekTasks.filter(
    (t) => t.completed && t.recurrence && t.recurrence !== 'none'
  ).length

  const tasksByDay = weekDays.map((day) => {
    const dayTasks = weekTasks.filter((t) => {
      const parsed = parseISO(t.date)
      return isValid(parsed) && isSameDay(parsed, day)
    })
    return {
      date: day,
      total: dayTasks.length,
      completed: dayTasks.filter((t) => t.completed).length,
    }
  })

  let streak = 0
  let currentDate = startOfDay(now)
  while (streak < 365) {
    const hasCompletedTask = tasks.some((t) => {
      if (!t.completed) return false
      const parsed = parseISO(t.date)
      return isValid(parsed) && isSameDay(startOfDay(parsed), currentDate)
    })
    if (!hasCompletedTask) break
    streak += 1
    currentDate = subDays(currentDate, 1)
  }

  return {
    totalWeekTasks,
    completedWeekTasks,
    completionRate,
    avgTasksPerDay,
    tasksByDay,
    streak,
    recurringCompletedCount,
  }
}

export function computeWeeklyFocusStats(
  history: FocusSessionRecord[],
  weekStart: Date
): WeeklyFocusStats {
  const weekStartBound = startOfWeek(weekStart, { weekStartsOn: 1 })
  const weekEndBound = endOfWeek(weekStart, { weekStartsOn: 1 })

  const weekSessions = history.filter((record) => {
    const parsed = parseISO(record.date)
    return isValid(parsed) && parsed >= weekStartBound && parsed <= weekEndBound
  })

  const totalDurationSeconds = weekSessions.reduce(
    (sum, r) => sum + (r.durationSeconds > 0 ? r.durationSeconds : 0),
    0
  )

  const taskDurationSeconds: Record<string, number> = {}
  for (const session of weekSessions) {
    if (session.taskId) {
      taskDurationSeconds[session.taskId] =
        (taskDurationSeconds[session.taskId] ?? 0) + session.durationSeconds
    }
  }

  return {
    sessionsCompleted: weekSessions.length,
    totalDurationSeconds,
    formattedDuration: formatFocusedDuration(totalDurationSeconds),
    taskDurationSeconds,
  }
}

/**
 * Computes outer bar height (% of maxTasks) and inner completed height (% of the outer bar).
 */
export function getDailyBarHeights(
  dayTotal: number,
  dayCompleted: number,
  maxTasks: number
): { outerHeightPercent: number; completedInnerPercent: number } {
  const safeMax = Math.max(maxTasks, 1)
  const outerHeightPercent = (dayTotal / safeMax) * 100
  const completedInnerPercent = dayTotal > 0 ? (dayCompleted / dayTotal) * 100 : 0
  return { outerHeightPercent, completedInnerPercent }
}
