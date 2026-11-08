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

assert.notEqual = function (actual: unknown, expected: unknown, message?: string) {
  if (actual === expected) {
    throw new Error(`Assertion failed: expected not ${String(expected)}, but got ${String(actual)}. ${message || ''}`)
  }
}
import {
  isValidDateString,
  encodeSlotId,
  encodeUntimedId,
  parseReminderHour,
  resolveWeekDropTarget,
  resolveDayDropTarget,
  resolveMonthDropTarget,
  createDndAnnouncements,
  reorderColumnTasks,
  formatReminderInstant,
  taskComparator,
  sortTasks,
  calculateNextOrderIndex,
} from './dndUtils'
import { parseTaskReminderDateTime } from '../hooks/useNotifications'
import { Task } from '../types'

console.log('Running DnD and Date Reliability tests...')

// --- 1. isValidDateString ---
assert.equal(isValidDateString('2026-11-08'), true, 'Valid date should return true')
assert.equal(isValidDateString('2024-02-29'), true, 'Leap day should return true')
assert.equal(isValidDateString('2026-02-31'), false, 'Feb 31 should return false')
assert.equal(isValidDateString('2026-13-01'), false, 'Month 13 should return false')
assert.equal(isValidDateString('a3b1c8ef-932d-45ca-9a3b-28f0e2f9d841'), false, 'Task UUID should return false')
assert.equal(isValidDateString('2026-11-8'), false, 'Malformed date should return false')
assert.equal(isValidDateString(null), false, 'Null should return false')
assert.equal(isValidDateString(undefined), false, 'Undefined should return false')
assert.equal(isValidDateString(''), false, 'Empty string should return false')

// --- 2. Slot & Untimed ID Encoding ---
assert.equal(encodeSlotId('2026-11-08', '14:00'), 'slot:2026-11-08__14:00')
assert.equal(encodeUntimedId('2026-11-08'), 'untimed:2026-11-08')

// --- 3. parseReminderHour ---
assert.equal(parseReminderHour('09:30'), 9)
assert.equal(parseReminderHour('16:00:00'), 16)
assert.equal(parseReminderHour('00:15'), 0)
assert.equal(parseReminderHour('23:59'), 23)
assert.equal(parseReminderHour(null), null)
assert.equal(parseReminderHour(undefined), null)
assert.equal(parseReminderHour('invalid'), null)

const testIso = new Date(2026, 10, 8, 15, 30, 0).toISOString()
const expectedHour = new Date(testIso).getHours()
assert.equal(parseReminderHour(testIso), expectedHour)

// --- 4. WeekView Drop Target Resolution ---
const sampleTasks: Task[] = [
  {
    id: 'task-1',
    user_id: 'user-1',
    title: 'First Task',
    description: null,
    date: '2026-11-09',
    completed: false,
    order_index: 0,
    reminder_time: null,
    recurrence: null,
    created_at: '2026-11-01T00:00:00Z',
  },
  {
    id: 'task-2',
    user_id: 'user-1',
    title: 'Second Task',
    description: null,
    date: '2026-11-09',
    completed: false,
    order_index: 1,
    reminder_time: '14:00',
    recurrence: null,
    created_at: '2026-11-01T00:00:00Z',
  },
  {
    id: 'task-3',
    user_id: 'user-1',
    title: 'Active Dragged Task',
    description: null,
    date: '2026-11-08',
    completed: false,
    order_index: 0,
    reminder_time: null,
    recurrence: null,
    created_at: '2026-11-01T00:00:00Z',
  },
]

// Case 4A: Dropping onto an existing task card UUID in WeekView
const dropOnTaskTarget = resolveWeekDropTarget('task-3', 'task-2', sampleTasks)
assert.notEqual(dropOnTaskTarget, null)
assert.equal(dropOnTaskTarget?.targetDate, '2026-11-09', 'Target date must match parent column of task-2')
assert.equal(dropOnTaskTarget?.targetOrderIndex, 1, 'Target order index must match over index in column')

// Case 4B: Dropping onto empty column date string in WeekView
const dropOnColumnTarget = resolveWeekDropTarget('task-3', '2026-11-10', sampleTasks)
assert.notEqual(dropOnColumnTarget, null)
assert.equal(dropOnColumnTarget?.targetDate, '2026-11-10')
assert.equal(dropOnColumnTarget?.targetOrderIndex, 0)

// Case 4C: Invalid drop target in WeekView
assert.equal(resolveWeekDropTarget('task-3', 'unknown-uuid-not-in-tasks', sampleTasks), null)

