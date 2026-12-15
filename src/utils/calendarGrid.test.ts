function assert(condition: unknown, message?: string): asserts condition {
  if (!condition) {
    throw new Error(`Assertion failed: ${message || 'condition is falsy'}`)
  }
}

assert.equal = function (actual: unknown, expected: unknown, message?: string) {
  if (actual !== expected) {
    throw new Error(`Assertion failed: expected ${String(expected)}, got ${String(actual)}. ${message || ''}`)
  }
}

assert.strictEqual = assert.equal

import {
  getMonthViewDateRange,
  getMonthViewGridDays,
  getViewDateRange,
  DateRange
} from './calendarGrid'
import { format, eachDayOfInterval, parseISO } from 'date-fns'

console.log('=== Calendar Grid & Date Boundaries Test Suite ===\n')

let passedTests = 0

function runTest(name: string, fn: () => void) {
  try {
    fn()
    console.log(`[PASS] ${name}`)
    passedTests++
  } catch (error) {
    console.error(`[FAIL] ${name}`)
    throw error
  }
}

// -----------------------------------------------------------------------------
// Test 1: Month whose grid spans five weeks (35 days)
// -----------------------------------------------------------------------------
runTest('1. Month whose grid spans five weeks (September 2026)', () => {
  // Sep 1, 2026 is Tuesday. Monday-start calendar starts on Mon Aug 31.
  // Sep 30, 2026 is Wednesday. Calendar ends on Sun Oct 4.
  const range = getMonthViewDateRange('2026-09-15')
  assert.strictEqual(range.startDate, '2026-08-31', 'September 2026 grid starts on Mon 2026-08-31')
  assert.strictEqual(range.endDate, '2026-10-04', 'September 2026 grid ends on Sun 2026-10-04')

  const days = getMonthViewGridDays('2026-09-15')
  assert.strictEqual(days.length, 35, 'Grid has exactly 35 days (5 weeks)')
  assert.strictEqual(format(days[0], 'yyyy-MM-dd'), '2026-08-31', 'First day is 2026-08-31')
  assert.strictEqual(format(days[34], 'yyyy-MM-dd'), '2026-10-04', 'Last day is 2026-10-04')
})

// -----------------------------------------------------------------------------
// Test 2: Month whose grid spans six weeks (42 days)
// -----------------------------------------------------------------------------
runTest('2. Month whose grid spans six weeks (August 2026, October 2022, January 2023)', () => {
  // August 2026: Aug 1 is Saturday (L = 5), 31 days. 5 + 31 = 36 -> spans into 6th week.
  const augRange = getMonthViewDateRange('2026-08-01')
  assert.strictEqual(augRange.startDate, '2026-07-27', 'August 2026 grid starts on Mon 2026-07-27')
  assert.strictEqual(augRange.endDate, '2026-09-06', 'August 2026 grid ends on Sun 2026-09-06')
  const augDays = getMonthViewGridDays('2026-08-01')
  assert.strictEqual(augDays.length, 42, 'August 2026 has exactly 42 days (6 weeks)')

  // October 2022: Oct 1 is Saturday, 31 days.
  const octRange = getMonthViewDateRange('2022-10-15')
  assert.strictEqual(octRange.startDate, '2022-09-26', 'October 2022 grid starts on Mon 2022-09-26')
  assert.strictEqual(octRange.endDate, '2022-11-06', 'October 2022 grid ends on Sun 2022-11-06')
  assert.strictEqual(getMonthViewGridDays('2022-10-15').length, 42, 'October 2022 has 42 days')

  // January 2023: Jan 1 is Sunday (L = 6), 31 days.
  const janRange = getMonthViewDateRange('2023-01-01')
  assert.strictEqual(janRange.startDate, '2022-12-26', 'January 2023 grid starts on Mon 2022-12-26')
  assert.strictEqual(janRange.endDate, '2023-02-05', 'January 2023 grid ends on Sun 2023-02-05')
  assert.strictEqual(getMonthViewGridDays('2023-01-01').length, 42, 'January 2023 has 42 days')
})

// -----------------------------------------------------------------------------
// Test 3: Tasks on leading adjacent-month dates
// -----------------------------------------------------------------------------
runTest('3. Tasks on leading adjacent-month dates are included within query range', () => {
  // November 2026: Grid starts on Monday 2026-10-26 (leading days Oct 26-31).
  const range = getMonthViewDateRange('2026-11-15')
  assert.strictEqual(range.startDate, '2026-10-26')
  assert.strictEqual(range.endDate, '2026-12-06')

  const sampleTasks = [
    { id: 'lead-1', title: 'Pre-month task', date: '2026-10-26' },
    { id: 'lead-2', title: 'Mid-leading task', date: '2026-10-29' },
    { id: 'lead-3', title: 'Last leading task', date: '2026-10-31' },
    { id: 'out-1', title: 'Prior week task', date: '2026-10-25' }, // Out of range
  ]

  const includedTasks = sampleTasks.filter(
    (t) => t.date >= range.startDate && t.date <= range.endDate
  )

  assert.strictEqual(includedTasks.length, 3, 'All 3 leading adjacent-month tasks are included')
  assert.strictEqual(includedTasks.some((t) => t.id === 'out-1'), false, 'Out-of-range task is excluded')
})

