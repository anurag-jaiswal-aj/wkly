import { addDays, format, parseISO } from 'date-fns'
import type { Task } from '@/types'
import type { TimeBlock } from './timeBlocks'
import type { TaskEstimateMap } from './timeBudget'
import type { FocusSessionRecord } from './focusTimer'
import type { HabitsRoutinesState } from './habitsAndRoutines'
import { computeWeeklyHabitInsights } from './habitsAndRoutines'
import type { ProjectsGoalsState } from './projectsAndGoals'
import { getBlockedTaskIds, getUpcomingMilestones } from './projectsAndGoals'
import { getDayScheduleForDate, type WorkPreferences } from './workPreferences'
import { computeWeeklyWorkload } from './smartPlanner'

export type ObservationStrength = 'strong' | 'moderate' | 'limited'

export interface ProductivityObservation {
  id: string
  category: 'workload' | 'priority' | 'focus' | 'habit' | 'routine' | 'carry_forward' | 'completion'
  title: string
  explanation: string
  evidence: string
  dateRange: string
  strength: ObservationStrength
  actionLabel?: string
  actionRoute?: string
}

export interface RecommendedNextAction {
  id: string
  title: string
  reason: string
  actionLabel: string
  route: string
  taskId?: string
  kind: 'routine' | 'overdue_high' | 'scheduled_block' | 'milestone' | 'unscheduled_high'
}

export interface PlannedVsActualSummary {
  scheduledMinutes: number
  estimatedUnblockedMinutes: number
  recordedFocusMinutes: number
  completedPlannedCount: number
  unfinishedPlannedCount: number
  completedUnscheduledCount: number
  dataLimitation: string
}

export interface CarryForwardSuggestion {
  taskId: string
  title: string
  originalDate: string
  priority: Task['priority']
  suggestedDate: string
  reason: string
  projectId: string | null
}

export type ActivityEventType = 'task' | 'focus' | 'habit' | 'routine' | 'milestone'

export interface ActivityEvent {
  id: string
  type: ActivityEventType
  date: string // YYYY-MM-DD
  timestamp: string // ISO string
  title: string
  detail: string
  route: string
}

export interface IntelligenceInput {
  tasks: Task[]
  overdueTasks: Task[]
  timeBlocks: TimeBlock[]
  estimates: TaskEstimateMap
  focusHistory: FocusSessionRecord[]
  habitsRoutines: HabitsRoutinesState
  projectsGoals: ProjectsGoalsState
  workPreferences?: WorkPreferences
  dailyCapacityMinutes: number | null
  weekStartStr: string
  todayStr: string
}

function deduplicateById(tasks: Task[]): Task[] {
  const seen = new Set<string>()
  const out: Task[] = []
  for (const t of tasks) {
    if (!seen.has(t.id)) {
      seen.add(t.id)
      out.push(t)
    }
  }
  return out
}

function findNextWorkingDate(fromDateStr: string, workPreferences?: WorkPreferences): string {
  const base = parseISO(`${fromDateStr}T00:00:00`)
  for (let offset = 0; offset < 14; offset++) {
    const candidate = format(addDays(base, offset), 'yyyy-MM-dd')
    if (!workPreferences) return candidate
    if (getDayScheduleForDate(workPreferences, candidate)?.enabled) {
      return candidate
    }
  }
  return fromDateStr
}

