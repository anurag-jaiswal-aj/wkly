import { Task } from '@/types'
import { arrayMove } from '@dnd-kit/sortable'
import { isValidDateString, parseReminderHour, syncReminderDate, formatReminderInstant } from './reminderUtils'

export { isValidDateString, parseReminderHour, syncReminderDate, formatReminderInstant }

export interface ReorderResult {
  updatedTasks: Array<{ id: string; date: string; order_index: number; reminder_time?: string | null }>
  nextTasks: Task[]
}

/**
 * Canonical 3-tier task sort comparator matching database order:
 * Primary: order_index (ascending)
 * Secondary: created_at (ascending ISO string)
 * Tertiary: id (ascending UUID)
 */
export const taskComparator = (a: Task, b: Task): number =>
  (a.order_index ?? 0) - (b.order_index ?? 0) ||
  (a.created_at || '').localeCompare(b.created_at || '') ||
  a.id.localeCompare(b.id)

/**
 * Deterministically sorts a collection of tasks using the canonical comparator.
 */
export const sortTasks = (tasks: Task[]): Task[] => [...tasks].sort(taskComparator)

/**
 * Calculates the next collision-free order_index for a target date.
 * Uses Math.max(...) + 1 to guarantee placement strictly after existing tasks.
 */
export function calculateNextOrderIndex(tasks: Task[], targetDate: string): number {
  const columnTasks = tasks.filter((t) => t.date === targetDate)
  if (columnTasks.length === 0) return 0
  const maxIndex = Math.max(-1, ...columnTasks.map((t) => (typeof t.order_index === 'number' ? t.order_index : -1)))
  return maxIndex >= 0 ? maxIndex + 1 : 0
}

/**
 * Deterministically reorders tasks within a column or across columns.
 * Assigns contiguous, collision-free integer order indices (0, 1, 2, ...).
 */
export function reorderColumnTasks(
  allTasks: Task[],
  activeId: string,
  overId: string,
  targetDate?: string,
  targetTime?: string | null
): ReorderResult | null {
  const activeTask = allTasks.find((t) => t.id === activeId)
  if (!activeTask) return null

  // Canonical tiebreaker-safe sort comparator: order_index -> created_at -> id
  const sortFn = taskComparator

  const isOverTask = allTasks.some((t) => t.id === overId)
  const destDate = isOverTask
    ? allTasks.find((t) => t.id === overId)!.date
    : (targetDate || overId)

  if (!isValidDateString(destDate)) return null

  const isSameColumn = activeTask.date === destDate

  let newDestColumnTasks: Task[] = []
  let newSourceColumnTasks: Task[] = []

  if (isSameColumn) {
    const columnTasks = allTasks.filter((t) => t.date === destDate).sort(sortFn)
    const oldIndex = columnTasks.findIndex((t) => t.id === activeId)
    const newIndex = isOverTask
      ? columnTasks.findIndex((t) => t.id === overId)
      : (activeId === overId ? oldIndex : columnTasks.length - 1)

    if (oldIndex === -1 || newIndex === -1) {
      return null
    }

    // Resolve target reminder time if provided
    let nextReminderTime = activeTask.reminder_time
    let isReminderChanged = false
    if (targetTime !== undefined) {
      nextReminderTime = targetTime ? formatReminderInstant(destDate, targetTime) : null
      isReminderChanged = nextReminderTime !== activeTask.reminder_time
    }

    const isOrderChanged = oldIndex !== newIndex

    // Deterministic NO-OP if neither order nor reminder changed
    if (!isOrderChanged && !isReminderChanged) {
      return null
    }

    const reordered = isOrderChanged ? arrayMove(columnTasks, oldIndex, newIndex) : [...columnTasks]
    newDestColumnTasks = reordered.map((t) =>
      t.id === activeId ? { ...t, reminder_time: nextReminderTime } : t
    )
  } else {
    // Cross-column move
    newSourceColumnTasks = allTasks
      .filter((t) => t.date === activeTask.date && t.id !== activeId)
      .sort(sortFn)

    const destTasks = allTasks.filter((t) => t.date === destDate).sort(sortFn)
    const insertIndex = isOverTask ? destTasks.findIndex((t) => t.id === overId) : destTasks.length
    const effectiveIndex = insertIndex >= 0 ? insertIndex : destTasks.length

    let nextReminderTime = activeTask.reminder_time
    if (targetTime !== undefined) {
      nextReminderTime = targetTime ? formatReminderInstant(destDate, targetTime) : null
    } else if (activeTask.reminder_time) {
      nextReminderTime = syncReminderDate(activeTask.reminder_time, destDate)
    }

    const movedTask: Task = {
      ...activeTask,
      date: destDate,
      reminder_time: nextReminderTime,
    }

    newDestColumnTasks = [
      ...destTasks.slice(0, effectiveIndex),
      movedTask,
      ...destTasks.slice(effectiveIndex),
    ]
  }

  // Re-index destination column to contiguous integers 0, 1, 2, ...
  const updatedTasks: Array<{ id: string; date: string; order_index: number; reminder_time?: string | null }> = []

  newDestColumnTasks = newDestColumnTasks.map((task, idx) => {
    const originalTask = allTasks.find((t) => t.id === task.id)
    const changed =
      task.order_index !== idx ||
      task.date !== (originalTask?.date ?? destDate) ||
      task.reminder_time !== (originalTask?.reminder_time ?? null)

    if (changed) {
      updatedTasks.push({
        id: task.id,
        date: destDate,
        order_index: idx,
        reminder_time: task.reminder_time,
      })
    }
    return { ...task, order_index: idx, date: destDate }
  })

  // Re-index source column to contiguous integers 0, 1, 2, ... if cross-column
  newSourceColumnTasks = newSourceColumnTasks.map((task, idx) => {
    if (task.order_index !== idx) {
      updatedTasks.push({
        id: task.id,
        date: task.date,
        order_index: idx,
        reminder_time: task.reminder_time,
      })
    }
    return { ...task, order_index: idx }
  })

  // Assemble full nextTasks state
  const otherTasks = allTasks.filter(
    (t) => t.date !== destDate && t.date !== activeTask.date && t.id !== activeId
  )
  const nextTasks = [...otherTasks, ...newDestColumnTasks, ...newSourceColumnTasks]

  return { updatedTasks, nextTasks }
}

