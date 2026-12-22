import { parseISO, isValid } from 'date-fns'

/**
 * Validates whether a string is a valid calendar date in YYYY-MM-DD format.
 */
export function isValidDateString(dateStr: string | null | undefined): boolean {
  if (!dateStr || typeof dateStr !== 'string') return false
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false
  const parsed = parseISO(dateStr)
  return isValid(parsed)
}

/**
 * Normalizes a time string into standard zero-padded "HH:mm:ss" format.
 * Accepts:
 * - H:mm (e.g. "9:00" -> "09:00:00")
 * - HH:mm (e.g. "09:00" -> "09:00:00")
 * - H:mm:ss (e.g. "9:05:30" -> "09:05:30")
 * - HH:mm:ss (e.g. "14:30:00" -> "14:30:00")
 * 
 * Rejects invalid ranges (hour 0-23, minute 0-59, second 0-59) and malformed strings.
 * Returns null if invalid or cannot be parsed.
 */
export function normalizeTimeString(timeStr: string | null | undefined): string | null {
  if (!timeStr || typeof timeStr !== 'string') return null
  const trimmed = timeStr.trim()
  const match = trimmed.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/)
  if (!match) return null

  const hours = parseInt(match[1], 10)
  const minutes = parseInt(match[2], 10)
  const seconds = match[3] !== undefined ? parseInt(match[3], 10) : 0

  if (hours < 0 || hours > 23) return null
  if (minutes < 0 || minutes > 59) return null
  if (seconds < 0 || seconds > 59) return null

  const pad = (n: number) => n.toString().padStart(2, '0')
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`
}

/**
 * Constructs a valid ISO 8601 UTC date-time string combining a task calendar date (YYYY-MM-DD)
 * and a time string in the client's local timezone.
 *
 * DST handling:
 * - ECMAScript resolves non-existent gap hours in spring-forward transitions deterministically
 *   by advancing to the post-transition local offset.
 * - Fall-back ambiguous hours are resolved deterministically to the local time offset.
 *
 * Strict invariant: Never appends an arbitrary fallback 'Z' to invalid or local date-times.
 * Returns null if the date or time cannot be safely parsed.
 */
export function formatReminderInstant(dateStr: string, timeStr: string | null | undefined): string | null {
  if (!isValidDateString(dateStr)) return null
  if (!timeStr || typeof timeStr !== 'string') return null

  // If timeStr is already a full ISO timestamp, validate and extract local components or return as-is
  if (timeStr.includes('T')) {
    const parsed = new Date(timeStr)
    if (isNaN(parsed.getTime())) return null
    return syncReminderDate(timeStr, dateStr)
  }

  const normalized = normalizeTimeString(timeStr)
  if (!normalized) return null

  const localDateObj = new Date(`${dateStr}T${normalized}`)
  if (isNaN(localDateObj.getTime())) return null

  return localDateObj.toISOString()
}

/**
 * Alias for formatReminderInstant.
 */
export const formatReminderIso = formatReminderInstant

/**
 * Extracts the local time components from an existing reminder (ISO string or legacy time string)
 * and reconstructs the reminder timestamp on a new task date.
 *
 * Preserves the user's intended local wall-clock hour, minute, and second across rescheduling,
 * recurrence roll-overs, and DST transitions.
 *
 * Returns null if existingReminderTime is missing/invalid or if newDate is invalid.
 */
export function syncReminderDate(
  existingReminderTime: string | null | undefined,
  newDate: string
): string | null {
  if (!existingReminderTime || typeof existingReminderTime !== 'string' || !existingReminderTime.trim()) {
    return null
  }
  if (!isValidDateString(newDate)) {
    return null
  }

  const trimmed = existingReminderTime.trim()

  // Format 1: Full ISO timestamp or parseable datetime string
  if (trimmed.includes('T')) {
    const existingDate = new Date(trimmed)
    if (isNaN(existingDate.getTime())) return null

    const pad = (n: number) => n.toString().padStart(2, '0')
    const localTime = `${pad(existingDate.getHours())}:${pad(existingDate.getMinutes())}:${pad(existingDate.getSeconds())}`
    return formatReminderInstant(newDate, localTime)
  }

  // Format 2: Time string (e.g. "14:30" or "9:00")
  return formatReminderInstant(newDate, trimmed)
}

/**
 * Alias for syncReminderDate.
 */
export const synchronizeReminderDate = syncReminderDate

/**
 * Extracts the hour (0-23 in local time) from an ISO timestamp or HH:mm time string.
 * Returns null if the reminder time is missing or unparseable.
 */
export function parseReminderHour(reminderTime: string | null | undefined): number | null {
  if (!reminderTime || typeof reminderTime !== 'string') return null

  // Format 1: Full ISO timestamp (e.g. "2026-11-08T15:00:00Z" or "2026-11-08T15:00:00+00:00")
  if (reminderTime.includes('T')) {
    const parsed = new Date(reminderTime)
    if (!isNaN(parsed.getTime())) {
      return parsed.getHours() // Local hour
    }
  }

  // Format 2: Time string (e.g. "15:00", "9:00", or "09:30:00")
  const match = reminderTime.match(/^(\d{1,2}):(\d{2})/)
  if (match) {
    const hour = parseInt(match[1], 10)
    if (hour >= 0 && hour <= 23) {
      return hour
    }
  }

  return null
}

/**
 * Extracts local wall-clock "HH:mm" from an ISO timestamp or legacy time string.
 * Returns undefined if the reminder time is missing or invalid.
 */
export function formatReminderLocalHHMM(
  reminderTime: string | null | undefined
): string | undefined {
  if (!reminderTime || typeof reminderTime !== 'string') return undefined
  const trimmed = reminderTime.trim()
  if (!trimmed) return undefined

  if (trimmed.includes('T')) {
    const parsed = new Date(trimmed)
    if (!isNaN(parsed.getTime())) {
      const pad = (n: number) => n.toString().padStart(2, '0')
      return `${pad(parsed.getHours())}:${pad(parsed.getMinutes())}`
    }
    return undefined
  }

  const normalized = normalizeTimeString(trimmed)
  return normalized ? normalized.slice(0, 5) : undefined
}

/**
 * Safely parses a task's date and reminder_time into a valid JavaScript Date object in local time.
 * Handles full ISO timestamps as well as time strings ("HH:mm", "H:mm"),
 * preventing double-ISO concatenation crashes.
 */
export function parseTaskReminderDateTime(
  dateStr: string,
  reminderTime: string | null | undefined
): Date | null {
  if (!reminderTime || typeof reminderTime !== 'string') return null

  try {
    // Case 1: reminder_time is already an ISO timestamp
    if (reminderTime.includes('T')) {
      const parsed = new Date(reminderTime)
      if (!isNaN(parsed.getTime())) {
        return parsed
      }
    }

    // Case 2: reminder_time is a time string
    const normalized = normalizeTimeString(reminderTime)
    if (normalized && isValidDateString(dateStr)) {
      const parsed = parseISO(`${dateStr}T${normalized}`)
      if (isValid(parsed) && !isNaN(parsed.getTime())) {
        return parsed
      }
    }

    // Case 3: Direct date parsing fallback
    const direct = new Date(reminderTime)
    if (!isNaN(direct.getTime())) {
      return direct
    }
  } catch {
    return null
  }

  return null
}

export interface ReminderTaskLike {
  id: string
  date: string
  completed?: boolean
  reminder_time?: string | null
  reminder_enabled?: boolean | null
}

export function mergeReminderTasks<T extends { id: string }>(primaryTasks: T[], todayTasks: T[]): T[] {
  if (todayTasks.length === 0) return primaryTasks
  const seen = new Set(primaryTasks.map(t => t.id))
  const merged = [...primaryTasks]
  for (const t of todayTasks) {
    if (!seen.has(t.id)) {
      merged.push(t)
    }
  }
  return merged
}

export function isTaskReminderDue(task: ReminderTaskLike, now: Date): boolean {
  if (task.completed) return false
  if (!task.reminder_time || task.reminder_enabled === false) return false
  const taskDateTime = parseTaskReminderDateTime(task.date, task.reminder_time)
  if (!taskDateTime) return false
  const diffMs = now.getTime() - taskDateTime.getTime()
  return diffMs >= 0 && diffMs < 60000
}

export function buildReminderNotifiedKey(
  userId: string | null | undefined,
  task: Pick<ReminderTaskLike, 'id' | 'date' | 'reminder_time'>
): string {
  return `wkly_notified_${userId || 'anon'}_${task.id}-${task.date}-${task.reminder_time}`
}
