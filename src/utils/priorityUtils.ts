import { Task } from '@/types'

export type TaskPriority = 'low' | 'medium' | 'high'
export type PriorityFilter = 'all' | TaskPriority | 'none'

const PRIORITY_RANK: Record<TaskPriority, number> = {
  high: 3,
  medium: 2,
  low: 1,
}

/**
 * Safely normalizes stored or legacy priority values.
 * Returns null for missing, null, or unrecognized values.
 */
export function normalizePriority(value: unknown): TaskPriority | null {
  if (value === 'high' || value === 'medium' || value === 'low') {
    return value
  }
  return null
}

/**
 * Returns numeric triage rank (high=3, medium=2, low=1, none/invalid=0).
 */
export function getPriorityRank(value: unknown): number {
  const normalized = normalizePriority(value)
  return normalized ? PRIORITY_RANK[normalized] : 0
}

/**
 * Evaluates whether a task matches the active priority filter.
 */
export function matchesPriorityFilter(
  task: Pick<Task, 'priority'>,
  filter: PriorityFilter
): boolean {
  if (filter === 'all') return true
  const normalized = normalizePriority(task.priority)
  if (filter === 'none') return normalized === null
  return normalized === filter
}

/**
 * Deterministically sorts tasks by priority (high -> medium -> low -> none),
 * breaking ties by order_index, created_at, and id.
 */
export function sortTasksByPriority(tasks: Task[]): Task[] {
  return [...tasks].sort((a, b) => {
    const rankDiff = getPriorityRank(b.priority) - getPriorityRank(a.priority)
    if (rankDiff !== 0) return rankDiff
    const orderDiff = (a.order_index ?? 0) - (b.order_index ?? 0)
    if (orderDiff !== 0) return orderDiff
    const createdA = a.created_at || ''
    const createdB = b.created_at || ''
    if (createdA !== createdB) return createdA.localeCompare(createdB)
    return a.id.localeCompare(b.id)
  })
}