/**
 * Formats a slot identifier unambiguously, avoiding collision with hyphens in dates/UUIDs.
 */
export function encodeSlotId(dateStr: string, timeStr: string): string {
  return `slot:${dateStr}__${timeStr}`
}

/**
 * Formats an untimed droppable identifier unambiguously.
 */
export function encodeUntimedId(dateStr: string): string {
  return `untimed:${dateStr}`
}

export interface DecodedDropTarget {
  targetDate: string
  targetTime?: string | null
  targetOrderIndex: number
  overTaskId?: string
}

/**
 * Decodes a drag-and-drop drop target ID in WeekView or DayView.
 * Resolves dropped task UUIDs to their parent column date.
 */
export function resolveWeekDropTarget(
  activeTaskId: string,
  overId: string,
  tasks: Task[]
): DecodedDropTarget | null {
  if (!overId || typeof overId !== 'string') return null

  // Case 1: Dropped onto a task card (UUID)
  const overTask = tasks.find((t) => t.id === overId)
  if (overTask) {
    const targetDate = overTask.date
    if (!isValidDateString(targetDate)) return null

    const tasksInColumn = sortTasks(
      tasks.filter((t) => t.date === targetDate && t.id !== activeTaskId)
    )

    const overIndex = tasksInColumn.findIndex((t) => t.id === overId)
    const targetOrderIndex = overIndex >= 0 ? overIndex : tasksInColumn.length

    return {
      targetDate,
      targetOrderIndex,
      overTaskId: overId,
    }
  }

  // Case 2: Dropped onto an empty day column directly (YYYY-MM-DD)
  if (isValidDateString(overId)) {
    const tasksInColumn = tasks.filter((t) => t.date === overId && t.id !== activeTaskId)
    return {
      targetDate: overId,
      targetOrderIndex: tasksInColumn.length,
    }
  }

  return null
}

/**
 * Decodes a drag-and-drop drop target ID in DayView.
 */
export function resolveDayDropTarget(
  activeTaskId: string,
  overId: string,
  tasks: Task[],
  currentDateStr: string
): DecodedDropTarget | null {
  if (!overId || typeof overId !== 'string') return null

  // Case 1: Dropped onto a structured time slot: "slot:YYYY-MM-DD__HH:mm"
  if (overId.startsWith('slot:')) {
    const payload = overId.slice('slot:'.length)
    const parts = payload.split('__')
    if (parts.length === 2) {
      const [datePart, timePart] = parts
      if (isValidDateString(datePart) && /^\d{2}:\d{2}$/.test(timePart)) {
        const tasksInSlot = tasks.filter(
          (t) => t.date === datePart && t.id !== activeTaskId && parseReminderHour(t.reminder_time) === parseInt(timePart.split(':')[0], 10)
        )
        return {
          targetDate: datePart,
          targetTime: timePart,
          targetOrderIndex: tasksInSlot.length,
        }
      }
    }
  }

  // Case 2: Dropped onto the untimed section: "untimed:YYYY-MM-DD" or "untimed"
  if (overId === 'untimed' || overId.startsWith('untimed:')) {
    const rawDate = overId.startsWith('untimed:') ? overId.slice('untimed:'.length) : currentDateStr
    const datePart = isValidDateString(rawDate) ? rawDate : currentDateStr
    if (isValidDateString(datePart)) {
      const untimedTasks = tasks.filter(
        (t) => t.date === datePart && t.id !== activeTaskId && !t.reminder_time
      )
      return {
        targetDate: datePart,
        targetTime: null,
        targetOrderIndex: untimedTasks.length,
      }
    }
  }

  // Case 3: Dropped onto an existing TaskCard inside DayView (UUID)
  const overTask = tasks.find((t) => t.id === overId)
  if (overTask) {
    const targetDate = overTask.date
    if (!isValidDateString(targetDate)) return null

    const overHour = parseReminderHour(overTask.reminder_time)
    const targetTime = overHour !== null ? `${overHour.toString().padStart(2, '0')}:00` : null

    const relevantTasks = tasks.filter(
      (t) => t.date === targetDate && t.id !== activeTaskId && parseReminderHour(t.reminder_time) === overHour
    )

    const overIndex = relevantTasks.findIndex((t) => t.id === overId)
    const targetOrderIndex = overIndex >= 0 ? overIndex : relevantTasks.length

    return {
      targetDate,
      targetTime,
      targetOrderIndex,
      overTaskId: overId,
    }
  }

  // Case 4: Legacy date fallback (YYYY-MM-DD directly)
  if (isValidDateString(overId)) {
    const tasksInColumn = tasks.filter((t) => t.date === overId && t.id !== activeTaskId)
    return {
      targetDate: overId,
      targetTime: undefined,
      targetOrderIndex: tasksInColumn.length,
    }
  }

  return null
}
