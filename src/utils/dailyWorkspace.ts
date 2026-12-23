import type { Task } from '@/types'
import { getPriorityRank } from './priorityUtils'
import { findNextFreeSlot, stepCalendarDate, type TimeBlock } from './timeBlocks'
import type { TaskEstimateMap } from './timeBudget'
import type { FocusSessionRecord } from './focusTimer'
import {
  getBlockedTaskIds,
  type ProjectsGoalsState,
} from './projectsAndGoals'
import {
  getHabitStatusForDate,
  isHabitScheduledOnDate,
  isRoutineScheduledOnDate,
  type HabitsRoutinesState,
  type Habit,
  type Routine,
} from './habitsAndRoutines'
import {
  getAvailableWorkingMinutes,
  getDayScheduleForDate,
  type WorkPreferences,
} from './workPreferences'
import { computeSmartDailyCapacity, type SmartDailyCapacity } from './smartPlanner'

export interface DailyPriorityItem {
  task: Task
  reasons: string[]
  estimatedMinutes: number | null
  scheduledBlock: TimeBlock | null
  projectName: string | null
}

export interface DailyScheduleGap {
  startMinutes: number
  endMinutes: number
  durationMinutes: number
}

export interface DailyEndOfDayReview {
  dateStr: string
  completedTasks: Task[]
  unfinishedTasks: Task[]
  focusSessionCount: number
  focusMinutes: number
  habitsCompleted: number
  habitsTotal: number
  routinesCompleted: number
  routinesTotal: number
  scheduledMinutes: number
  summaryText: string
}

export interface DailyWorkspaceSummary {
  dateStr: string
  isToday: boolean
  prevDateStr: string
  nextDateStr: string
  totalTasks: number
  completedCount: number
  remainingCount: number
  completionPercent: number
  overdueCount: number
  capacity: SmartDailyCapacity
  overloadAdvice: string | null
  priorities: DailyPriorityItem[]
  blockedTasks: Task[]
  unscheduledTasks: Array<{ task: Task; nextFreeSlotStart: number | null }>
  dayBlocks: Array<{ block: TimeBlock; task: Task | null }>
  scheduleGaps: DailyScheduleGap[]
  workStartMinutes: number | null
  workEndMinutes: number | null
  isWorkingDay: boolean
  breakMinutes: number
  habitsToday: Array<{ habit: Habit; completed: boolean }>
  routinesToday: Array<{ routine: Routine; completed: boolean }>
  review: DailyEndOfDayReview
}

/**
 * Pure, deterministic builder for the M171 Daily Productivity Workspace.
 * Reuses existing task, time-block, work-preference, dependency, and habit/routine engines.
 */
