import { format, addDays } from 'date-fns'
import { Task } from '@/types'
import { FocusSessionRecord } from './focusTimer'
import { formatFocusedDuration } from './statsUtils'
import { TaskEstimateMap } from './timeBudget'

export type EstimateAccuracyStatus =
  | 'insufficient_data'
  | 'reasonable'
  | 'too_low'
  | 'too_high'

export interface EstimateAccuracyOptions {
  minSessions?: number
  toleranceRatio?: number
}

export interface TaskEstimateAccuracy {
  taskId: string
  taskTitle: string
  currentEstimateMinutes: number
  totalActualSeconds: number
  totalActualMinutes: number
  sessionCount: number
  activeDaysCount: number
  avgSessionSeconds: number
  medianSessionSeconds: number
  differenceMinutes: number
  deviationPercent: number
  status: EstimateAccuracyStatus
  suggestedMinutes: number | null
}

export interface DailyExecutionSummary {
  dateStr: string
  totalFocusedSeconds: number
  sessionCount: number
  distinctTaskCount: number
  estimatedMinutesForFocusedTasks: number
  actualMinutesForFocusedTasks: number
}

export interface WeeklyExecutionSummary {
  weekStartStr: string
  weekEndStr: string
  totalFocusedSeconds: number
  activeDaysCount: number
  avgDailyFocusedSeconds: number
  sessionCount: number
  distinctTaskCount: number
  topDeviations: TaskEstimateAccuracy[]
}

export interface PlanningInsight {
  id: string
  text: string
}

export type DismissedCalibrationMap = Record<string, number>

const DEFAULT_MIN_SESSIONS = 2
const DEFAULT_TOLERANCE_RATIO = 0.15

function deduplicateValidSessions(records: FocusSessionRecord[]): FocusSessionRecord[] {
  const seen = new Set<string>()
  const valid: FocusSessionRecord[] = []
  for (const r of records) {
    if (
      !r ||
      typeof r !== 'object' ||
      typeof r.id !== 'string' ||
      !r.id ||
      typeof r.date !== 'string' ||
      !r.date ||
      typeof r.durationSeconds !== 'number' ||
      !Number.isFinite(r.durationSeconds) ||
      r.durationSeconds <= 0 ||
      (r.taskId !== null && typeof r.taskId !== 'string')
    ) {
      continue
    }
    if (seen.has(r.id)) continue
    seen.add(r.id)
    valid.push(r)
  }
  return valid
}

function computeMedian(values: number[]): number {
  if (values.length === 0) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid]
}

function roundToPracticalMinutes(minutes: number): number {
  if (minutes <= 0) return 1
  if (minutes < 15) return Math.max(1, Math.round(minutes))
  return Math.max(5, Math.round(minutes / 5) * 5)
}

/**
 * Computes task-level estimate accuracy and an outlier-resistant suggested estimate
 * using median session duration * sessionCount.
 */