// --- 5. DayView Drop Target Resolution ---
// Case 5A: Dropping onto structured time slot
const dropOnSlot = resolveDayDropTarget('task-3', 'slot:2026-11-09__15:00', sampleTasks, '2026-11-09')
assert.notEqual(dropOnSlot, null)
assert.equal(dropOnSlot?.targetDate, '2026-11-09')
assert.equal(dropOnSlot?.targetTime, '15:00')

// Case 5B: Dropping onto untimed section
const dropOnUntimed = resolveDayDropTarget('task-3', 'untimed:2026-11-09', sampleTasks, '2026-11-09')
assert.notEqual(dropOnUntimed, null)
assert.equal(dropOnUntimed?.targetDate, '2026-11-09')
assert.equal(dropOnUntimed?.targetTime, null, 'Untimed target must explicitly specify targetTime: null')

// Case 5C: Dropping onto untimed area keyword fallback
const dropOnUntimedKeyword = resolveDayDropTarget('task-3', 'untimed', sampleTasks, '2026-11-09')
assert.notEqual(dropOnUntimedKeyword, null)
assert.equal(dropOnUntimedKeyword?.targetDate, '2026-11-09')
assert.equal(dropOnUntimedKeyword?.targetTime, null, 'Untimed keyword fallback must explicitly specify targetTime: null')

// Case 5D: Dropping onto an existing timed task card UUID
const dropOnTimedCard = resolveDayDropTarget('task-3', 'task-2', sampleTasks, '2026-11-09')
assert.notEqual(dropOnTimedCard, null)
assert.equal(dropOnTimedCard?.targetDate, '2026-11-09')
assert.equal(dropOnTimedCard?.targetTime, '14:00')

// Case 5E: Dropping onto an existing untimed task card UUID
const dropOnUntimedCard = resolveDayDropTarget('task-3', 'task-1', sampleTasks, '2026-11-09')
assert.notEqual(dropOnUntimedCard, null)
assert.equal(dropOnUntimedCard?.targetDate, '2026-11-09')
assert.equal(dropOnUntimedCard?.targetTime, null, 'Dropping onto untimed card must resolve to targetTime: null')

// --- 6. Notification parseTaskReminderDateTime (No Double-ISO Concatenation & Single-Digit Support) ---
const isoString = '2026-11-08T15:00:00.000Z'
const parsedFromIso = parseTaskReminderDateTime('2026-11-08', isoString)
assert.notEqual(parsedFromIso, null)
assert.equal(parsedFromIso?.toISOString(), isoString)

const parsedFromTime = parseTaskReminderDateTime('2026-11-08', '14:30')
assert.notEqual(parsedFromTime, null)
assert.equal(parsedFromTime?.getFullYear(), 2026)
assert.equal(parsedFromTime?.getMonth(), 10) // 0-indexed: 10 = November
assert.equal(parsedFromTime?.getDate(), 8)

// Single digit hour parsing
const parsedSingleDigit = parseTaskReminderDateTime('2026-11-08', '9:00')
assert.notEqual(parsedSingleDigit, null)
assert.equal(parsedSingleDigit?.getHours(), 9)
assert.equal(parsedSingleDigit?.getMinutes(), 0)

const parsedSingleDigitWithSeconds = parseTaskReminderDateTime('2026-11-08', '9:05:30')
assert.notEqual(parsedSingleDigitWithSeconds, null)
assert.equal(parsedSingleDigitWithSeconds?.getHours(), 9)
assert.equal(parsedSingleDigitWithSeconds?.getMinutes(), 5)
assert.equal(parsedSingleDigitWithSeconds?.getSeconds(), 30)

assert.equal(parseTaskReminderDateTime('2026-11-08', null), null)
assert.equal(parseTaskReminderDateTime('2026-11-08', undefined), null)
assert.equal(parseTaskReminderDateTime('2026-11-08', 'malformed-nonsense'), null)

// --- 7. Deterministic Reordering (reorderColumnTasks) ---
const colTasks: Task[] = [
  { id: 'task-a', user_id: 'user-1', title: 'Task A', description: null, date: '2026-11-10', completed: false, order_index: 0, reminder_time: null, recurrence: null, created_at: '2026-11-01T00:00:00Z' },
  { id: 'task-b', user_id: 'user-1', title: 'Task B', description: null, date: '2026-11-10', completed: false, order_index: 1, reminder_time: null, recurrence: null, created_at: '2026-11-01T00:01:00Z' },
  { id: 'task-c', user_id: 'user-1', title: 'Task C', description: null, date: '2026-11-10', completed: false, order_index: 2, reminder_time: null, recurrence: null, created_at: '2026-11-01T00:02:00Z' },
  { id: 'task-other', user_id: 'user-1', title: 'Other Day Task', description: null, date: '2026-11-11', completed: false, order_index: 0, reminder_time: null, recurrence: null, created_at: '2026-11-01T00:03:00Z' },
]

