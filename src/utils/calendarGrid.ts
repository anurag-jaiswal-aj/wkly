import {
  startOfMonth,
  endOfMonth,
  startOfWeek,
  endOfWeek,
  eachDayOfInterval,
  format,
  parseISO,
  isValid
} from 'date-fns'

export interface DateRange {
  startDate: string // 'yyyy-MM-dd'
  endDate: string   // 'yyyy-MM-dd'
}

export type ViewMode = 'day' | 'week' | 'month'

export type WeekStartsOn = 0 | 1 // 0 = Sunday, 1 = Monday

/**
 * Safely parses a Date or date string to a valid Date object in local time.
 * Date strings formatted as 'YYYY-MM-DD' are parsed via parseISO to avoid UTC-midnight shifts.
 */
function toValidDate(date: Date | string): Date {
  if (typeof date === 'string') {
    const parsed = parseISO(date)
    return isValid(parsed) ? parsed : new Date()
  }
  return isValid(date) ? date : new Date()
}

/**
 * Returns the inclusive DateRange [startDate, endDate] in 'YYYY-MM-DD' format
 * for the complete calendar grid rendered by MonthView (including leading
 * and trailing overflow days from adjacent months).
 */
export function getMonthViewDateRange(
  date: Date | string,
  weekStartsOn: WeekStartsOn = 1
): DateRange {
  const d = toValidDate(date)
  const monthStart = startOfMonth(d)
  const monthEnd = endOfMonth(d)
  const calendarStart = startOfWeek(monthStart, { weekStartsOn })
  const calendarEnd = endOfWeek(monthEnd, { weekStartsOn })

  return {
    startDate: format(calendarStart, 'yyyy-MM-dd'),
    endDate: format(calendarEnd, 'yyyy-MM-dd')
  }
}

/**
 * Returns an array of Date objects for every visible cell in the MonthView grid.
 * Guaranteed to produce contiguous 7-day rows (28, 35, or 42 days total).
 */
export function getMonthViewGridDays(
  date: Date | string,
  weekStartsOn: WeekStartsOn = 1
): Date[] {
  const d = toValidDate(date)
  const monthStart = startOfMonth(d)
  const monthEnd = endOfMonth(d)
  const calendarStart = startOfWeek(monthStart, { weekStartsOn })
  const calendarEnd = endOfWeek(monthEnd, { weekStartsOn })

  return eachDayOfInterval({ start: calendarStart, end: calendarEnd })
}

/**
 * Computes the exact inclusive query DateRange for any active view mode:
 * - 'day': exactly 1 day (startDate === endDate)
 * - 'week': exactly 7 days (Monday to Sunday with default weekStartsOn = 1)
 * - 'month': complete rendered grid (28, 35, or 42 days including adjacent month days)
 */
export function getViewDateRange(
  currentDate: Date | string,
  viewMode: ViewMode,
  weekStartsOn: WeekStartsOn = 1
): DateRange {
  const d = toValidDate(currentDate)

  switch (viewMode) {
    case 'day': {
      const formatted = format(d, 'yyyy-MM-dd')
      return {
        startDate: formatted,
        endDate: formatted
      }
    }
    case 'week': {
      return {
        startDate: format(startOfWeek(d, { weekStartsOn }), 'yyyy-MM-dd'),
        endDate: format(endOfWeek(d, { weekStartsOn }), 'yyyy-MM-dd')
      }
    }
    case 'month': {
      return getMonthViewDateRange(d, weekStartsOn)
    }
  }
}
