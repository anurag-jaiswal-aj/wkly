import { Subtask } from '@/types'

export interface SubtaskDraft extends Partial<Subtask> {
  clientKey: string
}

export interface SubtaskPayloadItem {
  title: string
  completed: boolean
  order_index: number
}

let clientKeyCounter = 0

/**
 * Generates a stable client-only key for subtask list rendering so animations
 * and inline edit focus never depend on array index.
 */
export function createSubtaskClientKey(): string {
  clientKeyCounter += 1
  return `subtask-key-${clientKeyCounter}`
}

/**
 * Normalizes any subtask list into SubtaskDraft items with sequential
 * order_index (0..n-1) and stable client keys.
 */
export function toSubtaskDrafts(items: Partial<Subtask>[]): SubtaskDraft[] {
  return items.map((item, index) => ({
    ...item,
    title: item.title ?? '',
    completed: Boolean(item.completed),
    order_index: index,
    clientKey:
      ('clientKey' in item && typeof item.clientKey === 'string' && item.clientKey) ||
      item.id ||
      createSubtaskClientKey(),
  }))
}

/**
 * Re-indexes order_index sequentially (0..n-1) after add, remove, or reorder.
 */
export function reindexSubtasks<T extends Partial<Subtask>>(items: T[]): T[] {
  return items.map((item, index) => ({
    ...item,
    order_index: index,
  }))
}

/**
 * Appends a new subtask with trimmed title and next sequential order_index.
 * Returns null if the trimmed title is empty.
 */
export function appendSubtaskDraft(
  items: SubtaskDraft[],
  rawTitle: string,
  taskId?: string
): SubtaskDraft[] | null {
  const title = rawTitle.trim()
  if (!title) return null

  return reindexSubtasks([
    ...items,
    {
      title,
      completed: false,
      order_index: items.length,
      task_id: taskId,
      clientKey: createSubtaskClientKey(),
    },
  ])
}

/**
 * Removes a subtask at `index` and re-indexes remaining items so order_index
 * stays contiguous without collisions.
 */
export function removeSubtaskAt<T extends Partial<Subtask>>(items: T[], index: number): T[] {
  if (index < 0 || index >= items.length) return items
  return reindexSubtasks(items.filter((_, i) => i !== index))
}

/**
 * Moves a subtask one slot up or down and re-indexes order_index.
 */
export function moveSubtask<T extends Partial<Subtask>>(
  items: T[],
  fromIndex: number,
  direction: 'up' | 'down'
): T[] {
  const targetIndex = direction === 'up' ? fromIndex - 1 : fromIndex + 1
  if (
    fromIndex < 0 ||
    fromIndex >= items.length ||
    targetIndex < 0 ||
    targetIndex >= items.length
  ) {
    return items
  }

  const next = [...items]
  const [moved] = next.splice(fromIndex, 1)
  next.splice(targetIndex, 0, moved)
  return reindexSubtasks(next)
}

/**
 * Renames a subtask at `index` if the trimmed title is non-empty.
 * Empty/whitespace-only titles are rejected without mutating the item.
 */
export function renameSubtaskAt<T extends Partial<Subtask>>(
  items: T[],
  index: number,
  rawTitle: string
): { items: T[]; updated: boolean } {
  if (index < 0 || index >= items.length) {
    return { items, updated: false }
  }
  const trimmed = rawTitle.trim()
  if (!trimmed) {
    return { items, updated: false }
  }
  const currentTitle = items[index]?.title ?? ''
  if (trimmed === currentTitle) {
    return { items, updated: false }
  }
  const next = items.map((item, i) => (i === index ? { ...item, title: trimmed } : item))
  return { items: next, updated: true }
}

/**
 * Strips client-only fields and produces a normalized payload for persistence.
 */
export function toSubtasksPayload(items: Partial<Subtask>[]): SubtaskPayloadItem[] {
  return items.map((st, idx) => ({
    title: (st.title ?? '').trim(),
    completed: Boolean(st.completed),
    order_index: idx,
  }))
}

/**
 * Computes completed/total/percentage progress for a task's subtasks.
 */
export function getSubtaskProgress(subtasks?: Array<{ completed: boolean }>): {
  completed: number
  total: number
  percentage: number
} {
  if (!subtasks || subtasks.length === 0) {
    return { completed: 0, total: 0, percentage: 0 }
  }
  const completed = subtasks.filter((st) => st.completed).length
  const total = subtasks.length
  return {
    completed,
    total,
    percentage: Math.round((completed / total) * 100),
  }
}