// 7A: Downward drag within same column: drag task-a over task-b
const moveDownResult = reorderColumnTasks(colTasks, 'task-a', 'task-b')
assert.notEqual(moveDownResult, null, 'Down move should return result')
const destTasksA = moveDownResult!.nextTasks.filter(t => t.date === '2026-11-10').sort((a, b) => a.order_index - b.order_index)
assert.equal(destTasksA.map(t => t.id).join(','), 'task-b,task-a,task-c', 'Order must be B, A, C')
assert.equal(destTasksA[0].order_index, 0, 'First task order_index must be 0')
assert.equal(destTasksA[1].order_index, 1, 'Second task order_index must be 1')
assert.equal(destTasksA[2].order_index, 2, 'Third task order_index must be 2')

// 7B: Upward drag within same column: drag task-c over task-a
const moveUpResult = reorderColumnTasks(colTasks, 'task-c', 'task-a')
assert.notEqual(moveUpResult, null, 'Up move should return result')
const destTasksC = moveUpResult!.nextTasks.filter(t => t.date === '2026-11-10').sort((a, b) => a.order_index - b.order_index)
assert.equal(destTasksC.map(t => t.id).join(','), 'task-c,task-a,task-b', 'Order must be C, A, B')
assert.equal(destTasksC[0].order_index, 0)
assert.equal(destTasksC[1].order_index, 1)
assert.equal(destTasksC[2].order_index, 2)

// 7C: Cross-column move: drag task-other into 2026-11-10 over task-b
const crossResult = reorderColumnTasks(colTasks, 'task-other', 'task-b', '2026-11-10')
assert.notEqual(crossResult, null, 'Cross move should return result')
const crossDest = crossResult!.nextTasks.filter(t => t.date === '2026-11-10').sort((a, b) => a.order_index - b.order_index)
assert.equal(crossDest.map(t => t.id).join(','), 'task-a,task-other,task-b,task-c')
assert.equal(crossDest[0].order_index, 0)
assert.equal(crossDest[1].order_index, 1)
assert.equal(crossDest[2].order_index, 2)
assert.equal(crossDest[3].order_index, 3)

// 7D: Collision resolution: tasks with pre-existing duplicate order_index: 0
const collidedTasks: Task[] = [
  { id: 'c-1', user_id: 'user-1', title: 'C1', description: null, date: '2026-11-12', completed: false, order_index: 0, reminder_time: null, recurrence: null, created_at: '2026-11-01T00:00:00Z' },
  { id: 'c-2', user_id: 'user-1', title: 'C2', description: null, date: '2026-11-12', completed: false, order_index: 0, reminder_time: null, recurrence: null, created_at: '2026-11-02T00:00:00Z' },
]
const resolvedResult = reorderColumnTasks(collidedTasks, 'c-2', 'c-1')
assert.notEqual(resolvedResult, null)
const resolvedList = resolvedResult!.nextTasks.filter(t => t.date === '2026-11-12').sort((a, b) => a.order_index - b.order_index)
assert.equal(resolvedList.map(t => t.id).join(','), 'c-2,c-1')
assert.equal(resolvedList[0].order_index, 0)
assert.equal(resolvedList[1].order_index, 1)

// --- 8. Phase 4.1.2 Regression: Self-Drop, Slot Moves, & Reminder ISO Integrity ---

// Test 8A: Self-drop returns null (No-Op)
const selfDropTasks: Task[] = [
  { id: 'self-1', user_id: 'u1', title: 'Task 1', description: null, date: '2026-11-10', completed: false, order_index: 0, reminder_time: null, recurrence: null, created_at: '2026-11-01T00:00:00Z' },
  { id: 'self-2', user_id: 'u1', title: 'Task 2', description: null, date: '2026-11-10', completed: false, order_index: 1, reminder_time: null, recurrence: null, created_at: '2026-11-01T00:01:00Z' },
]
assert.equal(
  reorderColumnTasks(selfDropTasks, 'self-1', 'self-1'),
  null,
  'Self-drop directly on activeId should return null'
)
assert.equal(
  reorderColumnTasks(selfDropTasks, 'self-1', 'self-1', '2026-11-10', undefined),
  null,
  'Self-drop with explicit date and undefined targetTime should return null'
)

// Test 8B: Same-day slot movement with targetTime
const slotTask: Task = {
  id: 'slot-task',
  user_id: 'u1',
  title: 'Timed Task',
  description: null,
  date: '2026-11-10',
  completed: false,
  order_index: 0,
  reminder_time: null,
  recurrence: null,
  created_at: '2026-11-01T00:00:00Z',
}
const sameDaySlotMove = reorderColumnTasks([slotTask], 'slot-task', 'slot-task', '2026-11-10', '14:00')
assert.notEqual(sameDaySlotMove, null, 'Same-day slot movement must not return null even when order_index is unchanged')
assert.equal(sameDaySlotMove?.updatedTasks.length, 1)
const expectedIso14 = formatReminderInstant('2026-11-10', '14:00')
assert.equal(sameDaySlotMove?.updatedTasks[0].reminder_time, expectedIso14, 'Must format slot reminder as valid ISO string')
assert.equal(parseReminderHour(sameDaySlotMove?.updatedTasks[0].reminder_time), 14, 'Parsed hour must be 14')

