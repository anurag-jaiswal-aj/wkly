import {
  doesRangeCoverDate,
  doesRangeCoverWeek,
  getWeekBounds,
  selectEligibleOverdueTasks,
  matchesSearchQuery,
  escapeLikePattern,
  buildSearchIlikePattern,
  buildTaskTextSearchOrFilter,
  chunkArray,
  applyTaskPatchToList,
  upsertTaskInList,
  mergeOverdueTasks,
  getLocalDateStr,
  attachAbortSignal,
} from './taskSlices'
import { Task } from '@/types'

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

  // 5. matchesSearchQuery
  const sampleTask = {
    title: 'Quarterly Review',
    description: 'Prepare slides',
    tags: [{ name: 'Finance' }],
    subtasks: [{ title: 'Export CSV' }],
  }
  assert(matchesSearchQuery(sampleTask, '   '), 'Whitespace-only query matches all')
  assert(matchesSearchQuery(sampleTask, '  quarterly '), 'Trimmed case-insensitive title match')
  assert(matchesSearchQuery(sampleTask, 'SLIDES'), 'Case-insensitive description match')
  assert(matchesSearchQuery(sampleTask, 'finance'), 'Tag name match')
  assert(matchesSearchQuery(sampleTask, 'export csv'), 'Subtask title match')
  assert(!matchesSearchQuery(sampleTask, 'nonexistent'), 'Non-matching query returns false')
  console.log('[PASS] 5. matchesSearchQuery matches title, description, tags, and subtasks')

  // 6. Search escaping and PostgREST .or() quoting
  assert(escapeLikePattern('100%_a\\b') === '100\\%\\_a\\\\b', 'LIKE wildcards and backslashes are escaped')
  assert(buildSearchIlikePattern('  50%_off  ') === '%50\\%\\_off%', 'ILIKE pattern trims and escapes wildcards')
  const orFilter = buildTaskTextSearchOrFilter('foo, bar(1) "baz" %')
  const expectedOrFilter = 'title.ilike."%foo, bar(1) \\"baz\\" \\\\%%",description.ilike."%foo, bar(1) \\"baz\\" \\\\%%"'
  assert(
    orFilter === expectedOrFilter,
    `Unexpected .or() filter: ${orFilter}`
  )
  console.log('[PASS] 6. Search escaping protects LIKE wildcards and PostgREST .or() syntax')

  // 7. chunkArray
  const ids = Array.from({ length: 120 }, (_, i) => `id-${i}`)
  const chunks = chunkArray(ids, 50)
  assert(chunks.length === 3 && chunks[0].length === 50 && chunks[1].length === 50 && chunks[2].length === 20, 'chunkArray should split 120 items into 50, 50, 20')
  assert(chunkArray([], 50).length === 0, 'chunkArray of empty array is empty')
  console.log('[PASS] 7. chunkArray splits oversized ID arrays cleanly')

  // 8. applyTaskPatchToList & upsertTaskInList & mergeOverdueTasks
  const baseTask: Task = {
    id: 't-1',
    user_id: 'u-1',
    title: 'Overdue report',
    description: null,
    date: '2026-12-06',
    completed: false,
    order_index: 0,
    recurrence: null,
    created_at: '2026-12-01T00:00:00Z',
    reminder_time: null,
    version: 2,
    tags: [{ id: 'tag-1', user_id: 'u-1', name: 'Work', color: '#000', created_at: '2026-12-01T00:00:00Z' }],
    subtasks: [{ id: 'sub-1', task_id: 't-1', title: 'Draft', completed: false, order_index: 0, created_at: '2026-12-01T00:00:00Z' }],
  }
  const patched = applyTaskPatchToList([baseTask], 't-1', { completed: true, version: 3 })
  assert(patched[0].completed === true && patched[0].tags?.length === 1 && patched[0].subtasks?.length === 1, 'Patch should preserve tags and subtasks when omitted')

  const staleRejected = upsertTaskInList(patched, { ...baseTask, title: 'Stale', version: 2 })
  assert(staleRejected[0].title === 'Overdue report', 'upsertTaskInList should reject stale lower version by default')
  const rollbackApplied = upsertTaskInList(patched, baseTask, { allowLowerVersion: true })
  assert(rollbackApplied[0].version === 2 && rollbackApplied[0].completed === false, 'Rollback should allow restoring lower version')

  const mergedOverdue = mergeOverdueTasks(
    [baseTask, { ...baseTask, id: 't-2', date: '2026-12-05', title: 'Deleted task' }],
    [{ ...baseTask, completed: true }],
    '2026-12-08',
    new Set(['t-2'])
  )
  assert(mergedOverdue.length === 0, 'mergeOverdueTasks should exclude completed primary tasks and deleted tombstones')

  const orderedOverdue = mergeOverdueTasks(
    [
      { ...baseTask, id: 'later', date: '2026-12-07' },
      { ...baseTask, id: 'earlier', date: '2026-12-04' },
    ],
    [],
    '2026-12-08'
  )
  assert(orderedOverdue[0].id === 'earlier' && orderedOverdue[1].id === 'later', 'mergeOverdueTasks should sort chronologically by date')
  console.log('[PASS] 8. Slice patch, upsert version guard, and overdue merging work deterministically')

  // 9. getLocalDateStr & attachAbortSignal
  const localMorning = new Date(2026, 11, 15, 0, 30, 0)
  assert(getLocalDateStr(localMorning) === '2026-12-15', `Expected 2026-12-15, got ${getLocalDateStr(localMorning)}`)

  let attachedSignal: AbortSignal | undefined
  const controller = new AbortController()
  const mockQuery = {
    abortSignal(signal: AbortSignal) {
      attachedSignal = signal
      return this
    },
  }
  const returned = attachAbortSignal(mockQuery, controller.signal)
  assert(returned === mockQuery && attachedSignal === controller.signal, 'attachAbortSignal should attach signal when supported')
  const plainQuery = { plain: true }
  assert(attachAbortSignal(plainQuery, controller.signal) === plainQuery, 'attachAbortSignal should pass through unsupported queries')
  console.log('[PASS] 9. getLocalDateStr and attachAbortSignal behave cleanly')

  console.log('All taskSlices unit tests passed!')
}

runTests()
