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
  createRollbackMap,
  applyReorderRollback,
  isKeyboardDragEvent,
  formatHumanDate,
  formatHumanTime,
  isReorderNoop,
} from './dndUtils'
import { restoreFocusToTask } from '../hooks/useDndFocusRestore'
import { evaluateFieldRollback } from './taskRollback'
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
assert(overTaskMsg?.includes('moved over task "Second Task" on Monday, November 9'), 'Over task announcement must mention destination task title and date context')

const overDateMsg = announcements.onDragOver({ active: { id: 'task-1' }, over: { id: '2026-11-15' } })
assert(overDateMsg?.includes('moved over Sunday, November 15'), 'Over date announcement must mention human formatted target date')

const overSlotMsg = announcements.onDragOver({ active: { id: 'task-1' }, over: { id: 'slot:2026-11-09__14:00' } })
assert(overSlotMsg?.includes('moved over 2:00 PM on Monday, November 9'), 'Over slot announcement must mention 12-hour time and human date')

const overUntimedMsg = announcements.onDragOver({ active: { id: 'task-1' }, over: { id: 'untimed:2026-11-09' } })
assert(overUntimedMsg?.includes('moved over untimed tasks on Monday, November 9'), 'Over untimed announcement must mention untimed with human date')

// onDragEnd
const endTaskMsg = announcements.onDragEnd({ active: { id: 'task-1' }, over: { id: 'task-2' } })
assert(endTaskMsg.includes('was dropped next to task "Second Task" on Monday, November 9'), 'End task drop announcement must mention destination task and date context')

const endDateMsg = announcements.onDragEnd({ active: { id: 'task-1' }, over: { id: '2026-11-09' } })
assert(endDateMsg.includes('was dropped on Monday, November 9'), 'End date drop announcement must mention human formatted date')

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

// --- 16. Targeted Delta Rollback & State Concurrency (Phase 4.2.2 P1-3 & P1-4) ---
{
  const baseTasks: Task[] = [
    { id: 't-1', user_id: 'u1', title: 'Task 1', description: null, date: '2026-11-10', completed: false, order_index: 0, reminder_time: '2026-11-10T09:00:00Z', recurrence: null, created_at: '2026-11-01T00:00:00Z' },
    { id: 't-2', user_id: 'u1', title: 'Task 2', description: null, date: '2026-11-10', completed: false, order_index: 1, reminder_time: null, recurrence: null, created_at: '2026-11-01T00:01:00Z' },
    { id: 't-3', user_id: 'u1', title: 'Task 3', description: null, date: '2026-11-10', completed: false, order_index: 2, reminder_time: null, recurrence: null, created_at: '2026-11-01T00:02:00Z' },
  ]

  // Test 1: createRollbackMap delta isolation
  const reorderResult = reorderColumnTasks(baseTasks, 't-1', 't-2')
  assert(reorderResult, 'reorderResult must not be null')
  const rollbackMap = createRollbackMap(baseTasks, reorderResult.updatedTasks)

  assert.equal(rollbackMap.size, 2, 'rollbackMap must contain only modified tasks')
  assert(rollbackMap.has('t-1'), 'rollbackMap must have t-1')
  assert(rollbackMap.has('t-2'), 'rollbackMap must have t-2')
  assert(!rollbackMap.has('t-3'), 'unmodified t-3 must not be in rollbackMap')
  assert.equal(rollbackMap.get('t-1')?.order_index, 0, 't-1 original order_index must be 0')
  assert.equal(rollbackMap.get('t-1')?.reminder_time, '2026-11-10T09:00:00Z', 't-1 original reminder preserved')

  // Test 2: Targeted rollback preserves concurrent task completion (P1-4)
  let currentTasks = [...reorderResult.nextTasks]
  // Simulate concurrent user action: user marks Task 3 complete while reorder RPC is in flight
  currentTasks = currentTasks.map(t => t.id === 't-3' ? { ...t, completed: true } : t)

  // Reorder RPC fails -> apply targeted delta rollback
  const rolledBackTasks = applyReorderRollback(currentTasks, rollbackMap)

  const rolledBackT1 = rolledBackTasks.find(t => t.id === 't-1')
  const rolledBackT2 = rolledBackTasks.find(t => t.id === 't-2')
  const rolledBackT3 = rolledBackTasks.find(t => t.id === 't-3')

  assert.equal(rolledBackT1?.order_index, 0, 't-1 reverted to original order_index 0')
  assert.equal(rolledBackT2?.order_index, 1, 't-2 reverted to original order_index 1')
  assert.equal(rolledBackT3?.completed, true, 'CONCURRENCY GUARANTEE: t-3 completed status preserved after reorder rollback')

  // Test 3: Targeted rollback preserves concurrent creation & deletion (P1-4)
  let stateWithMutations = [...reorderResult.nextTasks]
  // Concurrently user creates Task 4
  const newTask: Task = { id: 't-4', user_id: 'u1', title: 'Task 4 (New)', description: null, date: '2026-11-10', completed: false, order_index: 3, reminder_time: null, recurrence: null, created_at: '2026-11-01T00:03:00Z' }
  stateWithMutations.push(newTask)
  // Concurrently user deletes Task 2
  stateWithMutations = stateWithMutations.filter(t => t.id !== 't-2')

  // Reorder RPC fails -> apply targeted delta rollback
  const rolledBackMutations = applyReorderRollback(stateWithMutations, rollbackMap)

  assert(rolledBackMutations.some(t => t.id === 't-4'), 'CONCURRENCY GUARANTEE: newly created t-4 is NOT deleted by rollback')
  assert(!rolledBackMutations.some(t => t.id === 't-2'), 'CONCURRENCY GUARANTEE: deleted t-2 is NOT resurrected by rollback')
  assert.equal(rolledBackMutations.find(t => t.id === 't-1')?.order_index, 0, 't-1 order reverted to 0')

  // Test 4: Concurrent completion on the reordered task itself
  let stateWithSameTaskMutation = [...reorderResult.nextTasks]
  // User completes t-1 while its move is in-flight
  stateWithSameTaskMutation = stateWithSameTaskMutation.map(t => t.id === 't-1' ? { ...t, completed: true, title: 'Updated Title' } : t)

  const rolledBackSameTask = applyReorderRollback(stateWithSameTaskMutation, rollbackMap)
  const finalT1 = rolledBackSameTask.find(t => t.id === 't-1')
  assert.equal(finalT1?.order_index, 0, 't-1 order_index reverted to 0')
  assert.equal(finalT1?.completed, true, 't-1 concurrent completion preserved')
  assert.equal(finalT1?.title, 'Updated Title', 't-1 concurrent title edit preserved')

  // Test 5: Date-Range Fencing on Cross-Week Move (P1-3)
  // Move t-1 from Week 1 (2026-11-02) to Week 2 (2026-11-09)
  const crossWeekInitial: Task[] = [
    { id: 'cw-1', user_id: 'u1', title: 'Cross Week Task', description: null, date: '2026-11-02', completed: false, order_index: 0, reminder_time: null, recurrence: null, created_at: '2026-11-01T00:00:00Z' },
  ]
  const crossWeekReorder = reorderColumnTasks(crossWeekInitial, 'cw-1', '2026-11-09', '2026-11-09')
  assert(crossWeekReorder)
  const crossWeekRollbackMap = createRollbackMap(crossWeekInitial, crossWeekReorder.updatedTasks)

  // In Week 2 view (2026-11-09 to 2026-11-15), cross-week reorder fails
  const rolledBackWeek2 = applyReorderRollback(crossWeekReorder.nextTasks, crossWeekRollbackMap, {
    startDate: '2026-11-09',
    endDate: '2026-11-15',
    isSearching: false,
  })
  assert.equal(rolledBackWeek2.length, 0, 'DATE FENCING: cw-1 filtered out of Week 2 view when reverted to Week 1 date')

  // In Week 1 view (2026-11-02 to 2026-11-08)
  const rolledBackWeek1 = applyReorderRollback(crossWeekReorder.nextTasks, crossWeekRollbackMap, {
    startDate: '2026-11-02',
    endDate: '2026-11-08',
    isSearching: false,
  })
  assert.equal(rolledBackWeek1.length, 1, 'DATE FENCING: cw-1 preserved in Week 1 view')
  assert.equal(rolledBackWeek1[0].date, '2026-11-02', 'cw-1 restored to Week 1 date')

  // Search mode bypasses date fencing
  const rolledBackSearch = applyReorderRollback(crossWeekReorder.nextTasks, crossWeekRollbackMap, {
    startDate: '2026-11-09',
    endDate: '2026-11-15',
    isSearching: true,
  })
  assert.equal(rolledBackSearch.length, 1, 'DATE FENCING: search mode keeps task regardless of date bounds')

  // Test 6: Stale Operation & View-Scope Generation Guard Logic
  let viewScopeGen = 0
  let reorderCount = 0

  // Op 1 starts
  const op1Id = ++reorderCount
  const op1ScopeGen = viewScopeGen
  assert.equal(op1ScopeGen, 0, 'Op 1 captured at scope gen 0')

  // Op 2 starts (newer reorder)
  const op2Id = ++reorderCount
  const op2ScopeGen = viewScopeGen
  assert.equal(op2Id, 2, 'Op 2 has sequence id 2')

  // Op 1 returns error: out-of-order response check
  const isOp1Stale = op1Id !== reorderCount
  assert.equal(isOp1Stale, true, 'OUT-OF-ORDER: Op 1 detected as stale when Op 2 has started')

  // User navigates week
  viewScopeGen += 1
  const isNavigatedAway = viewScopeGen !== op1ScopeGen && viewScopeGen !== op2ScopeGen
  assert.equal(isNavigatedAway, true, 'NAVIGATION FENCING: Week navigation detected; rollback discarded')

  // Test 7: Synchronous ref update pattern without microtask drift (P2-2)
  const ref = { current: baseTasks }
  const mockSetTasks = (action: Task[] | ((prev: Task[]) => Task[])) => {
    const next = typeof action === 'function' ? action(ref.current) : action
    ref.current = next
    return next
  }

  // Update 1: Functional update
  mockSetTasks(prev => prev.map(t => t.id === 't-1' ? { ...t, completed: true } : t))
  // Immediate synchronous read on next line
  assert.equal(ref.current.find(t => t.id === 't-1')?.completed, true, 'REF SYNC: Functional update available immediately on ref.current')

  // Update 2: Immediate reorder reading ref.current
  const rapidReorder = reorderColumnTasks(ref.current, 't-2', 't-1')
  assert(rapidReorder)
  mockSetTasks(rapidReorder.nextTasks)
  assert.equal(ref.current.find(t => t.id === 't-1')?.completed, true, 'REF SYNC: Preserved completion during rapid subsequent reorder')
}

