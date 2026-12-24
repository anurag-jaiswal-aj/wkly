import {
  computeScheduleExecutionSummary,
  computeWeeklyScheduleSummary,
  createTimeBlock,
  deleteTimeBlock,
  detectTimeBlockConflicts,
  findNextFreeSlot,
  formatMinutesOfDay,
  getTimeBlocksStorageKey,
  getWeekDayStrings,
  loadTimeBlocks,
  saveTimeBlocks,
  sanitizeTimeBlock,
  stepCalendarDate,
  updateTimeBlock,
} from './timeBlocks'

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`)
  }
}

function assertEqual<T>(actual: T, expected: T, message: string) {
  if (actual !== expected) {
    throw new Error(`Assertion failed: ${message}. Expected ${String(expected)}, got ${String(actual)}`)
  }
}

function createMemoryStorage() {
  const map = new Map<string, string>()
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v)
    },
  }
}

console.log('=== Time Blocks Unit Tests ===')

// 1. Create, update, delete, format, and validation
const b1 = createTimeBlock({ taskId: 't1', date: '2026-12-16', startMinutes: 540, durationMinutes: 60 })
assertEqual(formatMinutesOfDay(b1.startMinutes), '09:00', 'Formats 540 as 09:00')
const updated = updateTimeBlock([b1], b1.id, { startMinutes: 600, durationMinutes: 45 })
assertEqual(updated[0].startMinutes, 600, 'Updates startMinutes')
assertEqual(updated[0].durationMinutes, 45, 'Updates durationMinutes')
assertEqual(deleteTimeBlock(updated, b1.id).length, 0, 'Deletes block')
assertEqual(sanitizeTimeBlock({ id: 'x', taskId: 't1', date: '2026-02-31', startMinutes: 0, durationMinutes: 30 }), null, 'Rejects invalid calendar date')
assertEqual(sanitizeTimeBlock({ id: 'x', taskId: 't1', date: '2026-12-16', startMinutes: 1500, durationMinutes: 30 }), null, 'Rejects startMinutes > 1439')
console.log('[PASS] 1. Create, update, delete, format, and validation')

// 2. Overlap, capacity, deleted, and completed conflict detection
const b2 = createTimeBlock({ taskId: 't2', date: '2026-12-16', startMinutes: 570, durationMinutes: 60 })
const bDeleted = createTimeBlock({ taskId: 't-gone', date: '2026-12-16', startMinutes: 700, durationMinutes: 30 })
const tasksMap = new Map([
  ['t1', { id: 't1', completed: false }],
  ['t2', { id: 't2', completed: true }],
])
const conflicts = detectTimeBlockConflicts(
  [b1, b2, bDeleted],
  tasksMap,
  120,
  new Date('2026-12-16T08:00:00')
)
assert(conflicts.overlappingBlockIds.has(b1.id) && conflicts.overlappingBlockIds.has(b2.id), 'Detects overlapping blocks')
assert(conflicts.overCapacity, '150m > 120m is overCapacity')
assert(conflicts.deletedTaskBlockIds.has(bDeleted.id), 'Detects deleted task')
assert(conflicts.completedTaskBlockIds.has(b2.id), 'Detects completed task')
console.log('[PASS] 2. Overlap, capacity, deleted, and completed conflict detection')

// 3. Planned vs actual summary
const summary = computeScheduleExecutionSummary(
  [b1, b2],
  tasksMap,
  [{ id: 't3', completed: false }],
  [{ id: 's1', date: '2026-12-16', durationSeconds: 1500, taskId: 't1', completedAtMs: 1000 }],
  { t3: 45 },
  '2026-12-16'
)
assertEqual(summary.totalScheduledMinutes, 120, 'Total scheduled 120m')
assertEqual(summary.completedScheduledMinutes, 60, 'Completed scheduled 60m')
assertEqual(summary.actualFocusMinutes, 25, 'Actual focus 25m')
assertEqual(summary.unscheduledEstimatedMinutes, 45, 'Unscheduled est 45m')
console.log('[PASS] 3. Planned vs actual summary')

// 4. Per-user persistence & malformed recovery
const storage = createMemoryStorage()
const keyA = getTimeBlocksStorageKey('user-a')
const keyB = getTimeBlocksStorageKey('user-b')
saveTimeBlocks(storage, keyA, [b1])
assertEqual(loadTimeBlocks(storage, keyA).length, 1, 'User A loads 1 block')
assertEqual(loadTimeBlocks(storage, keyB).length, 0, 'User B isolated')
assertEqual(loadTimeBlocks({ getItem: () => '{bad' }, keyA).length, 0, 'Malformed JSON returns []')
console.log('[PASS] 4. Per-user persistence & malformed recovery')

// 5. Week day strings (Monday/Sunday, year boundary) & weekly summary
const monWeek = getWeekDayStrings('2026-12-31', 1)
assertEqual(monWeek[0], '2026-12-28', 'Monday-start crosses year boundary')
assertEqual(monWeek[6], '2027-01-03', 'Sunday end in 2027')
const sunWeek = getWeekDayStrings('2026-12-31', 0)
assertEqual(sunWeek[0], '2026-12-27', 'Sunday-start week')

const wSummary = computeWeeklyScheduleSummary(
  ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20'],
  [b1, b2],
  tasksMap,
  [{ id: 't3', completed: false }],
  [{ id: 's1', date: '2026-12-16', durationSeconds: 1500, taskId: 't1', completedAtMs: 1000 }],
  { t3: 45 },
  90,
  new Date('2026-12-16T08:00:00')
)
assertEqual(wSummary.totalScheduledMinutes, 120, 'Weekly scheduled 120m')
assertEqual(wSummary.overloadedDaysCount, 1, '1 overloaded day (120m > 90m)')
assertEqual(wSummary.underutilizedDaysCount, 6, '6 underutilized days')
assertEqual(wSummary.actualFocusMinutes, 25, 'Weekly actual focus 25m')
console.log('[PASS] 5. Week day strings & weekly schedule summary')

// 6. Date navigation & week boundaries
{
  assertEqual(stepCalendarDate('2026-12-31', 1), '2027-01-01', 'stepCalendarDate crosses year boundary')
  assertEqual(stepCalendarDate('2024-02-28', 1), '2024-02-29', 'stepCalendarDate handles leap day')
  assertEqual(stepCalendarDate('2026-12-16', -7), '2026-12-09', 'stepCalendarDate steps back 1 week')
  const fallback = stepCalendarDate('invalid', 0)
  assert(/^\d{4}-\d{2}-\d{2}$/.test(fallback), 'stepCalendarDate falls back to valid date')
  console.log('[PASS] 6. stepCalendarDate handles month/year/leap-day boundaries and invalid input')
}

// 7. findNextFreeSlot & conflict boundaries
{
  const b1 = createTimeBlock({ taskId: 't1', date: '2026-12-16', startMinutes: 540, durationMinutes: 60 })
  const b2 = createTimeBlock({ taskId: 't2', date: '2026-12-16', startMinutes: 600, durationMinutes: 30 })
  const nextSlot = findNextFreeSlot([b1, b2], '2026-12-16', 30, 540)
  assertEqual(nextSlot, 630, 'findNextFreeSlot skips occupied 09:00-10:30 to 10:30')

  const tasksMap = new Map([
    ['t1', { id: 't1', completed: false }],
    ['t2', { id: 't2', completed: false }],
  ])
  const touchingConflicts = detectTimeBlockConflicts(
    [b1, b2],
    tasksMap,
    90,
    new Date(2026, 11, 16, 10, 15, 0)
  )
  assertEqual(touchingConflicts.overlappingBlockIds.size, 0, 'Touching blocks do not overlap')
  assertEqual(touchingConflicts.overCapacity, false, 'Exact capacity is not overCapacity')
  assert(touchingConflicts.pastBlockIds.has(b1.id), 'Ended block is marked past')
  assert(!touchingConflicts.pastBlockIds.has(b2.id), 'In-progress block is not marked past')
  console.log('[PASS] 7. findNextFreeSlot & detectTimeBlockConflicts handle touching, capacity, and past blocks')
}

// 8. Invalid date fallback & account-scoped storage isolation
{
  const created = createTimeBlock({ taskId: 't1', date: '', startMinutes: -10, durationMinutes: 999 })
  assert(/^\d{4}-\d{2}-\d{2}$/.test(created.date), 'createTimeBlock normalizes empty date')
  assertEqual(created.startMinutes, 0, 'createTimeBlock clamps negative startMinutes')
  assertEqual(created.durationMinutes, 480, 'createTimeBlock clamps excessive durationMinutes')

  const storage = createMemoryStorage()
  const keyA = getTimeBlocksStorageKey('user-a')
  const keyB = getTimeBlocksStorageKey('user-b')
  assert(keyA !== keyB, 'Storage keys are isolated per user')
  assertEqual(getTimeBlocksStorageKey(null), 'wkly_time_blocks_anon', 'Logged-out key uses anon')
  saveTimeBlocks(storage, keyA, [created])
  assertEqual(loadTimeBlocks(storage, keyB).length, 0, 'User B does not see User A blocks')
  console.log('[PASS] 8. Invalid date recovery & account-scoped storage isolation')
}

// 9. findNextFreeSlot returns null on a completely occupied day instead of clamping to 1439
{
  const fullDayBlocks = [
    createTimeBlock({ taskId: 'f1', date: '2026-12-16', startMinutes: 0, durationMinutes: 480 }),
    createTimeBlock({ taskId: 'f2', date: '2026-12-16', startMinutes: 480, durationMinutes: 480 }),
    createTimeBlock({ taskId: 'f3', date: '2026-12-16', startMinutes: 960, durationMinutes: 480 }),
  ]
  assertEqual(
    findNextFreeSlot(fullDayBlocks, '2026-12-16', 30, 540),
    null,
    'Fully occupied day must return null instead of clamping to 1439'
  )
  const almostFullBlocks = [
    createTimeBlock({ taskId: 'a1', date: '2026-12-16', startMinutes: 1410, durationMinutes: 30 }),
  ]
  assertEqual(
    findNextFreeSlot(almostFullBlocks, '2026-12-16', 60, 1400),
    null,
    'Block that cannot fit before midnight must return null'
  )
  console.log('[PASS] 9. findNextFreeSlot returns null when day has no free slot')
}

// 10. Scheduled task badge formatting & date-scoped block lookup
{
  const blk = createTimeBlock({ taskId: 'task-badge-1', date: '2026-12-24', startMinutes: 540, durationMinutes: 60 })
  const blocks = [blk]
  const matchSameDay = blocks.filter((b) => b.date === '2026-12-24').find((b) => b.taskId === 'task-badge-1') ?? null
  assert(matchSameDay !== null, 'Block matches task on same date')
  assertEqual(
    `${formatMinutesOfDay(matchSameDay!.startMinutes)} · ${matchSameDay!.durationMinutes}m`,
    '09:00 · 60m',
    'Formatted scheduled-time badge matches 24h start and duration'
  )
  const matchOtherDay = blocks.filter((b) => b.date === '2026-12-25').find((b) => b.taskId === 'task-badge-1') ?? null
  assertEqual(matchOtherDay, null, 'Block on another date does not match')
  const matchUnscheduled = blocks.filter((b) => b.date === '2026-12-24').find((b) => b.taskId === 'task-unscheduled') ?? null
  assertEqual(matchUnscheduled, null, 'Unscheduled task has no matching block')

  const rescheduled = updateTimeBlock(blocks, blk.id, { startMinutes: 870, durationMinutes: 45 })
  const updatedMatch = rescheduled.find((b) => b.taskId === 'task-badge-1')!
  assertEqual(
    `${formatMinutesOfDay(updatedMatch.startMinutes)} · ${updatedMatch.durationMinutes}m`,
    '14:30 · 45m',
    'Rescheduled block updates formatted badge'
  )
  const removed = deleteTimeBlock(rescheduled, blk.id)
  assertEqual(removed.find((b) => b.taskId === 'task-badge-1') ?? null, null, 'Removed block clears badge')
  console.log('[PASS] 10. Scheduled task badge formatting & date-scoped block lookup')
}

console.log('\nAll 10 time blocks tests passed!')