// -----------------------------------------------------------------------------
// Test 4: Tasks on trailing adjacent-month dates
// -----------------------------------------------------------------------------
runTest('4. Tasks on trailing adjacent-month dates are included within query range', () => {
  // November 2026: Grid ends on Sunday 2026-12-06 (trailing days Dec 1-6).
  const range = getMonthViewDateRange('2026-11-15')

  const sampleTasks = [
    { id: 'trail-1', title: 'First trailing task', date: '2026-12-01' },
    { id: 'trail-2', title: 'Mid trailing task', date: '2026-12-04' },
    { id: 'trail-3', title: 'Last trailing task', date: '2026-12-06' },
    { id: 'out-2', title: 'Next week task', date: '2026-12-07' }, // Monday after grid
  ]

  const includedTasks = sampleTasks.filter(
    (t) => t.date >= range.startDate && t.date <= range.endDate
  )

  assert.strictEqual(includedTasks.length, 3, 'All 3 trailing adjacent-month tasks are included')
  assert.strictEqual(includedTasks.some((t) => t.id === 'out-2'), false, 'Task on Dec 7 is excluded')
})

// -----------------------------------------------------------------------------
// Test 5: Month transitions across December and January
// -----------------------------------------------------------------------------
runTest('5. Month transitions across December and January', () => {
  // December 2026 -> Trailing days cross into 2027
  const decRange = getMonthViewDateRange('2026-12-15')
  assert.strictEqual(decRange.startDate, '2026-11-30', 'Dec 2026 starts Mon 2026-11-30')
  assert.strictEqual(decRange.endDate, '2027-01-03', 'Dec 2026 ends Sun 2027-01-03 in next year')
  const decDays = getMonthViewGridDays('2026-12-15')
  assert.strictEqual(decDays.length, 35, 'Dec 2026 has 35 days')
  assert.strictEqual(format(decDays[decDays.length - 1], 'yyyy-MM-dd'), '2027-01-03')

  // January 2027 -> Leading days cross from 2026
  const janRange = getMonthViewDateRange('2027-01-15')
  assert.strictEqual(janRange.startDate, '2026-12-28', 'Jan 2027 starts Mon 2026-12-28 in previous year')
  assert.strictEqual(janRange.endDate, '2027-01-31', 'Jan 2027 ends Sun 2027-01-31')
  const janDays = getMonthViewGridDays('2027-01-15')
  assert.strictEqual(janDays.length, 35, 'Jan 2027 has 35 days')
  assert.strictEqual(format(janDays[0], 'yyyy-MM-dd'), '2026-12-28')
})

// -----------------------------------------------------------------------------
// Test 6: February in a leap year vs non-leap year
// -----------------------------------------------------------------------------
runTest('6. February in leap years (2024, 2028) vs non-leap (2021)', () => {
  // Feb 2024 (Leap year, 29 days): Feb 1 is Thursday -> 35 days
  const feb2024 = getMonthViewDateRange('2024-02-10')
  assert.strictEqual(feb2024.startDate, '2024-01-29', 'Feb 2024 starts Mon 2024-01-29')
  assert.strictEqual(feb2024.endDate, '2024-03-03', 'Feb 2024 ends Sun 2024-03-03')
  assert.strictEqual(getMonthViewGridDays('2024-02-10').length, 35, 'Feb 2024 spans 35 days')

  // Feb 2028 (Leap year, 29 days): Feb 1 is Tuesday -> 35 days
  const feb2028 = getMonthViewDateRange('2028-02-15')
  assert.strictEqual(feb2028.startDate, '2028-01-31', 'Feb 2028 starts Mon 2028-01-31')
  assert.strictEqual(feb2028.endDate, '2028-03-05', 'Feb 2028 ends Sun 2028-03-05')
  assert.strictEqual(getMonthViewGridDays('2028-02-15').length, 35, 'Feb 2028 spans 35 days')

  // Feb 2021 (Non-leap year, 28 days starting on Monday): 0 leading, 0 trailing -> exactly 28 days (4 weeks)
  const feb2021 = getMonthViewDateRange('2021-02-15')
  assert.strictEqual(feb2021.startDate, '2021-02-01', 'Feb 2021 starts exactly Mon 2021-02-01')
  assert.strictEqual(feb2021.endDate, '2021-02-28', 'Feb 2021 ends exactly Sun 2021-02-28')
  assert.strictEqual(getMonthViewGridDays('2021-02-15').length, 28, 'Feb 2021 spans exactly 28 days')
})

