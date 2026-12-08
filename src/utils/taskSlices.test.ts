import { doesRangeCoverDate, doesRangeCoverWeek, getWeekBounds, selectEligibleOverdueTasks } from './taskSlices'

function assert(condition: boolean, message: string) {
  if (!condition) throw new Error(message)
}

function runTests() {
  console.log('=== Task Slices Coverage Unit Tests ===')

  // 1. doesRangeCoverDate
  assert(
    doesRangeCoverDate('2026-12-07', '2026-12-13', '2026-12-08', '') === true,
    'Week range should cover a date inside the week'
  )
  assert(
    doesRangeCoverDate('2026-12-08', '2026-12-08', '2026-12-08', '') === true,
    'Day range should cover its own date'
  )
  assert(
    doesRangeCoverDate('2026-12-14', '2026-12-20', '2026-12-08', '') === false,
    'Next week range should not cover today'
  )
  assert(
    doesRangeCoverDate('2026-12-07', '2026-12-13', '2026-12-08', 'milk') === false,
    'Active search query must disable primary range coverage'
  )
  console.log('[PASS] 1. doesRangeCoverDate handles day, week, out-of-range, and search')

  // 2. doesRangeCoverWeek
  const tuesday = new Date('2026-12-08T10:00:00')
  assert(
    doesRangeCoverWeek('2026-12-07', '2026-12-13', tuesday, '') === true,
    'Week range Mon-Sun should cover the week'
  )
  assert(
    doesRangeCoverWeek('2026-12-08', '2026-12-08', tuesday, '') === false,
    'DayView single-day range must not claim to cover the full week'
  )
  assert(
    doesRangeCoverWeek('2026-11-30', '2027-01-03', tuesday, '') === true,
    'MonthView superset range should cover the week'
  )
  assert(
    doesRangeCoverWeek('2026-12-07', '2026-12-13', tuesday, 'urgent') === false,
    'Active search query must disable week coverage'
  )
  console.log('[PASS] 2. doesRangeCoverWeek handles DayView, WeekView, MonthView, and search')

  // 3. getWeekBounds
  const bounds = getWeekBounds(tuesday)
  assert(bounds.weekStartStr === '2026-12-07', `Expected 2026-12-07, got ${bounds.weekStartStr}`)
  assert(bounds.weekEndStr === '2026-12-13', `Expected 2026-12-13, got ${bounds.weekEndStr}`)
  console.log('[PASS] 3. getWeekBounds returns Monday-Sunday bounds')

  // 4. selectEligibleOverdueTasks
  const eligible = selectEligibleOverdueTasks(
    [
      { id: '1', completed: false, date: '2026-12-07' },
      { id: '2', completed: true, date: '2026-12-07' },
      { id: '3', completed: false, date: '2026-12-08' },
      { id: '4', completed: false, date: '2026-12-09' },
    ],
    '2026-12-08'
  )
  assert(eligible.length === 1 && eligible[0].id === '1', 'Only incomplete past tasks are eligible')
  console.log('[PASS] 4. selectEligibleOverdueTasks excludes completed, today, and future tasks')

  console.log('All taskSlices unit tests passed!')
}

runTests()