export function computePlannedVsActual(
  tasks: Task[],
  timeBlocks: TimeBlock[],
  estimates: TaskEstimateMap,
  focusHistory: FocusSessionRecord[],
  targetDates: string[]
): PlannedVsActualSummary {
  const dateSet = new Set(targetDates)
  const relevantBlocks = timeBlocks.filter((b) => dateSet.has(b.date))
  const blockedTaskIds = new Set(relevantBlocks.map((b) => b.taskId))
  const scheduledMinutes = relevantBlocks.reduce((sum, b) => sum + b.durationMinutes, 0)

  const uniqueTasks = deduplicateById(tasks).filter((t) => t.date && dateSet.has(t.date))
  let estimatedUnblockedMinutes = 0
  let completedPlannedCount = 0
  let unfinishedPlannedCount = 0
  let completedUnscheduledCount = 0

  for (const t of uniqueTasks) {
    const isBlocked = blockedTaskIds.has(t.id)
    if (isBlocked) {
      if (t.completed) completedPlannedCount++
      else unfinishedPlannedCount++
    } else {
      if (t.completed) {
        completedUnscheduledCount++
      } else {
        const est = estimates[t.id]
        if (typeof est === 'number' && est > 0) estimatedUnblockedMinutes += est
      }
    }
  }

  const focusSeconds = focusHistory
    .filter((rec) => dateSet.has(rec.date) && rec.durationSeconds > 0)
    .reduce((sum, rec) => sum + rec.durationSeconds, 0)
  const recordedFocusMinutes = Math.round(focusSeconds / 60)

  const dataLimitation =
    recordedFocusMinutes === 0
      ? 'No Focus Mode sessions recorded in this period. Recorded focus does not measure work done outside Focus Mode.'
      : 'Recorded focus reflects Focus Mode sessions only and may differ from total task effort.'

  return {
    scheduledMinutes,
    estimatedUnblockedMinutes,
    recordedFocusMinutes,
    completedPlannedCount,
    unfinishedPlannedCount,
    completedUnscheduledCount,
    dataLimitation,
  }
}