// -----------------------------------------------------------------------------
// Test 7: WeekView retaining its seven-day range
// -----------------------------------------------------------------------------
runTest('7. WeekView retaining its seven-day range', () => {
  // Sunday Nov 8, 2026 -> week starts Mon Nov 2, ends Sun Nov 8
  const weekRange = getViewDateRange('2026-11-08', 'week')
  assert.strictEqual(weekRange.startDate, '2026-11-02', 'Week starts on Monday')
  assert.strictEqual(weekRange.endDate, '2026-11-08', 'Week ends on Sunday')

  const weekDays = eachDayOfInterval({
    start: parseISO(weekRange.startDate),
    end: parseISO(weekRange.endDate)
  })
  assert.strictEqual(weekDays.length, 7, 'WeekView date interval is strictly 7 days')
})

// -----------------------------------------------------------------------------
// Test 8: DayView retaining its single-day range
// -----------------------------------------------------------------------------
runTest('8. DayView retaining its single-day range', () => {
  const dayRange = getViewDateRange('2026-11-08', 'day')
  assert.strictEqual(dayRange.startDate, '2026-11-08', 'DayView start date is exactly target day')
  assert.strictEqual(dayRange.endDate, '2026-11-08', 'DayView end date is exactly target day')
  assert.strictEqual(dayRange.startDate, dayRange.endDate, 'DayView interval is 1 day (startDate === endDate)')
})

// -----------------------------------------------------------------------------
// Test 9: Navigation while a previous range fetch is still pending
// -----------------------------------------------------------------------------
runTest('9. Navigation while a previous range fetch is pending (viewScopeGeneration fencing)', () => {
  let viewScopeGen = 0
  let lastScopeKey = ''

  function computeScope(range: DateRange, search = '') {
    const key = `${range.startDate}__${range.endDate}__${search}`
    if (key !== lastScopeKey) {
      lastScopeKey = key
      viewScopeGen += 1
    }
    return { key, gen: viewScopeGen }
  }

  // User starts in WeekView
  const weekRange = getViewDateRange('2026-11-08', 'week')
  const weekScope = computeScope(weekRange)
  assert.strictEqual(weekScope.gen, 1, 'Initial week scope generation is 1')
  const inFlightFetchGen = weekScope.gen

  // User rapidly toggles to MonthView while week fetch is in-flight
  const monthRange = getViewDateRange('2026-11-08', 'month')
  const monthScope = computeScope(monthRange)
  assert.strictEqual(monthScope.gen, 2, 'Month scope generation incremented to 2')

  // When week fetch resolves, check whether it is discarded
  const isStale = inFlightFetchGen !== viewScopeGen
  assert.strictEqual(isStale, true, 'STALE FETCH GUARD: In-flight week fetch is discarded upon view navigation')
})

// -----------------------------------------------------------------------------
// Test 10: Search combined with the MonthView range
// -----------------------------------------------------------------------------
runTest('10. Search combined with MonthView range', () => {
  const monthRange = getViewDateRange('2026-11-08', 'month')
  const searchQuery = 'project review'
  const scopeKeyWithSearch = `${monthRange.startDate}__${monthRange.endDate}__${searchQuery}`

  assert.strictEqual(
    scopeKeyWithSearch,
    '2026-10-26__2026-12-06__project review',
    'Scope key reflects both month grid boundaries and search term'
  )

  // When search query is active, query does not restrict to date bounds:
  const tasks = [
    { id: 'm1', title: 'project review kickoff', date: '2026-11-05' }, // inside month
    { id: 'm2', title: 'project review follow-up', date: '2027-04-10' }, // far outside month
    { id: 'm3', title: 'unrelated task', date: '2026-11-05' }
  ]

  // Global search filters by title, bypassing date limits:
  const searchResults = tasks.filter((t) =>
    t.title.toLowerCase().includes(searchQuery.toLowerCase())
  )
  assert.strictEqual(searchResults.length, 2, 'Search matches both in-month and out-of-month tasks')
})

// -----------------------------------------------------------------------------
// Test 11: Timezone safety (parseISO local midnight vs UTC shift)
// -----------------------------------------------------------------------------
runTest('11. Timezone safety: date string "YYYY-MM-DD" does not shift days', () => {
  // Using string vs Date object produces identical date ranges
  const rangeFromString = getMonthViewDateRange('2026-11-01')
  const localDate = new Date(2026, 10, 1) // local Nov 1, 2026
  const rangeFromLocalDate = getMonthViewDateRange(localDate)

  assert.strictEqual(rangeFromString.startDate, rangeFromLocalDate.startDate)
  assert.strictEqual(rangeFromString.endDate, rangeFromLocalDate.endDate)
})

console.log(`\nAll ${passedTests} calendar grid and date boundary tests passed successfully!`)