export function buildDailyWorkspaceSummary(params: {
  dateStr: string
  todayStr: string
  tasks: Task[]
  overdueTasks: Task[]
  timeBlocks: TimeBlock[]
  estimates: TaskEstimateMap
  focusHistory: FocusSessionRecord[]
  projectsGoals: ProjectsGoalsState
  habitsRoutines: HabitsRoutinesState
  workPreferences?: WorkPreferences
  dailyCapacityMinutes?: number | null
}): DailyWorkspaceSummary {
  const {
    dateStr,
    todayStr,
    tasks,
    overdueTasks,
    timeBlocks,
    estimates,
    focusHistory,
    projectsGoals,
    habitsRoutines,
    workPreferences,
    dailyCapacityMinutes = null,
  } = params

  const prevDateStr = stepCalendarDate(dateStr, -1)
  const nextDateStr = stepCalendarDate(dateStr, 1)
  const isToday = dateStr === todayStr

  // Deduplicate tasks by ID
  const taskMap = new Map<string, Task>()
  for (const t of tasks) {
    if (!taskMap.has(t.id)) taskMap.set(t.id, t)
  }
  const allUniqueTasks = Array.from(taskMap.values())
  const dayTasks = allUniqueTasks.filter((t) => t.date === dateStr)
  const completedCount = dayTasks.filter((t) => t.completed).length
  const remainingCount = dayTasks.filter((t) => !t.completed).length
  const totalTasks = dayTasks.length
  const completionPercent = totalTasks > 0 ? Math.round((completedCount / totalTasks) * 100) : 0

  const overdueCount = overdueTasks.filter((t) => !t.completed && t.date < todayStr).length

  const effectiveCapacity =
    dailyCapacityMinutes ??
    workPreferences?.maxDailyWorkloadMinutes ??
    (workPreferences ? getAvailableWorkingMinutes(workPreferences, dateStr) : null)

  const capacity = computeSmartDailyCapacity(
    dayTasks,
    timeBlocks,
    estimates,
    focusHistory,
    dateStr,
    effectiveCapacity
  )

  let overloadAdvice: string | null = null
  if (capacity.isOverloaded && capacity.capacityMinutes !== null) {
    overloadAdvice =
      'Planned work exceeds your daily capacity. Consider deferring lower-priority unscheduled tasks or trimming non-essential blocks.'
  }

  const dayBlocksRaw = timeBlocks
    .filter((b) => b.date === dateStr)
    .sort((a, b) => a.startMinutes - b.startMinutes)
  const blockByTaskId = new Map(dayBlocksRaw.map((b) => [b.taskId, b]))

  const blockedIds = getBlockedTaskIds(projectsGoals, allUniqueTasks)
  const projectById = new Map(projectsGoals.projects.map((p) => [p.id, p]))

  const openDayTasks = dayTasks.filter((t) => !t.completed)
  const blockedTasks = openDayTasks.filter((t) => blockedIds.has(t.id))
  const executableOpenTasks = openDayTasks.filter((t) => !blockedIds.has(t.id))

  const priorities: DailyPriorityItem[] = executableOpenTasks
    .map((task) => {
      const reasons: string[] = []
      if (task.priority === 'high') reasons.push('High priority')
      const block = blockByTaskId.get(task.id) ?? null
      if (block) reasons.push('Scheduled today')
      const projectId = projectsGoals.taskProjectMap[task.id]
      const projectName = projectId ? projectById.get(projectId)?.name ?? null : null
      if (projectName) reasons.push(projectName)
      const est = estimates[task.id] ?? null
      if (est) reasons.push(`${est}m est`)
      return {
        task,
        reasons,
        estimatedMinutes: est,
        scheduledBlock: block,
        projectName,
      }
    })
    .sort((a, b) => {
      const pDiff = getPriorityRank(b.task.priority) - getPriorityRank(a.task.priority)
      if (pDiff !== 0) return pDiff
      if (a.scheduledBlock && !b.scheduledBlock) return -1
      if (!a.scheduledBlock && b.scheduledBlock) return 1
      if (a.scheduledBlock && b.scheduledBlock) {
        return a.scheduledBlock.startMinutes - b.scheduledBlock.startMinutes
      }
      return a.task.title.localeCompare(b.task.title)
    })

  const unscheduledTasks = executableOpenTasks
    .filter((t) => !blockByTaskId.has(t.id) && !t.reminder_time)
    .map((task) => ({
      task,
      nextFreeSlotStart: findNextFreeSlot(
        timeBlocks,
        dateStr,
        estimates[task.id] ?? 30
      ),
    }))

  const daySchedule = workPreferences ? getDayScheduleForDate(workPreferences, dateStr) : null
  const isWorkingDay = daySchedule ? daySchedule.enabled : true
  const workStartMinutes = daySchedule && daySchedule.enabled ? daySchedule.startMinutes : null
  const workEndMinutes = daySchedule && daySchedule.enabled ? daySchedule.endMinutes : null
  const breakMinutes = 0

  // Compute free gaps inside working hours
  const scheduleGaps: DailyScheduleGap[] = []
  if (workStartMinutes !== null && workEndMinutes !== null && workEndMinutes > workStartMinutes) {
    let cursor = workStartMinutes
    for (const block of dayBlocksRaw) {
      if (block.startMinutes > cursor) {
        const gapEnd = Math.min(block.startMinutes, workEndMinutes)
        if (gapEnd - cursor >= 15) {
          scheduleGaps.push({
            startMinutes: cursor,
            endMinutes: gapEnd,
            durationMinutes: gapEnd - cursor,
          })
        }
      }
      cursor = Math.max(cursor, block.startMinutes + block.durationMinutes)
    }
    if (workEndMinutes > cursor && workEndMinutes - cursor >= 15) {
      scheduleGaps.push({
        startMinutes: cursor,
        endMinutes: workEndMinutes,
        durationMinutes: workEndMinutes - cursor,
      })
    }
  }

  const dayBlocks = dayBlocksRaw.map((block) => ({
    block,
    task: taskMap.get(block.taskId) ?? null,
  }))

  const habitsToday = habitsRoutines.habits
    .filter((h) => isHabitScheduledOnDate(h, dateStr))
    .map((habit) => ({
      habit,
      completed:
        getHabitStatusForDate(habitsRoutines.records, habit.id, dateStr, todayStr, true) ===
        'completed',
    }))

  const routinesToday = habitsRoutines.routines
    .filter((r) => isRoutineScheduledOnDate(r, dateStr))
    .map((routine) => ({
      routine,
      completed: habitsRoutines.sessions.some(
        (s) => s.routineId === routine.id && s.date === dateStr && s.completedAt !== null
      ),
    }))

  const dayFocusSessions = focusHistory.filter((s) => s.date === dateStr && s.durationSeconds > 0)
  const focusMinutes = Math.round(
    dayFocusSessions.reduce((sum, s) => sum + s.durationSeconds, 0) / 60
  )

  const habitsCompleted = habitsToday.filter((h) => h.completed).length
  const routinesCompleted = routinesToday.filter((r) => r.completed).length
  const completedTasks = dayTasks.filter((t) => t.completed)
  const unfinishedTasks = dayTasks.filter((t) => !t.completed)

  const availNote =
    workPreferences && getAvailableWorkingMinutes(workPreferences, dateStr) === 0
      ? 'Non-working day.'
      : ''

  const summaryText =
    totalTasks === 0 && dayFocusSessions.length === 0
      ? `No tasks or focus sessions logged for ${dateStr}. ${availNote}`.trim()
      : `${completedCount} of ${totalTasks} tasks completed, ${focusMinutes}m focused across ${dayFocusSessions.length} session${dayFocusSessions.length === 1 ? '' : 's'}.`

  return {
    dateStr,
    isToday,
    prevDateStr,
    nextDateStr,
    totalTasks,
    completedCount,
    remainingCount,
    completionPercent,
    overdueCount,
    capacity,
    overloadAdvice,
    priorities,
    blockedTasks,
    unscheduledTasks,
    dayBlocks,
    scheduleGaps,
    workStartMinutes,
    workEndMinutes,
    isWorkingDay,
    breakMinutes,
    habitsToday,
    routinesToday,
    review: {
      dateStr,
      completedTasks,
      unfinishedTasks,
      focusSessionCount: dayFocusSessions.length,
      focusMinutes,
      habitsCompleted,
      habitsTotal: habitsToday.length,
      routinesCompleted,
      routinesTotal: routinesToday.length,
      scheduledMinutes: dayBlocksRaw.reduce((sum, b) => sum + b.durationMinutes, 0),
      summaryText,
    },
  }
}