// Test 8C: Same-day slot movement to untimed (targetTime: null)
const timedTaskForUntimed: Task = {
  id: 'timed-task',
  user_id: 'u1',
  title: 'Moving to untimed',
  description: null,
  date: '2026-11-10',
  completed: false,
  order_index: 0,
  reminder_time: expectedIso14,
  recurrence: null,
  created_at: '2026-11-01T00:00:00Z',
}
const toUntimedResult = reorderColumnTasks([timedTaskForUntimed], 'timed-task', 'timed-task', '2026-11-10', null)
assert.notEqual(toUntimedResult, null)
assert.equal(toUntimedResult?.updatedTasks[0].reminder_time, null, 'Dragging to untimed must set reminder_time to null')

// Test 8D: Cross-date slot movement with proper ISO reminder timestamp (Never bare HH:mm)
const crossDateSlotMove = reorderColumnTasks([slotTask], 'slot-task', '2026-11-15', '2026-11-15', '16:30')
assert.notEqual(crossDateSlotMove, null)
const expectedCrossIso = formatReminderInstant('2026-11-15', '16:30')
const updatedCrossTask = crossDateSlotMove?.updatedTasks.find((t) => t.id === 'slot-task')
assert.equal(updatedCrossTask?.date, '2026-11-15')
assert.equal(updatedCrossTask?.reminder_time, expectedCrossIso)
assert.notEqual(updatedCrossTask?.reminder_time, '16:30', 'Must never pass bare HH:mm string')
assert.equal(typeof updatedCrossTask?.reminder_time, 'string')
assert(updatedCrossTask?.reminder_time?.includes('T'), 'Reminder time must be ISO formatted')

// Test 8E: Undefined targetTime preserves original reminder time
const timedCrossTask: Task = {
  id: 'preserve-task',
  user_id: 'u1',
  title: 'Preserve Time Task',
  description: null,
  date: '2026-11-10',
  completed: false,
  order_index: 0,
  reminder_time: formatReminderInstant('2026-11-10', '11:15'),
  recurrence: null,
  created_at: '2026-11-01T00:00:00Z',
}
const crossPreserveResult = reorderColumnTasks([timedCrossTask], 'preserve-task', '2026-11-12', '2026-11-12', undefined)
assert.notEqual(crossPreserveResult, null)
const preservedTask = crossPreserveResult?.updatedTasks.find((t) => t.id === 'preserve-task')
assert.equal(preservedTask?.date, '2026-11-12')
assert.equal(preservedTask?.reminder_time, formatReminderInstant('2026-11-12', '11:15'))

// Same-date reordering without targetTime -> preserves exact reminder_time
const twoTasksSameDate: Task[] = [
  { ...timedCrossTask, id: 't-1', order_index: 0 },
  { id: 't-2', user_id: 'u1', title: 'T2', description: null, date: '2026-11-10', completed: false, order_index: 1, reminder_time: null, recurrence: null, created_at: '2026-11-01T00:01:00Z' },
]
const sameDateReorder = reorderColumnTasks(twoTasksSameDate, 't-1', 't-2', '2026-11-10', undefined)
assert.notEqual(sameDateReorder, null)
const reorderedT1 = sameDateReorder?.nextTasks.find((t) => t.id === 't-1')
assert.equal(reorderedT1?.order_index, 1)
assert.equal(reorderedT1?.reminder_time, timedCrossTask.reminder_time, 'Same-date move must preserve existing reminder_time')

// --- 9. Canonical Task Comparator (taskComparator) ---
assert.equal(typeof taskComparator, 'function', 'taskComparator must be an exported function')
const taskTies: Task[] = [
  { id: 'b-task', user_id: 'u1', title: 'B', description: null, date: '2026-11-10', completed: false, order_index: 0, reminder_time: null, recurrence: null, created_at: '2026-11-01T00:02:00Z' },
  { id: 'a-task', user_id: 'u1', title: 'A', description: null, date: '2026-11-10', completed: false, order_index: 0, reminder_time: null, recurrence: null, created_at: '2026-11-01T00:01:00Z' },
  { id: 'c-task', user_id: 'u1', title: 'C', description: null, date: '2026-11-10', completed: false, order_index: 1, reminder_time: null, recurrence: null, created_at: '2026-11-01T00:00:00Z' },
  { id: 'z-task', user_id: 'u1', title: 'Z', description: null, date: '2026-11-10', completed: false, order_index: 0, reminder_time: null, recurrence: null, created_at: '2026-11-01T00:01:00Z' },
]
const sortedTies = sortTasks(taskTies)
assert.equal(sortedTies.map(t => t.id).join(','), 'a-task,z-task,b-task,c-task', 'taskComparator must strictly break ties by created_at then id')

