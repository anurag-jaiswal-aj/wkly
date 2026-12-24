import { Task } from '@/types'
import { formatFocusedDuration } from './statsUtils'

export type TaskEstimateMap = Record<string, number>

export type TimeBudgetStatus =
  | 'capacity_not_set'
  | 'estimates_incomplete'
  | 'within_capacity'
  | 'over_capacity'

export interface TimeBudgetSummary {
  plannedTaskCount: number
  estimatedMinutes: number
  unestimatedCount: number
  capacityMinutes: number | null
  remainingMinutes: number | null
  status: TimeBudgetStatus
}

export function formatMinutes(minutes: number): string {
  return formatFocusedDuration(Math.max(0, Math.round(minutes)) * 60)
}

export function getTaskEstimatesStorageKey(userId: string | null | undefined): string {
  return `wkly_task_estimates_${userId || 'anon'}`
}

export function getDailyCapacityStorageKey(
  userId: string | null | undefined,
  todayStr: string
): string {
  return `wkly_daily_capacity_${userId || 'anon'}_${todayStr}`
}

export function loadTaskEstimates(
  storage: Pick<Storage, 'getItem'> | null | undefined,
  storageKey: string
): TaskEstimateMap {
  if (!storage || !storageKey) return {}
  try {
    const raw = storage.getItem(storageKey)
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    const result: TaskEstimateMap = {}
    for (const [taskId, val] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof taskId === 'string' && taskId.length > 0 && typeof val === 'number' && Number.isFinite(val) && val > 0) {
        result[taskId] = Math.round(val)
      }
    }
    return result
  } catch {
    return {}
  }
}

export function saveTaskEstimates(
  storage: Pick<Storage, 'setItem'> | null | undefined,
  storageKey: string,
  estimates: TaskEstimateMap
): void {
  if (!storage || !storageKey) return
  try {
    storage.setItem(storageKey, JSON.stringify(estimates))
  } catch {
    // Ignore storage quota or security errors
  }
}

export function setTaskEstimate(
  estimates: TaskEstimateMap,
  taskId: string,
  minutes: number | null
): TaskEstimateMap {
  if (!taskId) return estimates
  const next = { ...estimates }
  if (minutes === null || !Number.isFinite(minutes) || minutes <= 0) {
    delete next[taskId]
  } else {
    next[taskId] = Math.round(minutes)
  }
  return next
}

export function loadDailyCapacity(
  storage: Pick<Storage, 'getItem'> | null | undefined,
  storageKey: string
): number | null {
  if (!storage || !storageKey) return null
  try {
    const raw = storage.getItem(storageKey)
    if (!raw) return null
    const parsed = Number(raw)
    if (!Number.isFinite(parsed) || parsed <= 0) return null
    return Math.round(parsed)
  } catch {
    return null
  }
}

export function buildAllDailyCapacitiesSnapshot(
  storage: Pick<Storage, 'length' | 'key' | 'getItem'> | null | undefined,
  userId: string | undefined,
  todayStr: string,
  dailyCapacityMinutes: number | null
): Record<string, number | null> {
  const allCapacities: Record<string, number | null> = { [todayStr]: dailyCapacityMinutes }
  if (storage && userId) {
    const prefix = `wkly_daily_capacity_${userId}_`
    for (let i = 0; i < storage.length; i += 1) {
      const k = storage.key(i)
      if (k && k.startsWith(prefix)) {
        const d = k.slice(prefix.length)
        if (d !== todayStr) {
          allCapacities[d] = loadDailyCapacity(storage, k)
        }
      }
    }
  }
  return allCapacities
}

export function saveDailyCapacity(
  storage: Pick<Storage, 'setItem' | 'removeItem'> | null | undefined,
  storageKey: string,
  minutes: number | null
): void {
  if (!storage || !storageKey) return
  try {
    if (minutes === null || !Number.isFinite(minutes) || minutes <= 0) {
      storage.removeItem(storageKey)
    } else {
      storage.setItem(storageKey, String(Math.round(minutes)))
    }
  } catch {
    // Ignore storage quota or security errors
  }
}

export function computeTimeBudget(
  myPlanTasks: Task[],
  estimates: TaskEstimateMap,
  capacityMinutes: number | null
): TimeBudgetSummary {
  let plannedTaskCount = 0
  let estimatedMinutes = 0
  let unestimatedCount = 0

  for (const task of myPlanTasks) {
    if (task.completed) continue
    plannedTaskCount += 1
    const est = estimates[task.id]
    if (typeof est === 'number' && Number.isFinite(est) && est > 0) {
      estimatedMinutes += est
    } else {
      unestimatedCount += 1
    }
  }

  const normalizedCapacity =
    capacityMinutes !== null && Number.isFinite(capacityMinutes) && capacityMinutes > 0
      ? Math.round(capacityMinutes)
      : null

  const remainingMinutes =
    normalizedCapacity !== null ? normalizedCapacity - estimatedMinutes : null

  let status: TimeBudgetStatus
  if (normalizedCapacity === null) {
    status = 'capacity_not_set'
  } else if (estimatedMinutes > normalizedCapacity) {
    status = 'over_capacity'
  } else if (unestimatedCount > 0) {
    status = 'estimates_incomplete'
  } else {
    status = 'within_capacity'
  }

  return {
    plannedTaskCount,
    estimatedMinutes,
    unestimatedCount,
    capacityMinutes: normalizedCapacity,
    remainingMinutes,
    status,
  }
}