export function computeTaskEstimateAccuracy(
  taskId: string,
  taskTitle: string,
  currentEstimateMinutes: number | null | undefined,
  records: FocusSessionRecord[],
  options: EstimateAccuracyOptions = {}
): TaskEstimateAccuracy | null {
  if (typeof currentEstimateMinutes !== 'number' || !Number.isFinite(currentEstimateMinutes) || currentEstimateMinutes <= 0) {
    return null
  }

  const minSessions = options.minSessions ?? DEFAULT_MIN_SESSIONS
  const toleranceRatio = options.toleranceRatio ?? DEFAULT_TOLERANCE_RATIO

  const taskSessions = deduplicateValidSessions(records).filter((r) => r.taskId === taskId)
  const sessionCount = taskSessions.length
  const totalActualSeconds = taskSessions.reduce((sum, r) => sum + r.durationSeconds, 0)
  const totalActualMinutes = Math.round(totalActualSeconds / 60)
  const activeDays = new Set(taskSessions.map((r) => r.date))
  const avgSessionSeconds = sessionCount > 0 ? Math.round(totalActualSeconds / sessionCount) : 0
  const medianSessionSeconds = Math.round(computeMedian(taskSessions.map((r) => r.durationSeconds)))

  const differenceMinutes = totalActualMinutes - currentEstimateMinutes
  const estimateSeconds = currentEstimateMinutes * 60
  const rawRatio = estimateSeconds > 0 ? totalActualSeconds / estimateSeconds : 1
  const deviationPercent = Math.round((rawRatio - 1) * 100)

  if (sessionCount < minSessions || totalActualSeconds <= 0) {
    return {
      taskId,
      taskTitle,
      currentEstimateMinutes,
      totalActualSeconds,
      totalActualMinutes,
      sessionCount,
      activeDaysCount: activeDays.size,
      avgSessionSeconds,
      medianSessionSeconds,
      differenceMinutes,
      deviationPercent,
      status: 'insufficient_data',
      suggestedMinutes: null,
    }
  }

  let status: EstimateAccuracyStatus = 'reasonable'
  if (rawRatio > 1 + toleranceRatio) {
    status = 'too_low'
  } else if (rawRatio < 1 - toleranceRatio) {
    status = 'too_high'
  }

  let suggestedMinutes: number | null = null
  if (status === 'too_low' || status === 'too_high') {
    const outlierResistantMinutes = (medianSessionSeconds * sessionCount) / 60
    const rounded = roundToPracticalMinutes(outlierResistantMinutes)
    if (rounded !== currentEstimateMinutes) {
      suggestedMinutes = rounded
    }
  }

  return {
    taskId,
    taskTitle,
    currentEstimateMinutes,
    totalActualSeconds,
    totalActualMinutes,
    sessionCount,
    activeDaysCount: activeDays.size,
    avgSessionSeconds,
    medianSessionSeconds,
    differenceMinutes,
    deviationPercent,
    status,
    suggestedMinutes,
  }
}

/**
 * Computes estimate accuracy for all estimated tasks (preserving deleted-task references safely).
 */
export function computeAllTaskEstimateAccuracies(
  tasks: Pick<Task, 'id' | 'title'>[],
  estimates: TaskEstimateMap,
  records: FocusSessionRecord[],
  options: EstimateAccuracyOptions = {}
): TaskEstimateAccuracy[] {
  const titleById = new Map<string, string>()
  for (const t of tasks) {
    titleById.set(t.id, t.title)
  }

  const results: TaskEstimateAccuracy[] = []
  for (const [taskId, est] of Object.entries(estimates)) {
    const title = titleById.get(taskId) ?? 'Deleted task'
    const accuracy = computeTaskEstimateAccuracy(taskId, title, est, records, options)
    if (accuracy) {
      results.push(accuracy)
    }
  }

  return results.sort((a, b) => Math.abs(b.deviationPercent) - Math.abs(a.deviationPercent))
}

export function computeDailyExecutionSummary(
  records: FocusSessionRecord[],
  dateStr: string,
  estimates: TaskEstimateMap = {}
): DailyExecutionSummary {
  const valid = deduplicateValidSessions(records).filter((r) => r.date === dateStr)
  let totalFocusedSeconds = 0
  const taskSeconds: Record<string, number> = {}

  for (const r of valid) {
    totalFocusedSeconds += r.durationSeconds
    if (r.taskId) {
      taskSeconds[r.taskId] = (taskSeconds[r.taskId] ?? 0) + r.durationSeconds
    }
  }

  let estimatedMinutesForFocusedTasks = 0
  let actualSecondsForEstimated = 0
  for (const [taskId, sec] of Object.entries(taskSeconds)) {
    const est = estimates[taskId]
    if (typeof est === 'number' && est > 0) {
      estimatedMinutesForFocusedTasks += est
      actualSecondsForEstimated += sec
    }
  }

  return {
    dateStr,
    totalFocusedSeconds,
    sessionCount: valid.length,
    distinctTaskCount: Object.keys(taskSeconds).length,
    estimatedMinutesForFocusedTasks,
    actualMinutesForFocusedTasks: Math.round(actualSecondsForEstimated / 60),
  }
}