export function computeProductivityObservations(input: IntelligenceInput): ProductivityObservation[] {
  const {
    tasks,
    overdueTasks,
    timeBlocks,
    estimates,
    focusHistory,
    habitsRoutines,
    weekStartStr,
    todayStr,
    dailyCapacityMinutes,
    workPreferences,
  } = input

  const observations: ProductivityObservation[] = []
  const seenIds = new Set<string>()
  const addObs = (obs: ProductivityObservation) => {
    if (seenIds.has(obs.id)) return
    seenIds.add(obs.id)
    observations.push(obs)
  }

  const uniqueTasks = deduplicateById(tasks)
  const weekEndStr = format(addDays(parseISO(`${weekStartStr}T00:00:00`), 6), 'yyyy-MM-dd')
  const dateRange = `${weekStartStr} – ${weekEndStr}`

  const workload = computeWeeklyWorkload(
    weekStartStr,
    uniqueTasks,
    timeBlocks,
    estimates,
    dailyCapacityMinutes,
    todayStr,
    workPreferences
  )

  if (workload.overloadedDays.length > 0) {
    addObs({
      id: 'workload-overloaded-days',
      category: 'workload',
      title: 'Planned workload exceeds capacity',
      explanation: `${workload.overloadedDays.length} ${workload.overloadedDays.length === 1 ? 'day exceeds' : 'days exceed'} your daily capacity limit.`,
      evidence: `Overloaded: ${workload.overloadedDays.join(', ')}`,
      dateRange,
      strength: workload.overloadedDays.length >= 2 ? 'strong' : 'moderate',
      actionLabel: 'Open Planner',
      actionRoute: '/planner',
    })
  }

  const blockedIds = new Set(timeBlocks.map((b) => b.taskId))
  const unscheduledHigh = uniqueTasks.filter(
    (t) => !t.completed && t.priority === 'high' && !blockedIds.has(t.id)
  )
  if (unscheduledHigh.length > 0) {
    addObs({
      id: 'priority-unscheduled-high',
      category: 'priority',
      title: 'High-priority tasks remain unscheduled',
      explanation: `${unscheduledHigh.length} open high-priority ${unscheduledHigh.length === 1 ? 'task has' : 'tasks have'} no time block yet.`,
      evidence: `${unscheduledHigh.length} unscheduled`,
      dateRange,
      strength: unscheduledHigh.length >= 3 ? 'strong' : 'moderate',
      actionLabel: 'Review in Insights',
      actionRoute: '/insights',
    })
  }

  const activeOverdue = deduplicateById(overdueTasks).filter(
    (t) => !t.completed && Boolean(t.date) && t.date < todayStr
  )
  if (activeOverdue.length > 0) {
    addObs({
      id: 'carry-forward-overdue',
      category: 'carry_forward',
      title: 'Unfinished tasks from previous days',
      explanation: `${activeOverdue.length} open ${activeOverdue.length === 1 ? 'task is' : 'tasks are'} past due and may need rescheduling.`,
      evidence: `${activeOverdue.length} overdue`,
      dateRange: `Before ${todayStr}`,
      strength: activeOverdue.length >= 3 ? 'strong' : 'moderate',
      actionLabel: 'Open Home',
      actionRoute: '/home',
    })
  }

  const weekStartDate = parseISO(`${weekStartStr}T00:00:00`)
  const weekDates = new Set<string>()
  for (let i = 0; i < 7; i++) {
    weekDates.add(format(addDays(weekStartDate, i), 'yyyy-MM-dd'))
  }
  const weekFocus = focusHistory.filter((s) => weekDates.has(s.date) && s.durationSeconds > 0)
  if (weekFocus.length >= 2) {
    const totalMins = Math.round(weekFocus.reduce((s, r) => s + r.durationSeconds, 0) / 60)
    const activeDays = new Set(weekFocus.map((s) => s.date)).size
    addObs({
      id: 'focus-consistency',
      category: 'focus',
      title: 'Consistent Focus Mode activity',
      explanation: `You logged ${totalMins} minutes of Focus Mode across ${activeDays} ${activeDays === 1 ? 'day' : 'days'} this week.`,
      evidence: `${weekFocus.length} sessions · ${totalMins}m`,
      dateRange,
      strength: activeDays >= 3 ? 'strong' : 'moderate',
      actionLabel: 'Open Focus Mode',
      actionRoute: '/focus',
    })
  }

  const bestDay = workload.days
    .filter((d) => d.completedCount > 0)
    .sort((a, b) => b.completedCount - a.completedCount)[0]
  if (bestDay && workload.completedTasks >= 2) {
    addObs({
      id: 'completion-strongest-day',
      category: 'completion',
      title: 'Strongest completion day',
      explanation: `Most completed tasks this week were finished on ${bestDay.date}.`,
      evidence: `${bestDay.completedCount} completed`,
      dateRange,
      strength: bestDay.completedCount >= 3 ? 'strong' : 'limited',
    })
  }

  const habitSummary = computeWeeklyHabitInsights(habitsRoutines, weekStartStr, todayStr)
  if (habitSummary.weeklyScheduledCount > 0 && habitSummary.weeklyCompletionRate !== null) {
    addObs({
      id: 'habit-weekly-consistency',
      category: 'habit',
      title: 'Weekly habit consistency',
      explanation: `Completed ${habitSummary.weeklyCompletedCount} of ${habitSummary.weeklyScheduledCount} scheduled habit periods this week.`,
      evidence: `${habitSummary.weeklyCompletionRate}%`,
      dateRange,
      strength: habitSummary.weeklyScheduledCount >= 5 ? 'strong' : 'limited',
      actionLabel: 'Open Routines',
      actionRoute: '/routines',
    })
  }

  if (habitSummary.weeklyRoutineSessions > 0) {
    addObs({
      id: 'routine-weekly-sessions',
      category: 'routine',
      title: 'Routine participation',
      explanation: `Completed ${habitSummary.weeklyRoutineSessions} routine ${habitSummary.weeklyRoutineSessions === 1 ? 'session' : 'sessions'} this week.`,
      evidence: `${habitSummary.weeklyRoutineSessions} completed`,
      dateRange,
      strength: habitSummary.weeklyRoutineSessions >= 3 ? 'strong' : 'limited',
      actionLabel: 'Open Routines',
      actionRoute: '/routines',
    })
  }

  return observations
}

