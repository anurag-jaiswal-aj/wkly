import { parseISO } from 'date-fns'

export type PlannerViewMode = 'week' | 'month' | 'day'

export interface PlannerViewPrefs {
  viewMode: PlannerViewMode
  weekStart: Date
}

export function readPlannerViewPrefs(
  storage: Pick<Storage, 'getItem'> | null | undefined,
  viewStorageKey: string,
  dateStorageKey: string,
  fallbackDate: Date = new Date()
): PlannerViewPrefs {
  let viewMode: PlannerViewMode = 'week'
  let weekStart: Date = fallbackDate

  if (!storage) {
    return { viewMode, weekStart }
  }

  try {
    const savedView = storage.getItem(viewStorageKey)
    if (savedView === 'week' || savedView === 'month' || savedView === 'day') {
      viewMode = savedView
    }
  } catch {
    // Ignore storage failures
  }

  try {
    const savedDate = storage.getItem(dateStorageKey)
    if (savedDate) {
      const parsed = parseISO(savedDate)
      if (!isNaN(parsed.getTime())) {
        weekStart = parsed
      }
    }
  } catch {
    // Ignore storage failures
  }

  return { viewMode, weekStart }
}
