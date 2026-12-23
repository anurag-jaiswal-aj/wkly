import type { Task } from '@/types'
import { findNextFreeSlot, getWeekDayStrings, type TimeBlock } from './timeBlocks'
import type { TaskEstimateMap } from './timeBudget'
import type { FocusSessionRecord } from './focusTimer'
import type { Project, Goal } from './projectsAndGoals'
import { getPriorityRank } from './priorityUtils'
import {
  getAvailableWorkingMinutes,
  getDayScheduleForDate,
  type WorkPreferences,
} from './workPreferences'

export type SmartPlanGroupId =
  | 'must_do'
  | 'important'
  | 'quick_wins'
  | 'upcoming'
  | 'deferred'

export const SMART_PLAN_GROUP_LABELS: Record<SmartPlanGroupId, string> = {
  must_do: 'Must Do Today',
  important: 'Important',
  quick_wins: 'Quick Wins',
  upcoming: 'Upcoming',
  deferred: 'Deferred',
}

export interface SmartPlanTaskItem {
  task: Task
  group: SmartPlanGroupId
  reasons: string[]
  estimatedMinutes: number | null
  isBlockedToday: boolean
  projectName: string | null
  goalTitle: string | null
}

export interface SmartDailyPlanGroups {
  must_do: SmartPlanTaskItem[]
  important: SmartPlanTaskItem[]
  quick_wins: SmartPlanTaskItem[]
  upcoming: SmartPlanTaskItem[]
  deferred: SmartPlanTaskItem[]
}

/**
 * Transparent, deterministic task prioritization engine using only real stored data.
 * Never invents urgency or durations when estimates are missing.
 */
export function categorizeTasksForPlanning(
  tasks: Task[],
  options: {
    todayStr: string
    estimates: TaskEstimateMap
    timeBlocks: TimeBlock[]
    taskProjectMap?: Record<string, string>
    projects?: Project[]
    goals?: Goal[]
  }
): SmartDailyPlanGroups {
  const {
    todayStr,
    estimates,
    timeBlocks,
    taskProjectMap = {},
    projects = [],
    goals = [],
  } = options

  const projectById = new Map(projects.map((p) => [p.id, p]))
  const goalById = new Map(goals.map((g) => [g.id, g]))
  const blockedTodayTaskIds = new Set(
    timeBlocks.filter((b) => b.date === todayStr).map((b) => b.taskId)
  )

  const seen = new Set<string>()
  const groups: SmartDailyPlanGroups = {
    must_do: [],
    important: [],
    quick_wins: [],
    upcoming: [],
    deferred: [],
  }

  for (const task of tasks) {
    if (task.completed || seen.has(task.id)) continue
    seen.add(task.id)

    const est = typeof estimates[task.id] === 'number' && estimates[task.id] > 0 ? estimates[task.id] : null
    const isBlockedToday = blockedTodayTaskIds.has(task.id)
    const projectId = taskProjectMap[task.id]
    const project = projectId ? projectById.get(projectId) ?? null : null
    const goal = project?.goalId ? goalById.get(project.goalId) ?? null : null
    const isOverdue = Boolean(task.date) && task.date < todayStr
    const isDueToday = task.date === todayStr
    const isUpcoming = Boolean(task.date) && task.date > todayStr

    const reasons: string[] = []
    if (isOverdue) reasons.push(`Overdue (due ${task.date})`)
    else if (isDueToday) reasons.push('Due today')
    else if (isUpcoming) reasons.push(`Scheduled ${task.date}`)

    if (task.priority === 'high') reasons.push('High priority')
    else if (task.priority === 'medium') reasons.push('Medium priority')

    if (est !== null) reasons.push(`Est. ${est}m`)
    if (isBlockedToday) reasons.push('Time-blocked today')
    if (project) reasons.push(`Project: ${project.name}`)
    if (goal) reasons.push(`Goal: ${goal.title}`)

    let group: SmartPlanGroupId
    if (isOverdue || (isDueToday && (task.priority === 'high' || isBlockedToday))) {
      group = 'must_do'
    } else if (est !== null && est <= 30 && !isUpcoming) {
      group = 'quick_wins'
    } else if (isDueToday || task.priority === 'high' || (project && project.status === 'active' && !isUpcoming)) {
      group = 'important'
    } else if (isUpcoming) {
      group = 'upcoming'
    } else {
      group = 'deferred'
    }

    groups[group].push({
      task,
      group,
      reasons,
      estimatedMinutes: est,
      isBlockedToday,
      projectName: project?.name ?? null,
      goalTitle: goal?.title ?? null,
    })
  }

  const sorter = (a: SmartPlanTaskItem, b: SmartPlanTaskItem) => {
    const rankDiff = getPriorityRank(b.task.priority) - getPriorityRank(a.task.priority)
    if (rankDiff !== 0) return rankDiff
    if (a.task.date !== b.task.date) return (a.task.date || '9999-99-99').localeCompare(b.task.date || '9999-99-99')
    return a.task.order_index - b.task.order_index
  }

  for (const key of Object.keys(groups) as SmartPlanGroupId[]) {
    groups[key].sort(sorter)
  }

  return groups
}

