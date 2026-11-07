import { Task } from '@/types'
import { isValidDateString, parseReminderHour } from './reminderUtils'

export { isValidDateString, parseReminderHour }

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

    const tasksInColumn = tasks
      .filter((t) => t.date === targetDate && t.id !== activeTaskId)
      .sort((a, b) => a.order_index - b.order_index)

    const overIndex = tasksInColumn.findIndex((t) => t.id === overId)
    const targetOrderIndex = overIndex >= 0 ? overIndex : tasksInColumn.length

    return {
      targetDate,
      targetOrderIndex,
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
