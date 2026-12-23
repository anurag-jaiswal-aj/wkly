import { addDays, addMonths, format, parseISO, startOfMonth, startOfWeek, endOfMonth, endOfWeek } from 'date-fns'
import type { Task } from '@/types'
import { formatReminderLocalHHMM } from './reminderUtils'
import type { TimeBlock } from './timeBlocks'
import type { TaskEstimateMap } from './timeBudget'
import type { HabitsRoutinesState } from './habitsAndRoutines'
import {
  getHabitStatusForDate,
  getRoutineEstimatedMinutes,
  isHabitScheduledOnDate,
  isRoutineScheduledOnDate,
} from './habitsAndRoutines'
import type { ProjectsGoalsState } from './projectsAndGoals'
import { getAvailableWorkingMinutes, getDayScheduleForDate, type WorkPreferences } from './workPreferences'

export type CalendarViewMode = 'day' | 'week' | 'month'
export type CalendarEventType = 'task' | 'time_block' | 'habit' | 'routine' | 'milestone'

export interface CalendarFilters {
  tasks: boolean
  timeBlocks: boolean
  habits: boolean
  routines: boolean
  milestones: boolean
  completed: boolean
  overdue: boolean
  projectId: string | null
}

export const DEFAULT_CALENDAR_FILTERS: CalendarFilters = {
  tasks: true,
  timeBlocks: true,
  habits: true,
  routines: true,
  milestones: true,
  completed: true,
  overdue: true,
  projectId: null,
}

export interface CalendarEvent {
  id: string
  type: CalendarEventType
  date: string // YYYY-MM-DD
  title: string
  subtitle: string
  startMinutes: number | null // minutes since midnight
  durationMinutes: number | null
  completed: boolean
  overdue: boolean
  priority?: Task['priority']
  projectId?: string | null
  taskId?: string
  timeBlockId?: string
  habitId?: string
  routineId?: string
  route: string
}

export interface CalendarDaySummary {
  date: string
  isWorkingDay: boolean
  availableMinutes: number | null
  capacityMinutes: number | null
  plannedMinutes: number
  isOverloaded: boolean
  counts: Record<CalendarEventType, number>
}

export interface UnifiedCalendarInput {
  tasks: Task[]
  timeBlocks: TimeBlock[]
  estimates: TaskEstimateMap
  habitsRoutines: HabitsRoutinesState
  projectsGoals: ProjectsGoalsState
  workPreferences?: WorkPreferences
  dailyCapacityMinutes: number | null
  todayStr: string
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

function parseTimeToMinutes(time: string | null | undefined): number | null {
  if (!time || !/^\d{2}:\d{2}$/.test(time)) return null
  const [hh, mm] = time.split(':').map(Number)
  if (!Number.isFinite(hh) || !Number.isFinite(mm) || hh < 0 || hh > 23 || mm < 0 || mm > 59) return null
  return hh * 60 + mm
}

export function formatMinutesClock(minutes: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(minutes)))
  const h = Math.floor(clamped / 60)
  const m = clamped % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

export function getCalendarDateRange(anchorDateStr: string, view: CalendarViewMode): {
  startDateStr: string
  endDateStr: string
  dates: string[]
} {
  const safeAnchor = DATE_RE.test(anchorDateStr) ? anchorDateStr : format(new Date(), 'yyyy-MM-dd')
  const anchor = parseISO(`${safeAnchor}T00:00:00`)

  let start: Date
  let end: Date
  if (view === 'day') {
    start = anchor
    end = anchor
  } else if (view === 'week') {
    start = startOfWeek(anchor, { weekStartsOn: 1 })
    end = addDays(start, 6)
  } else {
    start = startOfWeek(startOfMonth(anchor), { weekStartsOn: 1 })
    end = endOfWeek(endOfMonth(anchor), { weekStartsOn: 1 })
  }

  const dates: string[] = []
  let cursor = start
  while (cursor <= end && dates.length < 45) {
    dates.push(format(cursor, 'yyyy-MM-dd'))
    cursor = addDays(cursor, 1)
  }

  return {
    startDateStr: dates[0],
    endDateStr: dates[dates.length - 1],
    dates,
  }
}