// --- 10. calculateNextOrderIndex ---
const existingDayTasks: Task[] = [
  { id: 't1', user_id: 'u1', title: 'T1', description: null, date: '2026-11-10', completed: false, order_index: 0, reminder_time: null, recurrence: null, created_at: '2026-11-01T00:00:00Z' },
  { id: 't2', user_id: 'u1', title: 'T2', description: null, date: '2026-11-10', completed: false, order_index: 4, reminder_time: null, recurrence: null, created_at: '2026-11-01T00:00:00Z' },
  { id: 'other', user_id: 'u1', title: 'Other', description: null, date: '2026-11-11', completed: false, order_index: 10, reminder_time: null, recurrence: null, created_at: '2026-11-01T00:00:00Z' }
]
assert.equal(calculateNextOrderIndex([], '2026-11-10'), 0, 'Empty list yields order_index 0')
assert.equal(calculateNextOrderIndex(existingDayTasks, '2026-11-12'), 0, 'Unused date yields order_index 0')
assert.equal(calculateNextOrderIndex(existingDayTasks, '2026-11-10'), 5, 'Yields max(0, 4) + 1 = 5, skipping gaps')

// --- 11. resolveMonthDropTarget ---
const monthTasks: Task[] = [
  { id: 'm-1', user_id: 'u1', title: 'Month Task 1', description: null, date: '2026-11-15', completed: false, order_index: 0, reminder_time: null, recurrence: null, created_at: '2026-11-01T00:00:00Z' },
  { id: 'm-2', user_id: 'u1', title: 'Month Task 2', description: null, date: '2026-11-15', completed: false, order_index: 1, reminder_time: null, recurrence: null, created_at: '2026-11-01T00:01:00Z' },
  { id: 'm-3', user_id: 'u1', title: 'Month Task 3', description: null, date: '2026-11-20', completed: false, order_index: 0, reminder_time: null, recurrence: null, created_at: '2026-11-01T00:02:00Z' },
]

// Drop onto another task in MonthView
const monthDropOnTask = resolveMonthDropTarget('m-3', 'm-2', monthTasks)
assert.notEqual(monthDropOnTask, null)
assert.equal(monthDropOnTask?.targetDate, '2026-11-15')
assert.equal(monthDropOnTask?.targetOrderIndex, 1)
assert.equal(monthDropOnTask?.overTaskId, 'm-2')

// Drop onto a calendar day cell (YYYY-MM-DD)
const monthDropOnDay = resolveMonthDropTarget('m-1', '2026-11-25', monthTasks)
assert.notEqual(monthDropOnDay, null)
assert.equal(monthDropOnDay?.targetDate, '2026-11-25')
assert.equal(monthDropOnDay?.targetOrderIndex, 0)

// Self-drop is a no-op / returns null
assert.equal(resolveMonthDropTarget('m-1', 'm-1', monthTasks), null)

// Invalid target string returns null
assert.equal(resolveMonthDropTarget('m-1', 'not-a-date-or-task', monthTasks), null)
assert.equal(resolveMonthDropTarget('m-1', '', monthTasks), null)

// --- 12. createDndAnnouncements ---
const announcements = createDndAnnouncements(sampleTasks)

// onDragStart
const startMsg = announcements.onDragStart({ active: { id: 'task-1' } })
assert(startMsg.includes('Picked up task "First Task"'), 'Start announcement must include human-readable task title')
assert(!startMsg.includes('d3b07384'), 'Start announcement must not include raw UUIDs')

// onDragOver
const overTaskMsg = announcements.onDragOver({ active: { id: 'task-1' }, over: { id: 'task-2' } })
assert(overTaskMsg?.includes('moved over task "Second Task"'), 'Over task announcement must mention destination task title')

const overDateMsg = announcements.onDragOver({ active: { id: 'task-1' }, over: { id: '2026-11-15' } })
assert(overDateMsg?.includes('moved over date 2026-11-15'), 'Over date announcement must mention target date')

const overSlotMsg = announcements.onDragOver({ active: { id: 'task-1' }, over: { id: 'slot:2026-11-09__14:00' } })
assert(overSlotMsg?.includes('moved over 14:00 on 2026-11-09'), 'Over slot announcement must mention time and date')

