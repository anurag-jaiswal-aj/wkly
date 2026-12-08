import { format, startOfWeek, endOfWeek } from 'date-fns'

/**
 * Returns true if the primary planner query already covers `targetDate`
 * without search filtering.
 */
export function doesRangeCoverDate(
  startDate: string,
  endDate: string,
  targetDate: string,
  searchQuery?: string
): boolean {
  if (searchQuery && searchQuery.trim().length > 0) return false
  return targetDate >= startDate && targetDate <= endDate
}

/**
 * Returns true if the primary planner query already covers the full Monday-Sunday
 * week containing `referenceDate` without search filtering.
 */
export function doesRangeCoverWeek(
  startDate: string,
  endDate: string,
  referenceDate: Date,
  searchQuery?: string
): boolean {
  if (searchQuery && searchQuery.trim().length > 0) return false
  const weekStartStr = format(startOfWeek(referenceDate, { weekStartsOn: 1 }), 'yyyy-MM-dd')
  const weekEndStr = format(endOfWeek(referenceDate, { weekStartsOn: 1 }), 'yyyy-MM-dd')
  return startDate <= weekStartStr && endDate >= weekEndStr
}

/**
 * Returns the Monday-Sunday YYYY-MM-DD bounds for the week containing `referenceDate`.
 */
export function getWeekBounds(referenceDate: Date): { weekStartStr: string; weekEndStr: string } {
  return {
    weekStartStr: format(startOfWeek(referenceDate, { weekStartsOn: 1 }), 'yyyy-MM-dd'),
    weekEndStr: format(endOfWeek(referenceDate, { weekStartsOn: 1 }), 'yyyy-MM-dd'),
  }
}

export function selectEligibleOverdueTasks<
  T extends { id: string; completed: boolean; date: string }
>(tasks: T[], todayStr: string): T[] {
  return tasks.filter((t) => !t.completed && t.date < todayStr)
}

export function matchesSearchQuery(
  task: {
    title: string
    description?: string | null
    tags?: Array<{ name: string }>
    subtasks?: Array<{ title: string }>
  },
  rawQuery: string
): boolean {
  const q = rawQuery.trim().toLowerCase()
  if (!q) return true
  if (task.title.toLowerCase().includes(q)) return true
  if (task.description?.toLowerCase().includes(q)) return true
  if (task.tags?.some((tag) => tag.name.toLowerCase().includes(q))) return true
  if (task.subtasks?.some((sub) => sub.title.toLowerCase().includes(q))) return true
  return false
}
