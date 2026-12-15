import {
  toSubtaskDrafts,
  appendSubtaskDraft,
  removeSubtaskAt,
  moveSubtask,
  renameSubtaskAt,
  toSubtasksPayload,
  getSubtaskProgress,
} from './subtaskUtils'

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`)
  }
}

function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) {
    throw new Error(`Assertion failed: ${message} (expected ${String(expected)}, got ${String(actual)})`)
  }
}

console.log('=== Subtask Lifecycle & Ordering Unit Tests ===')

// 1. toSubtaskDrafts normalizes order_index and assigns stable client keys
const initial = toSubtaskDrafts([
  { id: 's1', title: 'First', completed: false, order_index: 5 },
  { title: 'Second', completed: true, order_index: 9 },
])
assertEqual(initial.length, 2, 'Initial length')
assertEqual(initial[0].order_index, 0, 'First normalized order_index')
assertEqual(initial[1].order_index, 1, 'Second normalized order_index')
assertEqual(initial[0].clientKey, 's1', 'Existing id preserved as clientKey')
assert(initial[1].clientKey.startsWith('subtask-key-'), 'Generated clientKey for unsaved item')
console.log('[PASS] 1. toSubtaskDrafts normalizes order_index and assigns stable client keys')

// 2. appendSubtaskDraft trims title and rejects blank strings
assertEqual(appendSubtaskDraft(initial, '   '), null, 'Blank title rejected')
const afterAppend = appendSubtaskDraft(initial, '  Third item  ', 'task-1')
assert(afterAppend !== null, 'Valid append returns list')
assertEqual(afterAppend.length, 3, 'Length after append')
assertEqual(afterAppend[2].title, 'Third item', 'Title trimmed')
assertEqual(afterAppend[2].order_index, 2, 'Sequential order_index on append')
console.log('[PASS] 2. appendSubtaskDraft trims valid titles and rejects empty input')

// 3. removeSubtaskAt + appendSubtaskDraft prevents order_index collisions
const afterRemoveFirst = removeSubtaskAt(afterAppend, 0)
assertEqual(afterRemoveFirst.length, 2, 'Length after removing first item')
assertEqual(afterRemoveFirst[0].title, 'Second', 'Second shifted to index 0')
assertEqual(afterRemoveFirst[0].order_index, 0, 'Re-indexed to 0')
assertEqual(afterRemoveFirst[1].order_index, 1, 'Re-indexed to 1')
const afterReAppend = appendSubtaskDraft(afterRemoveFirst, 'Fourth item', 'task-1')!
assertEqual(afterReAppend[2].order_index, 2, 'No duplicate order_index after remove + add')
console.log('[PASS] 3. removeSubtaskAt + appendSubtaskDraft avoids order_index collision')

// 4. moveSubtask reorders items and preserves clientKey + sequential order_index
const movedUp = moveSubtask(afterReAppend, 2, 'up')
assertEqual(movedUp[1].title, 'Fourth item', 'Item moved up to index 1')
assertEqual(movedUp[1].order_index, 1, 'Moved item order_index updated')
assertEqual(movedUp[2].title, 'Third item', 'Previous index 1 shifted to index 2')
assertEqual(movedUp[2].order_index, 2, 'Shifted item order_index updated')
assertEqual(moveSubtask(movedUp, 0, 'up'), movedUp, 'Moving top item up is a no-op')
assertEqual(moveSubtask(movedUp, 2, 'down'), movedUp, 'Moving bottom item down is a no-op')
console.log('[PASS] 4. moveSubtask reorders cleanly and enforces bounds')

// 5. renameSubtaskAt trims non-empty names and rejects blank/unchanged edits
const blankRename = renameSubtaskAt(movedUp, 0, '   ')
assertEqual(blankRename.updated, false, 'Blank rename rejected')
assertEqual(blankRename.items[0].title, 'Second', 'Original title preserved on blank rename')
const validRename = renameSubtaskAt(movedUp, 0, '  Second (edited)  ')
assertEqual(validRename.updated, true, 'Valid rename applied')
assertEqual(validRename.items[0].title, 'Second (edited)', 'Trimmed title saved')
console.log('[PASS] 5. renameSubtaskAt validates non-empty titles and preserves original on blank')

// 6. toSubtasksPayload & getSubtaskProgress
const payload = toSubtasksPayload(validRename.items)
assertEqual(payload.length, 3, 'Payload length matches')
assertEqual(payload[0].order_index, 0, 'Payload order_index 0')
assertEqual(payload[1].order_index, 1, 'Payload order_index 1')
assertEqual(payload[2].order_index, 2, 'Payload order_index 2')
assert(!('clientKey' in payload[0]), 'clientKey stripped from payload')

const progress = getSubtaskProgress(payload)
assertEqual(progress.completed, 1, '1 completed subtask')
assertEqual(progress.total, 3, '3 total subtasks')
assertEqual(progress.percentage, 33, '33% progress')
assertEqual(getSubtaskProgress([]).total, 0, 'Empty subtasks progress total is 0')
console.log('[PASS] 6. toSubtasksPayload strips client keys and getSubtaskProgress computes counts')

console.log('\nAll 6 subtask lifecycle unit tests passed!')