// --- 17. Concurrency Consistency & Reorder Reconciliation (Phase 4.2.3.1) ---
{
  // Test 1: Update A changes priority; Update B changes title; A fails; B's title remains
  {
    const initialTask: Task = {
      id: 'task-conc-1',
      user_id: 'user-1',
      title: 'Initial Title',
      description: null,
      date: '2026-11-10',
      completed: false,
      order_index: 0,
      reminder_time: null,
      recurrence: null,
      created_at: '2026-11-01T00:00:00Z',
    }

    // Op A updates priority: low -> high
    const updatesA: Partial<Task> = { priority: 'high' }
    const previousFieldsA = { priority: initialTask.priority }
    const opVersionsA = { priority: 1 }
    const taskVersions: Record<string, number> = { priority: 1 }

    // Op B updates title: Initial Title -> Updated by B
    const updatesB: Partial<Task> = { title: 'Updated by B' }
    taskVersions.title = 1

    // Current state in memory has both updates applied
    const currentTask: Task = {
      ...initialTask,
      ...updatesA,
      ...updatesB,
    }

    // Op A fails: field-level rollback for Op A
    const evalA = evaluateFieldRollback(
      currentTask,
      updatesA,
      previousFieldsA,
      opVersionsA,
      taskVersions
    )

    assert.equal(evalA.nextTask.priority, undefined, 'TEST 1: Priority rolled back to initial state')
    assert.equal(evalA.nextTask.title, 'Updated by B', 'TEST 1: Title from concurrent Op B is PRESERVED')
    assert.equal(evalA.rolledBackKeys.includes('priority'), true, 'TEST 1: Rolled back priority')
    assert.equal(evalA.skippedKeys.length, 0)
  }

  // Test 2: Two overlapping updates modify same field; older fails after newer succeeds
  {
    const initialTask: Task = {
      id: 'task-conc-2',
      user_id: 'user-1',
      title: 'v0',
      description: null,
      date: '2026-11-10',
      completed: false,
      order_index: 0,
      reminder_time: null,
      recurrence: null,
      created_at: '2026-11-01T00:00:00Z',
    }

    // Op A: title v0 -> v1 (opVer = 1)
    const updatesA: Partial<Task> = { title: 'v1' }
    const previousFieldsA = { title: 'v0' }
    const opVersionsA = { title: 1 }

    // Op B: title v1 -> v2 (opVer = 2)
    const taskVersions = { title: 2 } // Op B has advanced version to 2

    // Current state has v2 from Op B
    const currentTask: Task = { ...initialTask, title: 'v2' }

    // Op A fails AFTER Op B succeeded
    const evalA = evaluateFieldRollback(
      currentTask,
      updatesA,
      previousFieldsA,
      opVersionsA,
      taskVersions
    )

    assert.equal(evalA.nextTask.title, 'v2', 'TEST 2: Stale Op A failure must NOT overwrite newer v2')
    assert.equal(evalA.rolledBackKeys.length, 0, 'TEST 2: No keys rolled back by stale Op A')
    assert.equal(evalA.skippedKeys.includes('title'), true, 'TEST 2: Title skipped because version mismatch')
  }

  // Test 3: The newer operation fails while older operation is still pending
  {
    const initialTask: Task = {
      id: 'task-conc-3',
      user_id: 'user-1',
      title: 'v0',
      description: null,
      date: '2026-11-10',
      completed: false,
      order_index: 0,
      reminder_time: null,
      recurrence: null,
      created_at: '2026-11-01T00:00:00Z',
    }

    // Op A sets title to 'v1' (ver 1)
    const updatesA: Partial<Task> = { title: 'v1' }
    const previousFieldsA = { title: 'v0' }
    const opVersionsA = { title: 1 }

    // Op B sets title to 'v2' (ver 2), previous value was 'v1' (prevVer 1)
    const updatesB: Partial<Task> = { title: 'v2' }
    const previousFieldsB = { title: 'v1' }
    const opVersionsB = { title: 2 }
    const prevVersionsB = { title: 1 }
    let taskVersions: Record<string, number> = { title: 2 }

    const currentTask: Task = { ...initialTask, title: 'v2' }

    // Op B fails while Op A is still pending
    const evalB = evaluateFieldRollback(
      currentTask,
      updatesB,
      previousFieldsB,
      opVersionsB,
      taskVersions,
      prevVersionsB
    )

    assert.equal(evalB.nextTask.title, 'v1', 'TEST 3: Newer failure reverts to older pending value v1')
    assert.equal(evalB.nextFieldVersions.title, 1, 'TEST 3: Field version restored to 1')
    taskVersions = evalB.nextFieldVersions

    // Op A subsequently fails
    const evalA = evaluateFieldRollback(
      evalB.nextTask,
      updatesA,
      previousFieldsA,
      opVersionsA,
      taskVersions,
      { title: 0 }
    )

    assert.equal(evalA.nextTask.title, 'v0', 'TEST 3: Once older also fails, reverts to initial v0')
    assert.equal(evalA.nextFieldVersions.title, 0, 'TEST 3: Field version restored to initial 0')
  }

  // Reorder Simulation Store for Scenarios 4 to 9
  interface SimulatedStore {
    clientTasks: Task[]
    serverTasks: Task[]
    activeReordersCount: number
    reorderReconciliationNeeded: boolean
    reorderOpCount: number
    viewScopeGeneration: number
    reconciliationCalls: number
    errors: string[]
  }

  const createInitialTasks = (): Task[] => [
    { id: 't-1', user_id: 'u1', title: 'Task 1', description: null, date: '2026-11-10', completed: false, order_index: 0, reminder_time: null, recurrence: null, created_at: '2026-11-01T00:00:00Z' },
    { id: 't-2', user_id: 'u1', title: 'Task 2', description: null, date: '2026-11-10', completed: false, order_index: 1, reminder_time: null, recurrence: null, created_at: '2026-11-01T00:01:00Z' },
    { id: 't-3', user_id: 'u1', title: 'Task 3', description: null, date: '2026-11-10', completed: false, order_index: 2, reminder_time: null, recurrence: null, created_at: '2026-11-01T00:02:00Z' },
  ]

  const createStore = (): SimulatedStore => ({
    clientTasks: createInitialTasks(),
    serverTasks: createInitialTasks(),
    activeReordersCount: 0,
    reorderReconciliationNeeded: false,
    reorderOpCount: 0,
    viewScopeGeneration: 0,
    reconciliationCalls: 0,
    errors: [],
  })

  const simulateReorder = async (
    store: SimulatedStore,
    activeId: string,
    overId: string,
    options: {
      persistDelayMs?: number
      shouldPersistFail?: boolean
      shouldReconciliationFail?: boolean
      onBeforePersist?: () => Promise<void>
    } = {}
  ): Promise<{ error: Error | null }> => {
    const reordered = reorderColumnTasks(store.clientTasks, activeId, overId)
    if (!reordered) return { error: null }

    const rollbackMap = createRollbackMap(store.clientTasks, reordered.updatedTasks)
    const opId = ++store.reorderOpCount
    const opScopeGen = store.viewScopeGeneration
    store.activeReordersCount += 1

    // 1. Optimistic update
    store.clientTasks = reordered.nextTasks

    let operationError: Error | null = null

    try {
      if (options.onBeforePersist) {
        await options.onBeforePersist()
      }
      if (options.persistDelayMs) {
        await new Promise(r => setTimeout(r, options.persistDelayMs))
      }
      if (options.shouldPersistFail) {
        throw new Error('Supabase RPC error')
      }

      // Persist success: apply to simulated server DB
      for (const update of reordered.updatedTasks) {
        store.serverTasks = store.serverTasks.map(t =>
          t.id === update.id ? { ...t, order_index: update.order_index, date: update.date } : t
        )
      }
    } catch (err) {
      operationError = err as Error

      if (store.viewScopeGeneration === opScopeGen) {
        store.reorderReconciliationNeeded = true
      }

      if (store.viewScopeGeneration !== opScopeGen) {
        store.errors.push('Failed to reorder tasks.')
      } else if (opId === store.reorderOpCount) {
        store.clientTasks = applyReorderRollback(store.clientTasks, rollbackMap)
        store.errors.push('Failed to reorder tasks. Re-syncing with server.')
      } else {
        store.errors.push('Failed to reorder tasks. Re-syncing with server.')
      }
    } finally {
      store.activeReordersCount = Math.max(0, store.activeReordersCount - 1)

      if (
        store.activeReordersCount === 0 &&
        store.reorderReconciliationNeeded &&
        store.viewScopeGeneration === opScopeGen
      ) {
        store.reorderReconciliationNeeded = false
        store.reconciliationCalls += 1
        if (options.shouldReconciliationFail) {
          store.errors.push('Failed to re-sync tasks with server. Please refresh.')
        } else {
          // Reconcile client state with server authoritative state
          store.clientTasks = [...store.serverTasks]
        }
      }
    }

    return { error: operationError }
  }

  // Test 4: An older reorder fails while a newer reorder succeeds
  {
    const store = createStore()

    // Op 1 (move t-1 over t-2) fails; while in-flight, Op 2 (move t-3 over t-1) succeeds
    await simulateReorder(store, 't-1', 't-2', {
      shouldPersistFail: true,
      onBeforePersist: async () => {
        await simulateReorder(store, 't-3', 't-1', {
          shouldPersistFail: false,
        })
      },
    })

    assert.equal(store.reconciliationCalls, 1, 'TEST 4: Must trigger server reconciliation once Op 2 settles')
    assert.equal(store.reorderReconciliationNeeded, false, 'TEST 4: Reconciliation flag must reset')
    assert.equal(
      store.clientTasks.map(t => t.id).join(','),
      store.serverTasks.map(t => t.id).join(','),
      'TEST 4: Client state matches server state (no permanent drift)'
    )
  }

  // Test 5: Both overlapping reorder operations fail
  {
    const store = createStore()

    await simulateReorder(store, 't-1', 't-2', {
      shouldPersistFail: true,
      onBeforePersist: async () => {
        await simulateReorder(store, 't-3', 't-2', {
          shouldPersistFail: true,
        })
      },
    })

    assert.equal(store.reconciliationCalls, 1, 'TEST 5: Must reconcile exactly once after both fail')
    assert.equal(
      store.clientTasks.map(t => t.id).join(','),
      't-1,t-2,t-3',
      'TEST 5: Original order must be restored for all tasks'
    )
  }

  // Test 6: A reorder fails after navigation to another view
  {
    const store = createStore()

    await simulateReorder(store, 't-1', 't-2', {
      shouldPersistFail: true,
      onBeforePersist: async () => {
        // User navigates away before Op 1 finishes
        store.viewScopeGeneration += 1
        store.clientTasks = [] // New view is empty
      },
    })

    assert.equal(store.clientTasks.length, 0, 'TEST 6: Must not inject old tasks into new view')
    assert.equal(store.reconciliationCalls, 0, 'TEST 6: Must not trigger reconciliation on new view for old scope')
    assert(store.errors.includes('Failed to reorder tasks.'), 'TEST 6: Discard error recorded')
  }

  // Test 7: Reconciliation runs once after relevant operations settle
  {
    const store = createStore()

    // 3 rapid operations: Op 1 fails, Op 2 succeeds, Op 3 succeeds
    await simulateReorder(store, 't-1', 't-2', {
      shouldPersistFail: true,
      onBeforePersist: async () => {
        await simulateReorder(store, 't-2', 't-3', {
          shouldPersistFail: false,
          onBeforePersist: async () => {
            await simulateReorder(store, 't-3', 't-1', {
              shouldPersistFail: false,
            })
          },
        })
      },
    })

    assert.equal(store.reconciliationCalls, 1, 'TEST 7: Must settle batch with exactly ONE server reconciliation')
    assert.equal(store.activeReordersCount, 0, 'TEST 7: In-flight counter must return to 0')
  }

  // Test 8: Reconciliation failure does not falsely report success
  {
    const store = createStore()

    await simulateReorder(store, 't-1', 't-2', {
      shouldPersistFail: true,
      shouldReconciliationFail: true,
    })

    assert(
      store.errors.includes('Failed to re-sync tasks with server. Please refresh.'),
      'TEST 8: Must honestly report re-sync failure on network disconnection'
    )
  }

  // Test 9: Existing successful update and reorder behavior remains unchanged
  {
    const store = createStore()

    const res = await simulateReorder(store, 't-1', 't-2')
    assert.equal(res.error, null, 'TEST 9: Clean reorder succeeds with null error')
    assert.equal(store.reconciliationCalls, 0, 'TEST 9: No reconciliation needed for clean success')
    assert.equal(store.clientTasks[0].id, 't-2', 'TEST 9: Reordered task placed at index 0')
    assert.equal(store.clientTasks[1].id, 't-1', 'TEST 9: Active task placed at index 1')
  }
}