export interface SmartDailyCapacity {
  capacityMinutes: number | null
  blockedMinutes: number
  estimatedUnblockedMinutes: number
  totalWorkloadMinutes: number
  remainingCapacityMinutes: number | null
  actualFocusMinutes: number
  isOverloaded: boolean
}

/**
 * Computes factual daily capacity without double-counting tasks that already have time blocks.
 * Distinguishes estimated workload from actual tracked focus time.
 */
export function computeSmartDailyCapacity(
  todayTasks: Task[],
  timeBlocks: TimeBlock[],
  estimates: TaskEstimateMap,
  focusHistory: FocusSessionRecord[],
  todayStr: string,
  capacityMinutes: number | null
): SmartDailyCapacity {
  const taskById = new Map(todayTasks.map((t) => [t.id, t]))
  const todayBlocks = timeBlocks.filter(
    (b) => b.date === todayStr && !taskById.get(b.taskId)?.completed
  )
  const blockedTaskIds = new Set(todayBlocks.map((b) => b.taskId))
  const blockedMinutes = todayBlocks.reduce((sum, b) => sum + b.durationMinutes, 0)

  const seen = new Set<string>()
  let estimatedUnblockedMinutes = 0
  for (const t of todayTasks) {
    if (t.completed || seen.has(t.id) || blockedTaskIds.has(t.id)) continue
    seen.add(t.id)
    const est = estimates[t.id]
    if (typeof est === 'number' && est > 0) {
      estimatedUnblockedMinutes += est
    }
  }

  const totalWorkloadMinutes = blockedMinutes + estimatedUnblockedMinutes
  const remainingCapacityMinutes =
    capacityMinutes !== null ? capacityMinutes - totalWorkloadMinutes : null
  const isOverloaded = remainingCapacityMinutes !== null && remainingCapacityMinutes < 0

  const actualFocusSeconds = focusHistory
    .filter((rec) => rec.date === todayStr && rec.durationSeconds > 0)
    .reduce((sum, rec) => sum + rec.durationSeconds, 0)

  return {
    capacityMinutes,
    blockedMinutes,
    estimatedUnblockedMinutes,
    totalWorkloadMinutes,
    remainingCapacityMinutes,
    actualFocusMinutes: Math.round(actualFocusSeconds / 60),
    isOverloaded,
  }
}

export interface SchedulingSuggestion {
  taskId: string
  taskTitle: string
  date: string
  startMinutes: number
  durationMinutes: number
  reason: string
}

/**
 * Generates deterministic, non-overlapping scheduling suggestions reusing `findNextFreeSlot`.
 * Respects existing time blocks, completed tasks, deadlines, and avoids scheduling in the past.
 */
