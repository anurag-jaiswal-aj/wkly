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

console.log('All DnD and Date Reliability tests passed successfully!')