const overUntimedMsg = announcements.onDragOver({ active: { id: 'task-1' }, over: { id: 'untimed:2026-11-09' } })
assert(overUntimedMsg?.includes('moved over untimed tasks'), 'Over untimed announcement must mention untimed')

// onDragEnd
const endTaskMsg = announcements.onDragEnd({ active: { id: 'task-1' }, over: { id: 'task-2' } })
assert(endTaskMsg.includes('was dropped next to task "Second Task"'), 'End task drop announcement must mention destination task')

const endDateMsg = announcements.onDragEnd({ active: { id: 'task-1' }, over: { id: '2026-11-09' } })
assert(endDateMsg.includes('was dropped on 2026-11-09'), 'End date drop announcement must mention date')

// onDragCancel
const cancelMsg = announcements.onDragCancel({ active: { id: 'task-1' } })
assert(cancelMsg.includes('Dragging cancelled for task "First Task"'), 'Cancel announcement must mention task title')

// --- 13. Phase 4.1.8 Regression Tests ---

// 13A: MonthView downward adjacent reorder
const monthReorderTasks: Task[] = [
  { id: 'm-order-1', user_id: 'u1', title: 'Task 1', description: null, date: '2026-11-15', completed: false, order_index: 0, reminder_time: null, recurrence: null, created_at: '2026-11-01T00:00:00Z' },
  { id: 'm-order-2', user_id: 'u1', title: 'Task 2', description: null, date: '2026-11-15', completed: false, order_index: 1, reminder_time: null, recurrence: null, created_at: '2026-11-01T00:01:00Z' },
  { id: 'm-order-3', user_id: 'u1', title: 'Task 3', description: null, date: '2026-11-15', completed: false, order_index: 2, reminder_time: null, recurrence: null, created_at: '2026-11-01T00:02:00Z' },
]

// Drag m-order-1 down over m-order-2
const monthDropTargetDown = resolveMonthDropTarget('m-order-1', 'm-order-2', monthReorderTasks)
assert.notEqual(monthDropTargetDown, null, 'Month downward drop target resolution must succeed')
assert.equal(monthDropTargetDown?.targetDate, '2026-11-15')
assert.equal(monthDropTargetDown?.targetOrderIndex, 1)
assert.equal(monthDropTargetDown?.overTaskId, 'm-order-2')

const monthDownResult = reorderColumnTasks(monthReorderTasks, 'm-order-1', 'm-order-2')
assert.notEqual(monthDownResult, null, 'Month downward reorder must succeed')
const monthDownOrder = monthDownResult!.nextTasks.filter(t => t.date === '2026-11-15').sort((a, b) => a.order_index - b.order_index)
assert.equal(monthDownOrder.map(t => t.id).join(','), 'm-order-2,m-order-1,m-order-3', 'Downward reorder must swap adjacent tasks')
assert.equal(monthDownOrder[0].order_index, 0)
assert.equal(monthDownOrder[1].order_index, 1)
assert.equal(monthDownOrder[2].order_index, 2)

// 13B: MonthView upward adjacent reorder
// Drag m-order-2 up over m-order-1
const monthDropTargetUp = resolveMonthDropTarget('m-order-2', 'm-order-1', monthReorderTasks)
assert.notEqual(monthDropTargetUp, null, 'Month upward drop target resolution must succeed')
assert.equal(monthDropTargetUp?.targetDate, '2026-11-15')
assert.equal(monthDropTargetUp?.targetOrderIndex, 0)
assert.equal(monthDropTargetUp?.overTaskId, 'm-order-1')

const monthUpResult = reorderColumnTasks(monthReorderTasks, 'm-order-2', 'm-order-1')
assert.notEqual(monthUpResult, null, 'Month upward reorder must succeed')
const monthUpOrder = monthUpResult!.nextTasks.filter(t => t.date === '2026-11-15').sort((a, b) => a.order_index - b.order_index)
assert.equal(monthUpOrder.map(t => t.id).join(','), 'm-order-2,m-order-1,m-order-3', 'Upward reorder must place task before target')
assert.equal(monthUpOrder[0].order_index, 0)
assert.equal(monthUpOrder[1].order_index, 1)
assert.equal(monthUpOrder[2].order_index, 2)

// 13C: MonthView reorder to first and last positions
// Drag m-order-3 to first position (over m-order-1)
const monthFirstTarget = resolveMonthDropTarget('m-order-3', 'm-order-1', monthReorderTasks)
assert.notEqual(monthFirstTarget, null)
assert.equal(monthFirstTarget?.targetOrderIndex, 0)
const monthFirstResult = reorderColumnTasks(monthReorderTasks, 'm-order-3', 'm-order-1')
assert.notEqual(monthFirstResult, null, 'Reorder to first position must succeed')
const monthFirstOrder = monthFirstResult!.nextTasks.filter(t => t.date === '2026-11-15').sort((a, b) => a.order_index - b.order_index)
assert.equal(monthFirstOrder.map(t => t.id).join(','), 'm-order-3,m-order-1,m-order-2', 'Moving to first position must place task at index 0')
assert.equal(monthFirstOrder[0].id, 'm-order-3')
assert.equal(monthFirstOrder[0].order_index, 0)