export function computeRecommendedNextAction(input: {
  todayTasks: Task[]
  overdueTasks: Task[]
  timeBlocks: TimeBlock[]
  habitsRoutines: HabitsRoutinesState
  projectsGoals: ProjectsGoalsState
  todayStr: string
}): RecommendedNextAction | null {
  const { todayTasks, overdueTasks, timeBlocks, habitsRoutines, projectsGoals, todayStr } = input
  const blockedIdsByDep = getBlockedTaskIds(projectsGoals, [...todayTasks, ...overdueTasks])

  // 1. Continue an unfinished routine session
  const inProgressSession = habitsRoutines.sessions.find((s) => s.status === 'in_progress')
  if (inProgressSession) {
    const routine = habitsRoutines.routines.find((r) => r.id === inProgressSession.routineId)
    if (routine) {
      return {
        id: `next-routine-${inProgressSession.id}`,
        title: `Continue "${routine.name}"`,
        reason: `You have an in-progress routine session with ${inProgressSession.completedStepIds.length}/${routine.steps.length} steps completed.`,
        actionLabel: 'Resume Routine',
        route: '/routines',
        kind: 'routine',
      }
    }
  }

  // 2. High-priority overdue task
  const overdueHigh = overdueTasks.find(
    (t) => !t.completed && t.priority === 'high' && Boolean(t.date) && t.date < todayStr && !blockedIdsByDep.has(t.id)
  )
  if (overdueHigh) {
    return {
      id: `next-overdue-${overdueHigh.id}`,
      title: overdueHigh.title,
      reason: `High-priority task originally scheduled for ${overdueHigh.date}.`,
      actionLabel: 'Focus Now',
      route: '/focus',
      taskId: overdueHigh.id,
      kind: 'overdue_high',
    }
  }

  // 3. First scheduled block for today
  const todayBlocks = timeBlocks
    .filter((b) => b.date === todayStr)
    .sort((a, b) => a.startMinutes - b.startMinutes)
  const firstOpenBlock = todayBlocks.find((b) => {
    const t = todayTasks.find((task) => task.id === b.taskId)
    return t && !t.completed
  })
  if (firstOpenBlock) {
    const task = todayTasks.find((t) => t.id === firstOpenBlock.taskId)!
    const hh = String(Math.floor(firstOpenBlock.startMinutes / 60)).padStart(2, '0')
    const mm = String(firstOpenBlock.startMinutes % 60).padStart(2, '0')
    return {
      id: `next-block-${firstOpenBlock.id}`,
      title: task.title,
      reason: `Scheduled on today's timeline at ${hh}:${mm} (${firstOpenBlock.durationMinutes}m).`,
      actionLabel: 'Start Focus',
      route: '/focus',
      taskId: task.id,
      kind: 'scheduled_block',
    }
  }

  // 4. Approaching milestone within 7 days
  const upcoming = getUpcomingMilestones(projectsGoals, todayStr, 7)
  if (upcoming.length > 0) {
    const nextMs = upcoming[0]
    return {
      id: `next-milestone-${nextMs.milestone.id}`,
      title: nextMs.milestone.title,
      reason: `Upcoming milestone in "${nextMs.projectName}" due ${nextMs.milestone.targetDate}.`,
      actionLabel: 'Open Projects',
      route: '/projects',
      kind: 'milestone',
    }
  }

  // 5. Unscheduled high-priority task today
  const blockedIds = new Set(todayBlocks.map((b) => b.taskId))
  const unscheduledHigh = todayTasks.find(
    (t) => !t.completed && t.priority === 'high' && !blockedIds.has(t.id) && !blockedIdsByDep.has(t.id)
  )
  if (unscheduledHigh) {
    return {
      id: `next-unsched-${unscheduledHigh.id}`,
      title: unscheduledHigh.title,
      reason: 'High-priority task due today with no time block yet.',
      actionLabel: 'Focus Now',
      route: '/focus',
      taskId: unscheduledHigh.id,
      kind: 'unscheduled_high',
    }
  }

  return null
}