export function generateSchedulingSuggestions(
  candidateTasks: Task[],
  existingBlocks: TimeBlock[],
  estimates: TaskEstimateMap,
  options: {
    targetDate: string
    todayStr: string
    nowMinutes?: number
    defaultDurationMinutes?: number
    maxSuggestions?: number
    workPreferences?: WorkPreferences
  }
): SchedulingSuggestion[] {
  const {
    targetDate,
    todayStr,
    nowMinutes = 9 * 60,
    defaultDurationMinutes = 30,
    maxSuggestions = 5,
    workPreferences,
  } = options

  if (targetDate < todayStr) return []

  const daySchedule = workPreferences ? getDayScheduleForDate(workPreferences, targetDate) : null
  if (daySchedule && !daySchedule.enabled) return []

  const effectiveDefault = workPreferences?.defaultDurationMinutes ?? defaultDurationMinutes
  const minBlock = workPreferences?.minBlockMinutes ?? 15
  const buffer = workPreferences?.bufferMinutes ?? 0
  const maxDaily = workPreferences?.maxDailyWorkloadMinutes ?? null

  const alreadyBlockedTaskIds = new Set(existingBlocks.map((b) => b.taskId))
  const workingBlocks: TimeBlock[] = existingBlocks.filter((b) => b.date === targetDate)
  let totalScheduledForDay = workingBlocks.reduce((sum, b) => sum + b.durationMinutes, 0)

  // Inject recurring breaks as virtual occupied intervals so tasks never cross lunch/breaks
  if (workPreferences) {
    for (const brk of workPreferences.breaks) {
      workingBlocks.push({
        id: `virtual-break-${brk.id}`,
        taskId: `__break_${brk.id}`,
        date: targetDate,
        startMinutes: brk.startMinutes,
        durationMinutes: Math.max(5, brk.endMinutes - brk.startMinutes),
      })
    }
  }

  const windowStart = daySchedule ? daySchedule.startMinutes : 7 * 60
  const windowEnd = daySchedule ? daySchedule.endMinutes : 22 * 60
  const effectiveEarliest =
    targetDate === todayStr ? Math.max(windowStart, nowMinutes) : windowStart

  const findSlotInWindow = (duration: number): number | null => {
    const sorted = workingBlocks
      .map((b) => ({
        start: Math.max(0, b.startMinutes - (b.id.startsWith('virtual-break-') ? 0 : buffer)),
        end: b.startMinutes + b.durationMinutes + (b.id.startsWith('virtual-break-') ? 0 : buffer),
      }))
      .sort((a, b) => a.start - b.start)

    let cursor = Math.ceil(effectiveEarliest / 5) * 5
    while (cursor + duration <= windowEnd) {
      const conflict = sorted.find((iv) => cursor < iv.end && cursor + duration > iv.start)
      if (!conflict) return cursor
      cursor = Math.ceil(conflict.end / 5) * 5
    }
    return null
  }

  const suggestions: SchedulingSuggestion[] = []

  const eligible = candidateTasks
    .filter((t) => !t.completed && !alreadyBlockedTaskIds.has(t.id))
    .filter((t) => !t.date || t.date >= targetDate || t.date < todayStr)
    .sort((a, b) => getPriorityRank(b.priority) - getPriorityRank(a.priority))

  for (const task of eligible) {
    if (suggestions.length >= maxSuggestions) break
    const rawEst = estimates[task.id]
    const duration = Math.max(
      minBlock,
      typeof rawEst === 'number' && rawEst >= 5 && rawEst <= 240
        ? Math.round(rawEst)
        : effectiveDefault
    )

    if (maxDaily !== null && totalScheduledForDay + duration > maxDaily) continue

    const startMinutes = workPreferences
      ? findSlotInWindow(duration)
      : findNextFreeSlot(
          workingBlocks,
          targetDate,
          duration,
          targetDate === todayStr ? nowMinutes : undefined
        )
    if (startMinutes === null) continue

    const reasonParts: string[] = []
    if (task.priority === 'high') reasonParts.push('High priority')
    else if (task.date && task.date < todayStr) reasonParts.push('Overdue')
    reasonParts.push(
      typeof rawEst === 'number' && rawEst > 0 ? `Est. ${duration}m` : `Default ${duration}m`
    )

    suggestions.push({
      taskId: task.id,
      taskTitle: task.title,
      date: targetDate,
      startMinutes,
      durationMinutes: duration,
      reason: reasonParts.join(' · '),
    })

    totalScheduledForDay += duration
    // Reserve slot virtually so subsequent suggestions never overlap
    workingBlocks.push({
      id: `suggested-${task.id}`,
      taskId: task.id,
      date: targetDate,
      startMinutes,
      durationMinutes: duration,
    })
  }

  return suggestions
}

/**
 * Validates a suggestion immediately before committing to prevent stale/overlapping blocks.
 */
export function validateSchedulingSuggestion(
  suggestion: SchedulingSuggestion,
  existingBlocks: TimeBlock[],
  tasksById: Map<string, Task>
): { ok: true } | { ok: false; reason: string } {
  const task = tasksById.get(suggestion.taskId)
  if (!task || task.completed) {
    return { ok: false, reason: 'Task is already completed or unavailable.' }
  }
  const hasDuplicate = existingBlocks.some(
    (b) => b.taskId === suggestion.taskId && b.date === suggestion.date
  )
  if (hasDuplicate) {
    return { ok: false, reason: 'Task already has a time block on this day.' }
  }
  const sEnd = suggestion.startMinutes + suggestion.durationMinutes
  const overlaps = existingBlocks.some(
    (b) =>
      b.date === suggestion.date &&
      suggestion.startMinutes < b.startMinutes + b.durationMinutes &&
      sEnd > b.startMinutes
  )
  if (overlaps) {
    return { ok: false, reason: 'Time slot now overlaps an existing commitment.' }
  }
  return { ok: true }
}

export interface WeeklyWorkloadDay {
  date: string
  taskCount: number
  completedCount: number
  blockedMinutes: number
  estimatedUnblockedMinutes: number
  totalMinutes: number
  capacityMinutes: number | null
  isOverloaded: boolean
  isWorkingDay: boolean
  availableMinutes: number | null
}