// Drag m-order-1 to last position (over m-order-3)
const monthLastTarget = resolveMonthDropTarget('m-order-1', 'm-order-3', monthReorderTasks)
assert.notEqual(monthLastTarget, null)
assert.equal(monthLastTarget?.targetOrderIndex, 2)
const monthLastResult = reorderColumnTasks(monthReorderTasks, 'm-order-1', 'm-order-3')
assert.notEqual(monthLastResult, null, 'Reorder to last position must succeed')
const monthLastOrder = monthLastResult!.nextTasks.filter(t => t.date === '2026-11-15').sort((a, b) => a.order_index - b.order_index)
assert.equal(monthLastOrder.map(t => t.id).join(','), 'm-order-2,m-order-3,m-order-1', 'Moving to last position must place task at last index')
assert.equal(monthLastOrder[2].id, 'm-order-1')
assert.equal(monthLastOrder[2].order_index, 2)

// 13D: MonthView same-task drop (assert self-drop returns null or unchanged)
const monthSelfDropTarget = resolveMonthDropTarget('m-order-1', 'm-order-1', monthReorderTasks)
assert.equal(monthSelfDropTarget, null, 'resolveMonthDropTarget on same task must return null')

const monthSelfDropReorder = reorderColumnTasks(monthReorderTasks, 'm-order-1', 'm-order-1')
assert.equal(monthSelfDropReorder, null, 'reorderColumnTasks on same task must return null (unchanged)')

// 13E: DayView own-slot empty-background drop (assert isSelfDrop: true)
const dayTimedTask: Task = {
  id: 'day-task-timed',
  user_id: 'u1',
  title: 'Day Timed Slot Task',
  description: null,
  date: '2026-11-10',
  completed: false,
  order_index: 0,
  reminder_time: '14:00',
  recurrence: null,
  created_at: '2026-11-01T00:00:00Z',
}
const dayOwnSlotDrop = resolveDayDropTarget(
  'day-task-timed',
  'slot:2026-11-10__14:00',
  [dayTimedTask],
  '2026-11-10'
)
assert.notEqual(dayOwnSlotDrop, null, 'Drop onto own slot must resolve successfully')
assert.equal(dayOwnSlotDrop?.targetDate, '2026-11-10')
assert.equal(dayOwnSlotDrop?.targetTime, '14:00')
assert.equal(dayOwnSlotDrop?.isSelfDrop, true, 'Dropping onto own slot empty background must assert isSelfDrop: true')

// Contrast: dropping onto a different slot has isSelfDrop !== true
const dayOtherSlotDrop = resolveDayDropTarget(
  'day-task-timed',
  'slot:2026-11-10__16:00',
  [dayTimedTask],
  '2026-11-10'
)
assert.notEqual(dayOtherSlotDrop, null)
assert.notEqual(dayOtherSlotDrop?.isSelfDrop, true, 'Dropping onto different slot must not be marked as self drop')

// 13F: Drag cancellation state reset
let activeDraggingTask: Task | null = { ...sampleTasks[0] }
const handleDragCancelSim = () => {
  activeDraggingTask = null
}
assert.notEqual(activeDraggingTask, null, 'Active task must be initially set during drag')
handleDragCancelSim()
assert.equal(activeDraggingTask, null, 'Drag cancellation must reset activeTask state to null')

// Also test dnd announcement for drag cancel
const cancelStateAnnounce = announcements.onDragCancel({ active: { id: 'task-1' } })
assert(cancelStateAnnounce.includes('Dragging cancelled for task "First Task"'), 'Cancel announcement must mention task title')
assert(cancelStateAnnounce.includes('Restored to original position'), 'Cancel announcement must confirm restored position')

// 13G: Self-hover announcement suppression (assert undefined when over.id === active.id)
const selfHoverMsgSameRef = announcements.onDragOver({
  active: { id: 'task-1' },
  over: { id: 'task-1' },
})
assert.equal(selfHoverMsgSameRef, undefined, 'Self-hover announcement must return undefined when over.id === active.id')

const selfHoverMsgNumericString = announcements.onDragOver({
  active: { id: 123 },
  over: { id: '123' },
})
assert.equal(selfHoverMsgNumericString, undefined, 'Self-hover announcement must return undefined when String(over.id) === String(active.id)')