export interface AutoScheduleProposal {
  task: Task
  startMinutes: number
  durationMinutes: number
  reason: string
}

export interface AutoSchedulePlan {
  proposals: AutoScheduleProposal[]
  unschedulable: Task[]
  totalProposedMinutes: number
}

/**
 * Deterministically proposes non-overlapping time blocks for unscheduled tasks
 * without mutating existing blocks.
 */
export function buildAutoSchedulePlan(params: {
  unscheduledTasks: Array<{ task: Task }>
  timeBlocks: TimeBlock[]
  dateStr: string
  estimates: TaskEstimateMap
  limit?: number
}): AutoSchedulePlan {
  const { unscheduledTasks, timeBlocks, dateStr, estimates, limit = 4 } = params
  const simulatedBlocks: TimeBlock[] = [...timeBlocks]
  const proposals: AutoScheduleProposal[] = []
  const unschedulable: Task[] = []
  let totalProposedMinutes = 0

  for (const { task } of unscheduledTasks.slice(0, limit)) {
    const durationMinutes = estimates[task.id] ?? 30
    const slot = findNextFreeSlot(simulatedBlocks, dateStr, durationMinutes)
    if (slot === null) {
      unschedulable.push(task)
      continue
    }
    const reason =
      task.priority === 'high'
        ? 'High-priority task placed in next open slot'
        : 'Placed in next available work slot'
    proposals.push({ task, startMinutes: slot, durationMinutes, reason })
    totalProposedMinutes += durationMinutes
    simulatedBlocks.push({
      id: `sim_${task.id}`,
      taskId: task.id,
      date: dateStr,
      startMinutes: slot,
      durationMinutes,
    })
  }

  return { proposals, unschedulable, totalProposedMinutes }
}