export function stepCalendarPeriod(
  anchorDateStr: string,
  view: CalendarViewMode,
  direction: -1 | 1
): string {
  const safeAnchor = DATE_RE.test(anchorDateStr) ? anchorDateStr : format(new Date(), 'yyyy-MM-dd')
  const anchor = parseISO(`${safeAnchor}T00:00:00`)
  if (view === 'day') return format(addDays(anchor, direction), 'yyyy-MM-dd')
  if (view === 'week') return format(addDays(anchor, direction * 7), 'yyyy-MM-dd')
  return format(addMonths(anchor, direction), 'yyyy-MM-dd')
}

export function buildCalendarEvents(
  input: UnifiedCalendarInput,
  dates: string[],
  filters: CalendarFilters = DEFAULT_CALENDAR_FILTERS
): CalendarEvent[] {
  const dateSet = new Set(dates)
  const events: CalendarEvent[] = []
  const seenTaskIds = new Set<string>()
  const uniqueTasks: Task[] = []
  const taskById = new Map<string, Task>()

  for (const t of input.tasks) {
    if (!seenTaskIds.has(t.id)) {
      seenTaskIds.add(t.id)
      uniqueTasks.push(t)
      taskById.set(t.id, t)
    }
  }

  const timeBlockedTaskIds = new Set<string>()
  for (const blk of input.timeBlocks) {
    if (dateSet.has(blk.date)) {
      timeBlockedTaskIds.add(blk.taskId)
    }
  }

  // 1. Time blocks
  if (filters.timeBlocks) {
    for (const blk of input.timeBlocks) {
      if (!dateSet.has(blk.date)) continue
      const linked = taskById.get(blk.taskId)
      const projectId = input.projectsGoals.taskProjectMap[blk.taskId] ?? null
      if (filters.projectId && projectId !== filters.projectId) continue
      const completed = Boolean(linked?.completed)
      if (completed && !filters.completed) continue
      events.push({
        id: `cal-blk-${blk.id}`,
        type: 'time_block',
        date: blk.date,
        title: linked?.title ?? 'Scheduled block',
        subtitle: `${formatMinutesClock(blk.startMinutes)}–${formatMinutesClock(blk.startMinutes + blk.durationMinutes)} (${blk.durationMinutes}m)`,
        startMinutes: blk.startMinutes,
        durationMinutes: blk.durationMinutes,
        completed,
        overdue: false,
        projectId,
        taskId: blk.taskId,
        timeBlockId: blk.id,
        route: '/planner',
      })
    }
  }

  // 2. Tasks
  if (filters.tasks) {
    for (const t of uniqueTasks) {
      if (!t.date || !dateSet.has(t.date)) continue
      if (timeBlockedTaskIds.has(t.id)) continue
      const projectId = input.projectsGoals.taskProjectMap[t.id] ?? null
      if (filters.projectId && projectId !== filters.projectId) continue
      const overdue = !t.completed && t.date < input.todayStr
      if (t.completed && !filters.completed) continue
      if (overdue && !filters.overdue) continue
      const est = input.estimates[t.id]
      const reminderHHMM =
        t.reminder_time && t.reminder_enabled !== false
          ? formatReminderLocalHHMM(t.reminder_time)
          : undefined
      const startMinutes = reminderHHMM ? parseTimeToMinutes(reminderHHMM) : null
      events.push({
        id: `cal-task-${t.id}`,
        type: 'task',
        date: t.date,
        title: t.title,
        subtitle: overdue
          ? `Overdue task${reminderHHMM ? ` · ${reminderHHMM}` : ''}${est ? ` · ~${est}m` : ''}`
          : t.completed
            ? 'Completed task'
            : `Task${reminderHHMM ? ` · ${reminderHHMM}` : ''}${t.priority ? ` · ${t.priority}` : ''}${est ? ` · ~${est}m` : ''}`,
        startMinutes,
        durationMinutes: typeof est === 'number' && est > 0 ? est : null,
        completed: t.completed,
        overdue,
        priority: t.priority,
        projectId,
        taskId: t.id,
        route: '/planner',
      })
    }
  }

  // 3. Habits
  if (filters.habits && !filters.projectId) {
    for (const dateStr of dates) {
      for (const h of input.habitsRoutines.habits) {
        if (!isHabitScheduledOnDate(h, dateStr)) continue
        const status = getHabitStatusForDate(input.habitsRoutines.records, h.id, dateStr, input.todayStr, true)
        const completed = status === 'completed'
        if (completed && !filters.completed) continue
        events.push({
          id: `cal-hab-${h.id}-${dateStr}`,
          type: 'habit',
          date: dateStr,
          title: h.name,
          subtitle: `Habit · ${status}${h.preferredTime ? ` · ${h.preferredTime}` : ''}`,
          startMinutes: parseTimeToMinutes(h.preferredTime),
          durationMinutes: h.estimatedDurationMinutes,
          completed,
          overdue: status === 'missed',
          habitId: h.id,
          route: '/routines',
        })
      }
    }
  }

  // 4. Routines
  if (filters.routines && !filters.projectId) {
    for (const dateStr of dates) {
      for (const rt of input.habitsRoutines.routines) {
        if (!isRoutineScheduledOnDate(rt, dateStr)) continue
        const session = input.habitsRoutines.sessions.find(
          (s) => s.routineId === rt.id && s.date === dateStr
        )
        const completed = session?.status === 'completed'
        if (completed && !filters.completed) continue
        const dur = getRoutineEstimatedMinutes(rt)
        events.push({
          id: `cal-rtn-${rt.id}-${dateStr}`,
          type: 'routine',
          date: dateStr,
          title: rt.name,
          subtitle: `Routine · ${rt.steps.length} steps${dur > 0 ? ` · ~${dur}m` : ''}${rt.preferredTime ? ` · ${rt.preferredTime}` : ''}`,
          startMinutes: parseTimeToMinutes(rt.preferredTime),
          durationMinutes: dur > 0 ? dur : null,
          completed,
          overdue: false,
          routineId: rt.id,
          route: '/routines',
        })
      }
    }
  }

  // 5. Project milestones
  if (filters.milestones) {
    for (const proj of input.projectsGoals.projects) {
      if (filters.projectId && proj.id !== filters.projectId) continue
      for (const ms of proj.milestones) {
        if (!ms.targetDate || !dateSet.has(ms.targetDate)) continue
        if (ms.completed && !filters.completed) continue
        const overdue = !ms.completed && ms.targetDate < input.todayStr
        if (overdue && !filters.overdue) continue
        events.push({
          id: `cal-ms-${ms.id}`,
          type: 'milestone',
          date: ms.targetDate,
          title: ms.title,
          subtitle: `Milestone · ${proj.name}`,
          startMinutes: null,
          durationMinutes: null,
          completed: ms.completed,
          overdue,
          projectId: proj.id,
          route: '/projects',
        })
      }
    }
  }

  return events.sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date)
    const am = a.startMinutes ?? 24 * 60
    const bm = b.startMinutes ?? 24 * 60
    if (am !== bm) return am - bm
    return a.title.localeCompare(b.title)
  })
}