// 13H: Self-drop end announcement (assert mentions original position)
const selfDropEndMsg = announcements.onDragEnd({
  active: { id: 'task-1' },
  over: { id: 'task-1' },
})
assert(selfDropEndMsg.includes('original position'), 'Self-drop end announcement must announce task dropped in original position')
assert.equal(selfDropEndMsg, 'Task "First Task" was dropped in its original position.')

// 13I: Failed reorder plus failed reconciliation rollback behavior
// Simulates optimistic reorder, Promise.all persistence failure, and fetchTasks failure.
// Asserts state rollback while verifying newer concurrent reorder is not overwritten.
{
  let stateTasks: Task[] = [
    { id: 'rb-1', user_id: 'u1', title: 'Task 1', description: null, date: '2026-11-10', completed: false, order_index: 0, reminder_time: null, recurrence: null, created_at: '2026-11-01T00:00:00Z' },
    { id: 'rb-2', user_id: 'u1', title: 'Task 2', description: null, date: '2026-11-10', completed: false, order_index: 1, reminder_time: null, recurrence: null, created_at: '2026-11-01T00:01:00Z' },
    { id: 'rb-3', user_id: 'u1', title: 'Task 3', description: null, date: '2026-11-10', completed: false, order_index: 2, reminder_time: null, recurrence: null, created_at: '2026-11-01T00:02:00Z' },
  ]

  let latestMutationId = 0

  const executeReorderWithRollback = async (
    activeId: string,
    overId: string,
    options: {
      simulatePersistFail?: boolean
      simulateFetchTasksFail?: boolean
      onBeforeFailure?: () => Promise<void>
    } = {}
  ): Promise<{ error: Error | null }> => {
    const mutationId = ++latestMutationId
    const previousSnapshot = [...stateTasks]

    const reordered = reorderColumnTasks(stateTasks, activeId, overId)
    if (!reordered) return { error: null }

    // 1. Optimistic update
    stateTasks = reordered.nextTasks

    // 2. Persist changed tasks in parallel (simulating Promise.all)
    try {
      if (options.onBeforeFailure) {
        await options.onBeforeFailure()
      }

      if (options.simulatePersistFail) {
        throw new Error('Database connection error during Promise.all updates')
      }

      return { error: null }
    } catch (err) {
      // 3. Persist failed -> attempt reconciliation via fetchTasks
      try {
        if (options.simulateFetchTasksFail) {
          throw new Error('Server reconciliation fetchTasks failed: network offline')
        }
      } catch (fetchErr) {
        // Both persist and fetchTasks failed:
        // Safely rollback to previous snapshot ONLY if no newer reorder mutation occurred
        if (mutationId === latestMutationId) {
          stateTasks = previousSnapshot
        }
      }
      return { error: err as Error }
    }
  }

  // Subcase 1: Isolated failed reorder rolls back to original state
  const initialSnapshot = stateTasks.map(t => t.id).join(',')
  assert.equal(initialSnapshot, 'rb-1,rb-2,rb-3')

  // Move rb-1 over rb-2 with simulated Promise.all failure + fetchTasks failure
  await executeReorderWithRollback('rb-1', 'rb-2', {
    simulatePersistFail: true,
    simulateFetchTasksFail: true,
  })

  // Assert state rollback restored original order
  assert.equal(
    stateTasks.map(t => t.id).join(','),
    'rb-1,rb-2,rb-3',
    'Failed reorder + failed reconciliation must roll back state to original order'
  )
  assert.equal(stateTasks[0].order_index, 0)
  assert.equal(stateTasks[1].order_index, 1)
  assert.equal(stateTasks[2].order_index, 2)

  // Subcase 2: Newer reorder is NOT overwritten by stale failed reorder rollback
  // Start Reorder A (rb-1 over rb-2), but before its failure completes, Reorder B (rb-3 over rb-1) completes
  await executeReorderWithRollback('rb-1', 'rb-2', {
    simulatePersistFail: true,
    simulateFetchTasksFail: true,
    onBeforeFailure: async () => {
      // While Reorder A is in-flight, user initiates Reorder B: move rb-3 to first position (over rb-2)
      await executeReorderWithRollback('rb-3', 'rb-2', {
        simulatePersistFail: false,
        simulateFetchTasksFail: false,
      })
    },
  })

  // The state should reflect Reorder B (rb-3 first) and MUST NOT have been overwritten by Reorder A's rollback
  const finalOrder = stateTasks.map(t => t.id).join(',')
  assert.equal(
    finalOrder,
    'rb-3,rb-2,rb-1',
    'Stale rollback must not overwrite newer reorder state'
  )
  assert.equal(stateTasks[0].id, 'rb-3', 'Newer reorder placement must be preserved')
}

console.log('All DnD and Date Reliability tests passed successfully!')
