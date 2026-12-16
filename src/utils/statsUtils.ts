import {
  startOfWeek,
  endOfWeek,
  eachDayOfInterval,
  format,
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
  recurringTotalCount: number
  highPriorityTotal: number
  highPriorityCompleted: number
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

  const completedDates = new Set<string>()
  const dayBuckets = new Map<string, { total: number; completed: number }>()
  let totalWeekTasks = 0
  let completedWeekTasks = 0
  let recurringCompletedCount = 0
  let recurringTotalCount = 0
  let highPriorityTotal = 0
  let highPriorityCompleted = 0

  for (const task of tasks) {
    const taskDate = parseISO(task.date)
    if (!isValid(taskDate)) continue
    const dateKey = format(taskDate, 'yyyy-MM-dd')
    if (task.completed) {
      completedDates.add(dateKey)
    }
    if (taskDate >= weekStartBound && taskDate <= weekEndBound) {
      totalWeekTasks += 1
      const isRecurring = Boolean(task.recurrence && task.recurrence !== 'none')
      if (isRecurring) recurringTotalCount += 1
      if (task.priority === 'high') highPriorityTotal += 1
      if (task.completed) {
        completedWeekTasks += 1
        if (isRecurring) {
          recurringCompletedCount += 1
        }
        if (task.priority === 'high') {
          highPriorityCompleted += 1
        }
      }
      const bucket = dayBuckets.get(dateKey) ?? { total: 0, completed: 0 }
      bucket.total += 1
      if (task.completed) bucket.completed += 1
      dayBuckets.set(dateKey, bucket)
    }
  }

  const completionRate =
    totalWeekTasks > 0 ? Math.round((completedWeekTasks / totalWeekTasks) * 100) : 0
  const avgTasksPerDay = totalWeekTasks > 0 ? (totalWeekTasks / 7).toFixed(1) : '0'

  const tasksByDay = weekDays.map((day) => {
    const bucket = dayBuckets.get(format(day, 'yyyy-MM-dd'))
    return {
      date: day,
      total: bucket?.total ?? 0,
      completed: bucket?.completed ?? 0,
    }
  })

  let streak = 0
  let currentDate = startOfDay(now)
  while (streak < 365) {
    if (!completedDates.has(format(currentDate, 'yyyy-MM-dd'))) break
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
    recurringTotalCount,
    highPriorityTotal,
    highPriorityCompleted,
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