export interface WeeklyWorkloadSummary {
  days: WeeklyWorkloadDay[]
  overloadedDays: string[]
  lighterAlternativeDays: string[]
  totalTasks: number
  completedTasks: number
}

export function computeWeeklyWorkload(
  anchorDateStr: string,
  allTasks: Task[],
  timeBlocks: TimeBlock[],
  estimates: TaskEstimateMap,
  dailyCapacityMinutes: number | null,
  todayStr: string,
  workPreferences?: WorkPreferences
): WeeklyWorkloadSummary {
  const weekDays = getWeekDayStrings(anchorDateStr, 1)
  const seen = new Set<string>()
  const dedupedTasks = allTasks.filter((t) => {
    if (seen.has(t.id)) return false
    seen.add(t.id)
    return true
  })

  const days: WeeklyWorkloadDay[] = weekDays.map((date) => {
    const dayTasks = dedupedTasks.filter((t) => t.date === date)
    const dayBlocks = timeBlocks.filter((b) => b.date === date)
    const blockedTaskIds = new Set(dayBlocks.map((b) => b.taskId))
    const blockedMinutes = dayBlocks.reduce((sum, b) => sum + b.durationMinutes, 0)

    let estimatedUnblockedMinutes = 0
    for (const t of dayTasks) {
      if (t.completed || blockedTaskIds.has(t.id)) continue
      const est = estimates[t.id]
      if (typeof est === 'number' && est > 0) estimatedUnblockedMinutes += est
    }

    const totalMinutes = blockedMinutes + estimatedUnblockedMinutes
    const daySched = workPreferences ? getDayScheduleForDate(workPreferences, date) : null
    const isWorkingDay = daySched ? daySched.enabled : true
    const availableMinutes = workPreferences ? getAvailableWorkingMinutes(workPreferences, date) : null
    const effectiveCap = dailyCapacityMinutes ?? (workPreferences?.maxDailyWorkloadMinutes ?? null)
    const isOverloaded = effectiveCap !== null && totalMinutes > effectiveCap

    return {
      date,
      taskCount: dayTasks.length,
      completedCount: dayTasks.filter((t) => t.completed).length,
      blockedMinutes,
      estimatedUnblockedMinutes,
      totalMinutes,
      capacityMinutes: effectiveCap,
      isOverloaded,
      isWorkingDay,
      availableMinutes,
    }
  })

  const overloadedDays = days.filter((d) => d.isOverloaded).map((d) => d.date)
  const lighterAlternativeDays = days
    .filter(
      (d) =>
        d.date >= todayStr &&
        d.isWorkingDay &&
        !d.isOverloaded &&
        (d.capacityMinutes === null || d.totalMinutes < d.capacityMinutes)
    )
    .sort((a, b) => a.totalMinutes - b.totalMinutes)
    .map((d) => d.date)

  return {
    days,
    overloadedDays,
    lighterAlternativeDays,
    totalTasks: days.reduce((s, d) => s + d.taskCount, 0),
    completedTasks: days.reduce((s, d) => s + d.completedCount, 0),
  }
}

export interface PlanningInsight {
  id: string
  message: string
}

/**
 * Generates strictly data-backed weekly planning observations.
 * Never fabricates scores, percentages, or claims when insufficient data exists.
 */
export function computePlanningInsights(
  workload: WeeklyWorkloadSummary,
  unscheduledHighPriorityCount: number
): PlanningInsight[] {
  const insights: PlanningInsight[] = []

  if (workload.overloadedDays.length > 0) {
    const label = workload.overloadedDays.length === 1 ? 'day exceeds' : 'days exceed'
    insights.push({
      id: 'overloaded-days',
      message: `${workload.overloadedDays.length} ${label} your configured daily capacity (${workload.overloadedDays.join(', ')}).`,
    })
  }

  if (unscheduledHighPriorityCount > 0) {
    const noun = unscheduledHighPriorityCount === 1 ? 'task remains' : 'tasks remain'
    insights.push({
      id: 'unscheduled-high-priority',
      message: `${unscheduledHighPriorityCount} high-priority ${noun} unscheduled. Use suggestions below to block time.`,
    })
  }

  const bestDay = workload.days
    .filter((d) => d.completedCount > 0)
    .sort((a, b) => b.completedCount - a.completedCount)[0]
  if (bestDay && workload.completedTasks > 0) {
    insights.push({
      id: 'strongest-day',
      message: `Most completions this week occurred on ${bestDay.date} (${bestDay.completedCount} completed).`,
    })
  }

  if (insights.length === 0 && workload.totalTasks === 0) {
    insights.push({
      id: 'no-data',
      message: 'No tasks scheduled this week yet. Add tasks or estimates to unlock workload observations.',
    })
  }

  return insights.slice(0, 3)
}
