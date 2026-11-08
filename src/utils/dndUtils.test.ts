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

console.log('All DnD and Date Reliability tests passed successfully!')