export function buildCalendarDaySummaries(
  input: UnifiedCalendarInput,
  dates: string[],
  events: CalendarEvent[]
): Map<string, CalendarDaySummary> {
  const byDate = new Map<string, CalendarDaySummary>()
  const blockedIdsByDate = new Map<string, Set<string>>()

  for (const date of dates) {
    const sched = input.workPreferences ? getDayScheduleForDate(input.workPreferences, date) : null
    const isWorkingDay = sched ? sched.enabled : true
    const availableMinutes = input.workPreferences ? getAvailableWorkingMinutes(input.workPreferences, date) : null
    const capacityMinutes = input.dailyCapacityMinutes ?? input.workPreferences?.maxDailyWorkloadMinutes ?? availableMinutes
    byDate.set(date, {
      date,
      isWorkingDay,
      availableMinutes,
      capacityMinutes,
      plannedMinutes: 0,
      isOverloaded: false,
      counts: { task: 0, time_block: 0, habit: 0, routine: 0, milestone: 0 },
    })
    blockedIdsByDate.set(date, new Set())
  }

  for (const ev of events) {
    const summary = byDate.get(ev.date)
    if (!summary) continue
    summary.counts[ev.type] += 1
    if (ev.type === 'time_block' && ev.durationMinutes) {
      summary.plannedMinutes += ev.durationMinutes
      if (ev.taskId) blockedIdsByDate.get(ev.date)?.add(ev.taskId)
    }
  }

  // Add unblocked open task estimates without double-counting scheduled blocks
  const seen = new Set<string>()
  for (const t of input.tasks) {
    if (seen.has(t.id) || t.completed || !t.date) continue
    seen.add(t.id)
    const summary = byDate.get(t.date)
    if (!summary) continue
    if (blockedIdsByDate.get(t.date)?.has(t.id)) continue
    const est = input.estimates[t.id]
    if (typeof est === 'number' && est > 0) summary.plannedMinutes += est
  }

  for (const summary of byDate.values()) {
    summary.isOverloaded = summary.capacityMinutes !== null && summary.plannedMinutes > summary.capacityMinutes
  }

  return byDate
}