export function computeCarryForwardSuggestions(
  overdueTasks: Task[],
  projectsGoals: ProjectsGoalsState,
  todayStr: string,
  workPreferences?: WorkPreferences
): CarryForwardSuggestion[] {
  const suggestedDate = findNextWorkingDate(todayStr, workPreferences)
  const seen = new Set<string>()
  const out: CarryForwardSuggestion[] = []
  for (const t of overdueTasks) {
    if (seen.has(t.id) || t.completed || !t.date || t.date >= todayStr) continue
    seen.add(t.id)
    out.push({
      taskId: t.id,
      title: t.title,
      originalDate: t.date,
      priority: t.priority,
      suggestedDate,
      reason:
        suggestedDate === todayStr
          ? `Unfinished from ${t.date}. Today is an enabled working day.`
          : `Unfinished from ${t.date}. Next enabled working day is ${suggestedDate}.`,
      projectId: projectsGoals.taskProjectMap[t.id] ?? null,
    })
  }
  return out
}

export function buildUnifiedActivityTimeline(input: {
  tasks: Task[]
  focusHistory: FocusSessionRecord[]
  habitsRoutines: HabitsRoutinesState
  projectsGoals: ProjectsGoalsState
}): ActivityEvent[] {
  const events: ActivityEvent[] = []
  const seenTaskIds = new Set<string>()

  for (const t of input.tasks) {
    if (!t.completed || seenTaskIds.has(t.id)) continue
    seenTaskIds.add(t.id)
    const date = t.date || ''
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue
    events.push({
      id: `act-task-${t.id}`,
      type: 'task',
      date,
      timestamp: `${date}T12:00:00.000Z`,
      title: t.title,
      detail: 'Completed task',
      route: '/planner',
    })
  }

  for (const rec of input.focusHistory) {
    if (rec.durationSeconds <= 0) continue
    const durationLabel =
      rec.durationSeconds < 60
        ? `${rec.durationSeconds}s`
        : `${Math.round(rec.durationSeconds / 60)}m`
    const linkedTask = rec.taskId
      ? input.tasks.find((t) => t.id === rec.taskId)
      : undefined
    events.push({
      id: `act-focus-${rec.id}`,
      type: 'focus',
      date: rec.date,
      timestamp: new Date(rec.completedAtMs).toISOString(),
      title: `Focus session (${durationLabel})`,
      detail: rec.taskId
        ? linkedTask
          ? `Task: ${linkedTask.title}`
          : 'Linked task (unavailable)'
        : 'Unlinked session',
      route: '/focus',
    })
  }

  const habitById = new Map(input.habitsRoutines.habits.map((h) => [h.id, h]))
  for (const rec of input.habitsRoutines.records) {
    if (rec.status !== 'completed') continue
    const habit = habitById.get(rec.habitId)
    if (!habit) continue
    events.push({
      id: `act-habit-${rec.id}`,
      type: 'habit',
      date: rec.date,
      timestamp: rec.completedAt,
      title: habit.name,
      detail: `Completed habit · ${habit.category}`,
      route: '/routines',
    })
  }

  const routineById = new Map(input.habitsRoutines.routines.map((r) => [r.id, r]))
  for (const sess of input.habitsRoutines.sessions) {
    if (sess.status !== 'completed') continue
    const rt = routineById.get(sess.routineId)
    events.push({
      id: `act-routine-${sess.id}`,
      type: 'routine',
      date: sess.date,
      timestamp: sess.completedAt || sess.startedAt,
      title: rt?.name ?? 'Routine',
      detail: `Completed routine · ${sess.completedStepIds.length} steps`,
      route: '/routines',
    })
  }

  for (const project of input.projectsGoals.projects) {
    for (const ms of project.milestones) {
      if (!ms.completed) continue
      const date = ms.targetDate || ms.createdAt.slice(0, 10)
      events.push({
        id: `act-ms-${ms.id}`,
        type: 'milestone',
        date,
        timestamp: ms.createdAt,
        title: ms.title,
        detail: `Completed milestone · ${project.name}`,
        route: '/projects',
      })
    }
  }

  return events.sort((a, b) => {
    if (a.date !== b.date) return b.date.localeCompare(a.date)
    return b.timestamp.localeCompare(a.timestamp)
  })
}
