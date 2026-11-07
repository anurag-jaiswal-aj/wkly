import { parseISO, addDays, addWeeks, addMonths, format, isValid } from 'date-fns'
import { syncReminderDate } from './reminderUtils'

export const calculateNextDate = (currentDate: string, recurrence: string): string => {
  const parsed = parseISO(currentDate)
  if (!isValid(parsed)) return currentDate

  let nextDate: Date
  switch (recurrence) {
    case 'daily':
      nextDate = addDays(parsed, 1)
      break
    case 'weekly':
      nextDate = addWeeks(parsed, 1)
      break
    case 'biweekly':
      nextDate = addWeeks(parsed, 2)
      break
    case 'monthly':
      nextDate = addMonths(parsed, 1)
      break
    default:
      return currentDate
  }

  return format(nextDate, 'yyyy-MM-dd')
}

/**
 * Calculates the reminder timestamp for the next recurrence instance of a task.
 * Preserves the original reminder's local hour, minute, and second, reconstructed for nextDate
 * in the client's local timezone.
 *
 * @param nextDate - Target date string in YYYY-MM-DD format
 * @param currentReminderTime - Existing reminder timestamp (ISO string, HH:mm string, or null/undefined)
 * @returns An ISO 8601 string for nextDate with local hour/minute preserved, or null
 */
export const calculateNextReminderTime = (
  nextDate: string,
  currentReminderTime: string | null | undefined
): string | null => {
  return syncReminderDate(currentReminderTime, nextDate)
}