export interface ScheduleRecoveryProposal {
  task: Task
  originalDate: string
  targetDate: string
  startMinutes: number
  durationMinutes: number
  reason: string
}

export interface ScheduleRecoveryPlan {
  proposals: ScheduleRecoveryProposal[]
  unschedulable: Task[]
}

/**
 * Identifies incomplete tasks with past/missed time blocks and proposes
 * replacement slots on todayStr or nextDateStr without modifying completed work.
 */
export function buildScheduleRecoveryPlan(params: {
  tasks: Task[]
  timeBlocks: TimeBlock[]
  todayStr: string
  estimates: TaskEstimateMap
  limit?: number
}): ScheduleRecoveryPlan {
  const { tasks, timeBlocks, todayStr, estimates, limit = 4 } = params
  const nextDateStr = stepCalendarDate(todayStr, 1)
  const taskById = new Map(tasks.map((t) => [t.id, t]))
  const simulatedBlocks: TimeBlock[] = [...timeBlocks]
  const seenTaskIds = new Set<string>()
  const proposals: ScheduleRecoveryProposal[] = []
  const unschedulable: Task[] = []

  const missedBlocks = timeBlocks
    .filter((b) => b.date < todayStr)
    .sort((a, b) => a.date.localeCompare(b.date) || a.startMinutes - b.startMinutes)

  for (const block of missedBlocks) {
    if (proposals.length >= limit) break
    const task = taskById.get(block.taskId)
    if (!task || task.completed || seenTaskIds.has(task.id)) continue
    // Skip if already scheduled on todayStr or later
    if (timeBlocks.some((b) => b.taskId === task.id && b.date >= todayStr)) continue
    seenTaskIds.add(task.id)

    const durationMinutes = estimates[task.id] ?? block.durationMinutes ?? 30
    const todaySlot = findNextFreeSlot(simulatedBlocks, todayStr, durationMinutes)
    if (todaySlot !== null) {
      proposals.push({
        task,
        originalDate: block.date,
        targetDate: todayStr,
        startMinutes: todaySlot,
        durationMinutes,
        reason: `Missed block on ${block.date} -> next open slot today`,
      })
      simulatedBlocks.push({
        id: `rec_${task.id}`,
        taskId: task.id,
        date: todayStr,
        startMinutes: todaySlot,
        durationMinutes,
      })
      continue
    }

    const tomorrowSlot = findNextFreeSlot(simulatedBlocks, nextDateStr, durationMinutes)
    if (tomorrowSlot !== null) {
      proposals.push({
        task,
        originalDate: block.date,
        targetDate: nextDateStr,
        startMinutes: tomorrowSlot,
        durationMinutes,
        reason: `Missed block on ${block.date}; today full -> next open slot tomorrow`,
      })
      simulatedBlocks.push({
        id: `rec_${task.id}`,
        taskId: task.id,
        date: nextDateStr,
        startMinutes: tomorrowSlot,
        durationMinutes,
      })
      continue
    }

    unschedulable.push(task)
  }

  return { proposals, unschedulable }
}