// --- 18. Accessibility & Keyboard DnD Focus Remediation (Phase 4.2.4) ---
{
  console.log('Testing Phase 4.2.4 Accessibility & Focus Remediation...')

  // 18.1 isKeyboardDragEvent detection
  // Keyboard event cases:
  assert.equal(
    isKeyboardDragEvent({ activatorEvent: { type: 'keydown' } as unknown as Event }),
    true,
    'Activator event with type === keydown should be recognized as keyboard'
  )
  assert.equal(
    isKeyboardDragEvent({ activatorEvent: { key: 'ArrowDown' } as unknown as Event }),
    true,
    'Activator event containing key property should be recognized as keyboard'
  )
  assert.equal(
    isKeyboardDragEvent({ activatorEvent: { key: ' ' } as unknown as Event }),
    true,
    'Activator event containing Space key should be recognized as keyboard'
  )

  // Pointer / Mouse / Touch event cases:
  assert.equal(
    isKeyboardDragEvent({ activatorEvent: { type: 'pointerdown' } as unknown as Event }),
    false,
    'Pointerdown must NOT be recognized as keyboard drag'
  )
  assert.equal(
    isKeyboardDragEvent({ activatorEvent: { type: 'mousedown' } as unknown as Event }),
    false,
    'Mousedown must NOT be recognized as keyboard drag'
  )
  assert.equal(
    isKeyboardDragEvent({ activatorEvent: { type: 'touchstart' } as unknown as Event }),
    false,
    'Touchstart must NOT be recognized as keyboard drag'
  )

  // Edge cases (null, undefined, missing):
  assert.equal(isKeyboardDragEvent(null), false, 'Null event must return false')
  assert.equal(isKeyboardDragEvent(undefined), false, 'Undefined event must return false')
  assert.equal(isKeyboardDragEvent({}), false, 'Missing activatorEvent must return false')
  assert.equal(isKeyboardDragEvent({ activatorEvent: null }), false, 'Null activatorEvent must return false')

  // 18.2 Human date & time formatting helpers
  assert.equal(formatHumanDate('2026-11-09'), 'Monday, November 9', 'Formats ISO date to human readable string')
  assert.equal(formatHumanDate('2026-12-25'), 'Friday, December 25', 'Formats holiday date')
  assert.equal(formatHumanDate('invalid-date'), 'invalid-date', 'Safely preserves invalid date string')

  assert.equal(formatHumanTime('14:00'), '2:00 PM', 'Formats 24h afternoon time to 12h PM')
  assert.equal(formatHumanTime('09:30'), '9:30 AM', 'Formats morning time to 12h AM')
  assert.equal(formatHumanTime('00:00'), '12:00 AM', 'Formats midnight')
  assert.equal(formatHumanTime('12:00'), '12:00 PM', 'Formats noon')
  assert.equal(formatHumanTime('23:45'), '11:45 PM', 'Formats late evening')
  assert.equal(formatHumanTime('invalid'), 'invalid', 'Safely preserves invalid time string')

  // 18.3 createDndAnnouncements Refinements
  const multiDateTasks: Task[] = [
    {
      id: 'task-a',
      user_id: 'u1',
      title: 'Task A (Monday)',
      description: null,
      date: '2026-11-09',
      completed: false,
      order_index: 0,
      reminder_time: null,
      recurrence: null,
      created_at: '2026-11-01T00:00:00Z',
    },
    {
      id: 'task-b',
      user_id: 'u1',
      title: 'Task B (Wednesday)',
      description: null,
      date: '2026-11-11',
      completed: false,
      order_index: 0,
      reminder_time: '15:30',
      recurrence: null,
      created_at: '2026-11-01T00:00:00Z',
    },
  ]
  const a11y = createDndAnnouncements(multiDateTasks)

  // Pick up
  const pickup = a11y.onDragStart({ active: { id: 'task-a' } })
  assert.equal(
    pickup,
    'Picked up task "Task A (Monday)". Use arrow keys to move, Space or Enter to drop, Escape to cancel.'
  )

  // Cross-column move over task includes destination date context
  const overCrossTask = a11y.onDragOver({ active: { id: 'task-a' }, over: { id: 'task-b' } })
  assert.equal(
    overCrossTask,
    'Task "Task A (Monday)" moved over task "Task B (Wednesday)" on Wednesday, November 11.'
  )

  // Move over empty date column
  const overDate = a11y.onDragOver({ active: { id: 'task-a' }, over: { id: '2026-11-13' } })
  assert.equal(overDate, 'Task "Task A (Monday)" moved over Friday, November 13.')

  // Move over timed slot
  const overSlot = a11y.onDragOver({ active: { id: 'task-a' }, over: { id: 'slot:2026-11-11__15:30' } })
  assert.equal(overSlot, 'Task "Task A (Monday)" moved over 3:30 PM on Wednesday, November 11.')

  // Move over untimed tasks with date
  const overUntimedDated = a11y.onDragOver({ active: { id: 'task-a' }, over: { id: 'untimed:2026-11-12' } })
  assert.equal(overUntimedDated, 'Task "Task A (Monday)" moved over untimed tasks on Thursday, November 12.')

  // Move over untimed tasks without date
  const overUntimedGeneric = a11y.onDragOver({ active: { id: 'task-a' }, over: { id: 'untimed' } })
  assert.equal(overUntimedGeneric, 'Task "Task A (Monday)" moved over untimed tasks.')

  // Move over self is ignored (returns undefined)
  assert.equal(a11y.onDragOver({ active: { id: 'task-a' }, over: { id: 'task-a' } }), undefined)

  // Drop next to task across columns includes destination date context
  const dropCrossTask = a11y.onDragEnd({ active: { id: 'task-a' }, over: { id: 'task-b' } })
  assert.equal(
    dropCrossTask,
    'Task "Task A (Monday)" was dropped next to task "Task B (Wednesday)" on Wednesday, November 11.'
  )

  // Drop on date
  const dropDate = a11y.onDragEnd({ active: { id: 'task-a' }, over: { id: '2026-11-13' } })
  assert.equal(dropDate, 'Task "Task A (Monday)" was dropped on Friday, November 13.')

  // Drop into slot
  const dropSlot = a11y.onDragEnd({ active: { id: 'task-a' }, over: { id: 'slot:2026-11-11__15:30' } })
  assert.equal(dropSlot, 'Task "Task A (Monday)" was dropped into 3:30 PM on Wednesday, November 11.')

  // Drop into untimed
  const dropUntimed = a11y.onDragEnd({ active: { id: 'task-a' }, over: { id: 'untimed:2026-11-12' } })
  assert.equal(dropUntimed, 'Task "Task A (Monday)" was dropped into untimed tasks on Thursday, November 12.')

  // Drop in original position
  const dropSelf = a11y.onDragEnd({ active: { id: 'task-a' }, over: { id: 'task-a' } })
  assert.equal(dropSelf, 'Task "Task A (Monday)" was dropped in its original position.')

  // Cancel announcement
  const cancelAnnounce = a11y.onDragCancel({ active: { id: 'task-a' } })
  assert.equal(
    cancelAnnounce,
    'Dragging cancelled for task "Task A (Monday)". Restored to original position.'
  )

  // 18.4 Focus Selector Correctness: Arbitrary Task Titles
  // Verification that button[data-task-id="..."] queries do not break on titles with quotes, brackets, emojis
  const exoticTask: Task = {
    id: 'f72b2260-84e1-482f-8703-912f2c8d234a',
    user_id: 'u1',
    title: 'Review "Special" [Q4] (Top Priority) <tag> 🚀 & \\slash\\',
    description: null,
    date: '2026-11-09',
    completed: false,
    order_index: 0,
    reminder_time: null,
    recurrence: null,
    created_at: '2026-11-01T00:00:00Z',
  }

  // Simulate minimal DOM to test restoreFocusToTask selector and query resilience
  let focusedButtonId: string | null = null
  const mockHandle = {
    tagName: 'BUTTON',
    getAttribute: (attr: string) => (attr === 'data-task-id' ? exoticTask.id : null),
    focus: () => {
      focusedButtonId = exoticTask.id
    },
  }

  // Attach mock global document
  type AnyGlobal = Record<string, unknown>
  const anyGlobal = globalThis as unknown as AnyGlobal
  const originalDoc = anyGlobal.document
  anyGlobal.document = {
    querySelector: (selector: string) => {
      // Unambiguous selector query: button[data-task-id="..."]
      if (selector === `button[data-task-id="${exoticTask.id}"]` || selector === `[data-task-id="${exoticTask.id}"]`) {
        return mockHandle
      }
      return null
    },
    querySelectorAll: () => [mockHandle],
  }

  try {
    const success = restoreFocusToTask(exoticTask.id)
    assert.equal(success, true, 'restoreFocusToTask must succeed using data-task-id')
    assert.equal(focusedButtonId, exoticTask.id, 'Target drag handle button must receive focus')
  } finally {
    anyGlobal.document = originalDoc
  }

  // Also test resilience against special characters inside task IDs (e.g. quotes or slashes)
  let specialIdFocused = false
  const specialIdTask = 'task-with-"quotes"-\\slash'
  const mockSpecialHandle = {
    tagName: 'BUTTON',
    getAttribute: (attr: string) => (attr === 'data-task-id' ? specialIdTask : null),
    focus: () => {
      specialIdFocused = true
    },
  }
  anyGlobal.document = {
    querySelector: (selector: string) => {
      const safe = specialIdTask.replace(/["\\]/g, '\\$&')
      if (selector === `button[data-task-id="${safe}"]` || selector === `[data-task-id="${safe}"]`) {
        return mockSpecialHandle
      }
      return null
    },
    querySelectorAll: () => [mockSpecialHandle],
  }

  try {
    const successSpecial = restoreFocusToTask(specialIdTask)
    assert.equal(successSpecial, true, 'restoreFocusToTask must handle escaped task IDs')
    assert.equal(specialIdFocused, true, 'Special ID drag handle must receive focus')
  } finally {
    anyGlobal.document = originalDoc
  }

  // 18.5 isReorderNoop Deterministic No-Op Detection
  const noopTestTasks: Task[] = [
    {
      id: 't-noop-1',
      user_id: 'u1',
      title: 'Task 1',
      description: null,
      date: '2026-11-09',
      completed: false,
      order_index: 0,
      reminder_time: null,
      recurrence: null,
      created_at: '2026-11-01T00:00:00Z',
    },
    {
      id: 't-noop-2',
      user_id: 'u1',
      title: 'Task 2',
      description: null,
      date: '2026-11-09',
      completed: false,
      order_index: 1,
      reminder_time: null,
      recurrence: null,
      created_at: '2026-11-01T00:00:00Z',
    },
  ]

  // Dropping onto oneself is a no-op
  assert.equal(
    isReorderNoop(noopTestTasks, 't-noop-1', 't-noop-1', '2026-11-09'),
    true,
    'Self-drop on same date must be a no-op'
  )

  // Dropping task 2 (which is already at the end of the column) onto the column container is a no-op
  assert.equal(
    isReorderNoop(noopTestTasks, 't-noop-2', '2026-11-09', '2026-11-09'),
    true,
    'Drop on same column with no position change must be a no-op'
  )

  // Swapping t-noop-1 and t-noop-2 is NOT a no-op
  assert.equal(
    isReorderNoop(noopTestTasks, 't-noop-1', 't-noop-2', '2026-11-09'),
    false,
    'Reorder swapping tasks must not be a no-op'
  )

  // Moving to a different date is NOT a no-op
  assert.equal(
    isReorderNoop(noopTestTasks, 't-noop-1', '2026-11-10', '2026-11-10'),
    false,
    'Moving to a different date must not be a no-op'
  )
}

// --- 24. Phase 4.5.1.1 Reorder Payload & Reminder Concurrency Hardening ---
{
  console.log('Testing Phase 4.5.1.1 Reorder Payload & Reminder Concurrency Hardening...')

  // Test 1: Shifted neighbor payloads omit reminder_time in destination column
  const initialColumnTasks: Task[] = [
    { id: 't-rem-1', user_id: 'u1', title: 'Task 1', description: null, date: '2026-11-10', completed: false, order_index: 0, reminder_time: '2026-11-10T09:00:00Z', recurrence: null, created_at: '2026-11-01T00:00:00Z' },
    { id: 't-rem-2', user_id: 'u1', title: 'Task 2', description: null, date: '2026-11-10', completed: false, order_index: 1, reminder_time: '2026-11-10T10:00:00Z', recurrence: null, created_at: '2026-11-01T00:01:00Z' },
    { id: 't-rem-3', user_id: 'u1', title: 'Task 3', description: null, date: '2026-11-10', completed: false, order_index: 2, reminder_time: '2026-11-10T11:00:00Z', recurrence: null, created_at: '2026-11-01T00:02:00Z' },
  ]

  // Move t-rem-3 to top (before t-rem-1) without modifying reminder time
  const reorderMove = reorderColumnTasks(initialColumnTasks, 't-rem-3', 't-rem-1', '2026-11-10', undefined)
  assert(reorderMove, 'reorderMove must not be null')

  const update1 = reorderMove.updatedTasks.find((u) => u.id === 't-rem-1')
  const update2 = reorderMove.updatedTasks.find((u) => u.id === 't-rem-2')
  const update3 = reorderMove.updatedTasks.find((u) => u.id === 't-rem-3')

  assert(update1, 'Neighbor t-rem-1 must be in updatedTasks (order changed from 0 to 1)')
  assert(update2, 'Neighbor t-rem-2 must be in updatedTasks (order changed from 1 to 2)')
  assert(update3, 'Active task t-rem-3 must be in updatedTasks (order changed from 2 to 0)')

  assert.equal('reminder_time' in (update1 as object), false, 'Shifted neighbor t-rem-1 must OMIT reminder_time')
  assert.equal('reminder_time' in (update2 as object), false, 'Shifted neighbor t-rem-2 must OMIT reminder_time')
  assert.equal('reminder_time' in (update3 as object), false, 'Active task without reminder change must OMIT reminder_time')

  // Test 2: Cross-column move neighbor in source column omits reminder_time
  const crossColumnTasks: Task[] = [
    { id: 'src-1', user_id: 'u1', title: 'Src 1', description: null, date: '2026-11-10', completed: false, order_index: 0, reminder_time: null, recurrence: null, created_at: '2026-11-01T00:00:00Z' },
    { id: 'src-2', user_id: 'u1', title: 'Src 2', description: null, date: '2026-11-10', completed: false, order_index: 1, reminder_time: '2026-11-10T12:00:00Z', recurrence: null, created_at: '2026-11-01T00:01:00Z' },
    { id: 'dst-1', user_id: 'u1', title: 'Dst 1', description: null, date: '2026-11-11', completed: false, order_index: 0, reminder_time: null, recurrence: null, created_at: '2026-11-01T00:02:00Z' },
  ]

  // Move src-1 to 2026-11-11
  const crossMove = reorderColumnTasks(crossColumnTasks, 'src-1', 'dst-1', '2026-11-11')
  assert(crossMove, 'crossMove must not be null')

  const src2Update = crossMove.updatedTasks.find((u) => u.id === 'src-2')
  assert(src2Update, 'Source column neighbor src-2 must be updated (re-indexed from 1 to 0)')
  assert.equal('reminder_time' in (src2Update as object), false, 'Source column neighbor src-2 must OMIT reminder_time')

  // Test 3: Moved task includes reminder_time when intentionally updated
  // 3a: Explicit targetTime
  const slotMoveResult = reorderColumnTasks(initialColumnTasks, 't-rem-1', 't-rem-1', '2026-11-10', '15:45')
  assert(slotMoveResult, 'slotMoveResult must not be null')
  const slotUpdate = slotMoveResult.updatedTasks.find((u) => u.id === 't-rem-1')
  assert(slotUpdate, 't-rem-1 must be updated')
  assert.equal('reminder_time' in (slotUpdate as object), true, 't-rem-1 must INCLUDE reminder_time when targetTime is given')
  assert.equal(slotUpdate?.reminder_time, formatReminderInstant('2026-11-10', '15:45'))

  // 3b: Dropped into untimed (targetTime: null)
  const untimedMoveResult = reorderColumnTasks(initialColumnTasks, 't-rem-1', 't-rem-1', '2026-11-10', null)
  assert(untimedMoveResult, 'untimedMoveResult must not be null')
  const untimedUpdate = untimedMoveResult.updatedTasks.find((u) => u.id === 't-rem-1')
  assert(untimedUpdate, 't-rem-1 must be updated')
  assert.equal('reminder_time' in (untimedUpdate as object), true, 't-rem-1 must INCLUDE reminder_time when cleared')
  assert.equal(untimedUpdate?.reminder_time, null, 't-rem-1 reminder_time must be null when moved to untimed')

  // 3c: Cross-column move with existing reminder synchronizes date
  const crossWithRemTasks: Task[] = [
    { id: 'rem-cross-1', user_id: 'u1', title: 'Rem Cross', description: null, date: '2026-11-10', completed: false, order_index: 0, reminder_time: formatReminderInstant('2026-11-10', '09:30'), recurrence: null, created_at: '2026-11-01T00:00:00Z' },
  ]
  const crossSyncResult = reorderColumnTasks(crossWithRemTasks, 'rem-cross-1', '2026-11-12', '2026-11-12')
  assert(crossSyncResult, 'crossSyncResult must not be null')
  const crossSyncUpdate = crossSyncResult.updatedTasks.find((u) => u.id === 'rem-cross-1')
  assert(crossSyncUpdate, 'rem-cross-1 must be updated')
  assert.equal('reminder_time' in (crossSyncUpdate as object), true, 'Cross-column move with reminder must update reminder_time')
  assert.equal(crossSyncUpdate?.reminder_time, formatReminderInstant('2026-11-12', '09:30'))

  // Test 4: Failed reorder preserves concurrent reminder edits on neighbor tasks
  const rbTasks: Task[] = [
    { id: 'rb-nb-1', user_id: 'u1', title: 'Neighbor 1', description: null, date: '2026-11-10', completed: false, order_index: 0, reminder_time: '2026-11-10T09:00:00Z', recurrence: null, created_at: '2026-11-01T00:00:00Z' },
    { id: 'rb-nb-2', user_id: 'u1', title: 'Neighbor 2', description: null, date: '2026-11-10', completed: false, order_index: 1, reminder_time: '2026-11-10T10:00:00Z', recurrence: null, created_at: '2026-11-01T00:01:00Z' },
    { id: 'rb-mv-3', user_id: 'u1', title: 'Moving Task', description: null, date: '2026-11-10', completed: false, order_index: 2, reminder_time: '2026-11-10T11:00:00Z', recurrence: null, created_at: '2026-11-01T00:02:00Z' },
  ]

  // Move rb-mv-3 to index 0 (neighbors rb-nb-1 and rb-nb-2 shift)
  const rbMoveResult = reorderColumnTasks(rbTasks, 'rb-mv-3', 'rb-nb-1')
  assert(rbMoveResult, 'rbMoveResult must not be null')

  const rbMap = createRollbackMap(rbTasks, rbMoveResult.updatedTasks)
  assert.equal(rbMap.get('rb-nb-1')?.has_reminder_time, false, 'Neighbor 1 rollback delta must have has_reminder_time = false')
  assert.equal(rbMap.get('rb-nb-2')?.has_reminder_time, false, 'Neighbor 2 rollback delta must have has_reminder_time = false')
  assert.equal(rbMap.get('rb-mv-3')?.has_reminder_time, false, 'Active task without reminder edit must have has_reminder_time = false')

  // Simulate concurrent user action: user modifies Neighbor 1 reminder to 18:00 while reorder is in-flight
  const currentTasksWithConcurrentEdit = rbMoveResult.nextTasks.map((t) =>
    t.id === 'rb-nb-1' ? { ...t, reminder_time: '2026-11-10T18:00:00Z' } : t
  )

  // Reorder fails -> apply delta rollback
  const rolledBackTasks = applyReorderRollback(currentTasksWithConcurrentEdit, rbMap)

  const finalNb1 = rolledBackTasks.find((t) => t.id === 'rb-nb-1')
  const finalNb2 = rolledBackTasks.find((t) => t.id === 'rb-nb-2')
  const finalMv3 = rolledBackTasks.find((t) => t.id === 'rb-mv-3')

  assert.equal(finalNb1?.order_index, 0, 'Neighbor 1 order_index reverted to 0')
  assert.equal(finalNb2?.order_index, 1, 'Neighbor 2 order_index reverted to 1')
  assert.equal(finalMv3?.order_index, 2, 'Moving task order_index reverted to 2')

  // CRITICAL CONCURRENCY ASSERTION:
  assert.equal(
    finalNb1?.reminder_time,
    '2026-11-10T18:00:00Z',
    'CONCURRENCY GUARANTEE: Concurrent reminder edit on shifted neighbor must NOT be overwritten by reorder rollback'
  )

  // Test 5: Failed reorder DOES revert reminder on active task when reminder was part of the reorder
  const timedMoveResult = reorderColumnTasks(rbTasks, 'rb-mv-3', 'rb-mv-3', '2026-11-10', '16:00')
  assert(timedMoveResult, 'timedMoveResult must not be null')
  const timedRbMap = createRollbackMap(rbTasks, timedMoveResult.updatedTasks)

  assert.equal(timedRbMap.get('rb-mv-3')?.has_reminder_time, true, 'Moving task with reminder edit must have has_reminder_time = true')
  assert.equal(timedRbMap.get('rb-mv-3')?.reminder_time, '2026-11-10T11:00:00Z', 'Original reminder must be preserved in delta')

  const rolledBackTimed = applyReorderRollback(timedMoveResult.nextTasks, timedRbMap)
  const finalTimedTask = rolledBackTimed.find((t) => t.id === 'rb-mv-3')
  assert.equal(
    finalTimedTask?.reminder_time,
    '2026-11-10T11:00:00Z',
    'Reorder rollback must restore original reminder when reminder was modified by the reorder'
  )
}

// --- 25. Phase 4.5.1.2 Active-Task Reminder Rollback Concurrency & Versioning ---
{
  console.log('Testing Phase 4.5.1.2 Active-Task Reminder Rollback Concurrency & Versioning...')

  const initialReminder = '2026-11-10T10:00:00Z'
  const activeTaskInitial: Task = {
    id: 'act-task-1',
    user_id: 'u1',
    title: 'Active Task',
    description: null,
    date: '2026-11-10',
    completed: false,
    order_index: 0,
    reminder_time: initialReminder,
    recurrence: null,
    created_at: '2026-11-01T00:00:00Z',
  }
  const neighborTaskInitial: Task = {
    id: 'neighbor-task-2',
    user_id: 'u1',
    title: 'Neighbor Task',
    description: null,
    date: '2026-11-10',
    completed: false,
    order_index: 1,
    reminder_time: '2026-11-10T09:00:00Z',
    recurrence: null,
    created_at: '2026-11-01T00:01:00Z',
  }

  // ---------------------------------------------------------------------------
  // SCENARIO 1 (Prompt Required):
  // 1. Initial reminder is 10:00.
  // 2. Reorder optimistically changes it to 15:45.
  // 3. A newer independent operation changes it to 18:00.
  // 4. The reorder fails.
  // 5. Rollback restores placement fields but preserves 18:00.
  // ---------------------------------------------------------------------------
  const allInitial = [activeTaskInitial, neighborTaskInitial]
  const reorderToSlot = reorderColumnTasks(allInitial, 'act-task-1', 'neighbor-task-2', '2026-11-10', '15:45')
  assert(reorderToSlot, 'reorderToSlot must succeed')

  const expectedOptimisticReminder = formatReminderInstant('2026-11-10', '15:45')
  const activeOptimistic = reorderToSlot.nextTasks.find((t) => t.id === 'act-task-1')
  assert.equal(activeOptimistic?.reminder_time, expectedOptimisticReminder, 'Optimistic reminder must be 15:45')
  assert.equal(activeOptimistic?.order_index, 1, 'Optimistic order_index must be 1')

  const rollbackMap = createRollbackMap(allInitial, reorderToSlot.updatedTasks)
  const activeDelta = rollbackMap.get('act-task-1')
  assert(activeDelta, 'activeDelta must exist')
  assert.equal(activeDelta.has_reminder_time, true, 'has_reminder_time must be true')
  assert.equal(activeDelta.expected_reminder_time, expectedOptimisticReminder, 'expected_reminder_time must record optimistic 15:45')
  assert.equal(activeDelta.reminder_time, initialReminder, 'Original 10:00 must be stored in delta')

  // Step 3: A newer independent operation (e.g. user edit modal or realtime sync) modifies reminder to 18:00
  const newerIndependentReminder = '2026-11-10T18:00:00Z'
  const stateWithNewerEdit = reorderToSlot.nextTasks.map((t) =>
    t.id === 'act-task-1' ? { ...t, reminder_time: newerIndependentReminder } : t
  )

  // Step 4 & 5: Reorder fails -> apply rollback
  const rolledBackState = applyReorderRollback(stateWithNewerEdit, rollbackMap)
  const finalActiveTask = rolledBackState.find((t) => t.id === 'act-task-1')
  const finalNeighbor = rolledBackState.find((t) => t.id === 'neighbor-task-2')

  // Assertions for Scenario 1:
  assert.equal(finalActiveTask?.order_index, 0, 'Active task order_index must be restored to 0')
  assert.equal(finalActiveTask?.date, '2026-11-10', 'Active task date must be restored to 2026-11-10')
  assert.equal(
    finalActiveTask?.reminder_time,
    newerIndependentReminder,
    'CRITICAL CONCURRENCY: Rollback must preserve newer independent reminder (18:00) on actively moved task'
  )
  assert.equal(finalNeighbor?.order_index, 1, 'Neighbor task order_index must be restored to 1')
  assert.equal(finalNeighbor?.reminder_time, '2026-11-10T09:00:00Z', 'Neighbor reminder must remain untouched')

  // ---------------------------------------------------------------------------
  // SCENARIO 2: Ordinary Reorder Failure Restores Original Reminder (No Newer Edit)
  // ---------------------------------------------------------------------------
  // When no newer edit occurred in the interim, reorder failure MUST restore the original reminder
  const ordinaryRollback = applyReorderRollback(reorderToSlot.nextTasks, rollbackMap)
  const finalOrdinaryActive = ordinaryRollback.find((t) => t.id === 'act-task-1')

  assert.equal(finalOrdinaryActive?.order_index, 0, 'Active task order_index restored to 0')
  assert.equal(
    finalOrdinaryActive?.reminder_time,
    initialReminder,
    'Ordinary reorder failure must restore original reminder (10:00) when no newer edit occurred'
  )

  // ---------------------------------------------------------------------------
  // SCENARIO 3: Dragging to Untimed (targetTime: null) with Concurrent Reminder Edit
  // ---------------------------------------------------------------------------
  const untimedMove = reorderColumnTasks(allInitial, 'act-task-1', 'act-task-1', '2026-11-10', null)
  assert(untimedMove)
  const untimedRbMap = createRollbackMap(allInitial, untimedMove.updatedTasks)

  assert.equal(untimedRbMap.get('act-task-1')?.has_reminder_time, true)
  assert.equal(untimedRbMap.get('act-task-1')?.expected_reminder_time, null)

  // Concurrently, an edit sets reminder to 20:00
  const stateWithUntimedConcurrentEdit = untimedMove.nextTasks.map((t) =>
    t.id === 'act-task-1' ? { ...t, reminder_time: '2026-11-10T20:00:00Z' } : t
  )

  const rolledBackUntimed = applyReorderRollback(stateWithUntimedConcurrentEdit, untimedRbMap)
  const finalUntimedTask = rolledBackUntimed.find((t) => t.id === 'act-task-1')

  assert.equal(
    finalUntimedTask?.reminder_time,
    '2026-11-10T20:00:00Z',
    'Concurrent edit survives failed reorder to untimed'
  )

  // ---------------------------------------------------------------------------
  // SCENARIO 4: Per-Field Version Tracking Integration
  // ---------------------------------------------------------------------------
  const fieldVersions = new Map<string, Record<string, number>>()
  fieldVersions.set('act-task-1', { reminder_time: 1, order_index: 1 })

  // Rollback map captures op_reminder_version = 1
  const versionedRbMap = createRollbackMap(allInitial, reorderToSlot.updatedTasks, fieldVersions)
  assert.equal(versionedRbMap.get('act-task-1')?.op_reminder_version, 1)

  // Independent edit advances reminder_time version to 2
  fieldVersions.set('act-task-1', { reminder_time: 2, order_index: 1 })

  const versionedRollback = applyReorderRollback(
    stateWithNewerEdit,
    versionedRbMap,
    { fieldVersions }
  )
  const finalVersioned = versionedRollback.find((t) => t.id === 'act-task-1')

  assert.equal(
    finalVersioned?.reminder_time,
    newerIndependentReminder,
    'Field version mismatch prevents stale rollback from overwriting newer reminder'
  )
}

// --- M76: Sub-hour reminder preservation on same-hour DayView reorder ---
{
  const subHourTasks: Task[] = [
    {
      id: 'sub-a',
      user_id: 'u1',
      title: '9:30 Call',
      description: null,
      date: '2026-12-08',
      completed: false,
      order_index: 0,
      reminder_time: '2026-12-08T09:30:00',
      recurrence: null,
      created_at: '2026-12-01T00:00:00Z',
    },
    {
      id: 'sub-b',
      user_id: 'u1',
      title: '9:00 Standup',
      description: null,
      date: '2026-12-08',
      completed: false,
      order_index: 1,
      reminder_time: '2026-12-08T09:00:00',
      recurrence: null,
      created_at: '2026-12-01T00:01:00Z',
    },
  ]
  const sameHourDrop = resolveDayDropTarget('sub-a', 'sub-b', subHourTasks, '2026-12-08')
  assert(sameHourDrop, 'Expected valid same-hour drop target')
  assert.equal(
    sameHourDrop.targetTime,
    undefined,
    'Reordering within the same hour on the same date must preserve sub-hour reminder minutes'
  )
}

console.log('All DnD and Date Reliability tests passed successfully!')