export function computeWeeklyExecutionSummary(
  tasks: Pick<Task, 'id' | 'title'>[],
  records: FocusSessionRecord[],
  weekStart: Date,
  estimates: TaskEstimateMap = {},
  options: EstimateAccuracyOptions = {}
): WeeklyExecutionSummary {
  const weekDays = new Set<string>()
  for (let i = 0; i < 7; i++) {
    weekDays.add(format(addDays(weekStart, i), 'yyyy-MM-dd'))
  }
  const weekStartStr = format(weekStart, 'yyyy-MM-dd')
  const weekEndStr = format(addDays(weekStart, 6), 'yyyy-MM-dd')

  const weekRecords = deduplicateValidSessions(records).filter((r) => weekDays.has(r.date))
  let totalFocusedSeconds = 0
  const activeDays = new Set<string>()
  const distinctTasks = new Set<string>()

  for (const r of weekRecords) {
    totalFocusedSeconds += r.durationSeconds
    activeDays.add(r.date)
    if (r.taskId) distinctTasks.add(r.taskId)
  }

  const activeDaysCount = activeDays.size
  const avgDailyFocusedSeconds =
    activeDaysCount > 0 ? Math.round(totalFocusedSeconds / activeDaysCount) : 0

  const accuracies = computeAllTaskEstimateAccuracies(tasks, estimates, weekRecords, options).filter(
    (a) => a.status === 'too_low' || a.status === 'too_high'
  )

  return {
    weekStartStr,
    weekEndStr,
    totalFocusedSeconds,
    activeDaysCount,
    avgDailyFocusedSeconds,
    sessionCount: weekRecords.length,
    distinctTaskCount: distinctTasks.size,
    topDeviations: accuracies.slice(0, 3),
  }
}

export function generatePlanningInsights(
  daily: DailyExecutionSummary,
  weekly: WeeklyExecutionSummary,
  accuracies: TaskEstimateAccuracy[]
): PlanningInsight[] {
  const insights: PlanningInsight[] = []

  if (daily.sessionCount > 0) {
    insights.push({
      id: 'daily-sessions',
      text: `You completed ${daily.sessionCount} focus ${daily.sessionCount === 1 ? 'session' : 'sessions'} today (${formatFocusedDuration(daily.totalFocusedSeconds)}).`,
    })
  }

  if (weekly.totalFocusedSeconds > 0) {
    insights.push({
      id: 'weekly-total',
      text: `Your recorded focus time this week is ${formatFocusedDuration(weekly.totalFocusedSeconds)} across ${weekly.activeDaysCount} active ${weekly.activeDaysCount === 1 ? 'day' : 'days'}.`,
    })
  }

  const actionable = accuracies.find(
    (a) => (a.status === 'too_low' || a.status === 'too_high') && a.suggestedMinutes !== null
  )
  if (actionable) {
    const direction = actionable.status === 'too_low' ? 'lower' : 'higher'
    insights.push({
      id: `calibration-${actionable.taskId}`,
      text: `Your estimate for "${actionable.taskTitle}" was ${direction} than recorded actual time across ${actionable.sessionCount} sessions.`,
    })
  } else if (accuracies.some((a) => a.status === 'insufficient_data' && a.sessionCount > 0)) {
    insights.push({
      id: 'insufficient-data',
      text: 'Some estimated tasks have insufficient session history for an estimate recommendation.',
    })
  }

  return insights
}

export function getDismissedCalibrationKey(userId?: string | null): string {
  return `wkly_dismissed_calibrations_${userId || 'anon'}`
}

export function loadDismissedCalibrations(
  storage: Pick<Storage, 'getItem'> | null | undefined,
  key: string
): DismissedCalibrationMap {
  if (!storage) return {}
  try {
    const raw = storage.getItem(key)
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    const result: DismissedCalibrationMap = {}
    for (const [taskId, count] of Object.entries(parsed)) {
      if (taskId.length > 0 && typeof count === 'number' && Number.isFinite(count) && count > 0) {
        result[taskId] = Math.round(count)
      }
    }
    return result
  } catch {
    return {}
  }
}

export function saveDismissedCalibrations(
  storage: Pick<Storage, 'setItem'> | null | undefined,
  key: string,
  map: DismissedCalibrationMap
): void {
  if (!storage) return
  try {
    storage.setItem(key, JSON.stringify(map))
  } catch {
    // Ignore storage quota errors
  }
}