export interface TimeBlockPlacementValidationInput {
  date: string
  startMinutes: number
  durationMinutes: number
  existingBlocks: TimeBlock[]
  excludeBlockId?: string
  workPreferences?: WorkPreferences
}

export function validateCalendarTimeBlockPlacement(
  input: TimeBlockPlacementValidationInput
): { ok: true } | { ok: false; reason: string } {
  const { date, startMinutes, durationMinutes, existingBlocks, excludeBlockId, workPreferences } = input

  if (!DATE_RE.test(date)) {
    return { ok: false, reason: 'Invalid calendar date.' }
  }
  if (!Number.isFinite(startMinutes) || startMinutes < 0 || startMinutes > 1439) {
    return { ok: false, reason: 'Start time must be between 00:00 and 23:59.' }
  }
  const minDuration = workPreferences?.minBlockMinutes ?? 5
  if (!Number.isFinite(durationMinutes) || durationMinutes < minDuration || durationMinutes > 480) {
    return { ok: false, reason: `Duration must be between ${minDuration} and 480 minutes.` }
  }
  const endMinutes = startMinutes + durationMinutes
  if (endMinutes > 1440) {
    return { ok: false, reason: 'Time block cannot extend past midnight.' }
  }

  if (workPreferences) {
    const sched = getDayScheduleForDate(workPreferences, date)
    if (sched && !sched.enabled) {
      return { ok: false, reason: `${date} is marked as a non-working day in Work Preferences.` }
    }
    if (sched && (startMinutes < sched.startMinutes || endMinutes > sched.endMinutes)) {
      return {
        ok: false,
        reason: `Outside working hours (${formatMinutesClock(sched.startMinutes)}–${formatMinutesClock(sched.endMinutes)}).`,
      }
    }
    for (const brk of workPreferences.breaks) {
      if (startMinutes < brk.endMinutes && endMinutes > brk.startMinutes) {
        return {
          ok: false,
          reason: `Overlaps break "${brk.label}" (${formatMinutesClock(brk.startMinutes)}–${formatMinutesClock(brk.endMinutes)}).`,
        }
      }
    }
  }

  const overlapping = existingBlocks.find(
    (b) =>
      b.id !== excludeBlockId &&
      b.date === date &&
      startMinutes < b.startMinutes + b.durationMinutes &&
      endMinutes > b.startMinutes
  )
  if (overlapping) {
    return {
      ok: false,
      reason: `Overlaps an existing time block (${formatMinutesClock(overlapping.startMinutes)}–${formatMinutesClock(overlapping.startMinutes + overlapping.durationMinutes)}).`,
    }
  }

  return { ok: true }
}
