import { format, startOfWeek, endOfWeek } from 'date-fns'
import { Subtask, Task } from '@/types'

/**
 * Escapes SQL LIKE/ILIKE wildcard and escape characters (`\`, `%`, `_`).
 */
export function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`)
}

/**
 * Escapes a value for placement inside double quotes within a PostgREST `.or(...)` filter.
 */
export function escapePostgrestOrQuoted(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')
}

/**
 * Builds a substring ILIKE pattern for raw user search input.
 */
export function buildSearchIlikePattern(rawQuery: string): string {
  return `%${escapeLikePattern(rawQuery.trim())}%`
}

/**
 * Builds a PostgREST `.or(...)` filter matching task title or description cleanly,
 * safely escaping special PostgREST syntax characters like `,`, `(`, `)`, `"`, and `%`.
 */
export function buildTaskTextSearchOrFilter(rawQuery: string): string {
  const escaped = escapePostgrestOrQuoted(buildSearchIlikePattern(rawQuery))
  return `title.ilike."${escaped}",description.ilike."${escaped}"`
}

/**
 * Splits a list into chunks of at most `size` items to stay within PostgREST URL length limits.
 */
export function chunkArray<T>(items: readonly T[], size = 50): T[][] {
  if (size <= 0) return items.length > 0 ? [Array.from(items)] : []
  const chunks: T[][] = []
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size))
  }
  return chunks
}

/**
 * Deterministically sorts subtasks by order_index, created_at, and id.
 */
export function sortSubtasks(subtasks?: Subtask[]): Subtask[] | undefined {
  if (!subtasks) return undefined
  return [...subtasks].sort(
    (a, b) =>
      (a.order_index ?? 0) - (b.order_index ?? 0) ||
      (a.created_at || '').localeCompare(b.created_at || '') ||
      a.id.localeCompare(b.id)
  )
}

/**
 * Applies a partial update to a matching task in a slice list while preserving
 * existing tags/subtasks when omitted from the patch.
 */
export function applyTaskPatchToList(
  tasks: Task[],
  id: string,
  updates: Partial<Task>
): Task[] {
  let changed = false
  const next = tasks.map((task) => {
    if (task.id !== id) return task
    changed = true
    return {
      ...task,
      ...updates,
      tags: updates.tags !== undefined ? updates.tags : task.tags,
      subtasks: updates.subtasks !== undefined ? updates.subtasks : task.subtasks,
    }
  })
  return changed ? next : tasks
}

/**
 * Inserts or replaces a task in a slice list while respecting optimistic version ordering
 * unless `allowLowerVersion` is explicitly set (for rollbacks).
 */
export function upsertTaskInList(
  tasks: Task[],
  nextTask: Task,
  options?: { allowLowerVersion?: boolean }
): Task[] {
  const index = tasks.findIndex((t) => t.id === nextTask.id)
  if (index === -1) {
    return [...tasks, nextTask]
  }
  const existing = tasks[index]
  if (
    !options?.allowLowerVersion &&
    typeof nextTask.version === 'number' &&
    typeof existing.version === 'number' &&
    nextTask.version < existing.version
  ) {
    return tasks
  }
  const copy = [...tasks]
  copy[index] = {
    ...existing,
    ...nextTask,
    tags: nextTask.tags !== undefined ? nextTask.tags : existing.tags,
    subtasks: nextTask.subtasks !== undefined ? nextTask.subtasks : existing.subtasks,
  }
  return copy
}

/**
 * Merges independently fetched overdue tasks with primary planner tasks,
 * filtering out deleted tombstones, completed tasks, and non-overdue dates.
 */
export function mergeOverdueTasks(
  fetchedOverdue: Task[],
  primaryTasks: Task[],
  todayStr: string,
  tombstones?: ReadonlySet<string>
): Task[] {
  const byId = new Map<string, Task>()
  for (const t of fetchedOverdue) {
    if (tombstones?.has(t.id)) continue
    if (!t.completed && t.date < todayStr) {
      byId.set(t.id, t)
    }
  }
  for (const t of primaryTasks) {
    if (tombstones?.has(t.id)) {
      byId.delete(t.id)
      continue
    }
    if (!t.completed && t.date < todayStr) {
      const existing = byId.get(t.id)
      byId.set(t.id, {
        ...t,
        tags: t.tags !== undefined ? t.tags : existing?.tags,
        subtasks: t.subtasks !== undefined ? t.subtasks : existing?.subtasks,
      })
    } else {
      byId.delete(t.id)
    }
  }
  return Array.from(byId.values()).sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      (a.order_index ?? 0) - (b.order_index ?? 0) ||
      (a.created_at || '').localeCompare(b.created_at || '') ||
      a.id.localeCompare(b.id)
  )
}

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

export function attachAbortSignal<T>(query: T, signal?: AbortSignal): T {
  if (
    signal &&
    query &&
    typeof (query as { abortSignal?: unknown }).abortSignal === 'function'
  ) {
    return (query as unknown as { abortSignal: (s: AbortSignal) => T }).abortSignal(signal)
  }
  return query
}

/**
 * Formats a Date (defaults to now) as a local calendar YYYY-MM-DD string.
 */
export function getLocalDateStr(date: Date = new Date()): string {
  return format(date, 'yyyy-MM-dd')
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

export function detachSubtreeFromList(list: Task[], rootId: string): Task[] {
  const descendants = new Set<string>()
  const queue = [rootId]
  while (queue.length > 0) {
    const parentId = queue.shift()!
    for (const item of list) {
      if (item.recurrence_parent_id === parentId && item.id !== rootId && !descendants.has(item.id)) {
        descendants.add(item.id)
        queue.push(item.id)
      }
    }
  }
  if (descendants.size === 0) return list
  return list.map((t) =>
    descendants.has(t.id)
      ? { ...t, recurrence_parent_id: null, recurrence: null, version: (t.version ?? 1) + 1 }
      : t
  )
}
