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

import { evaluateFieldRollback, applyFieldRollback } from './taskRollback'

console.log('=== taskRollback Pure Field-Level Rollback Unit Tests ===\n')

let passed = 0

function runTest(name: string, fn: () => void) {
  try {
    fn()
    console.log(`[PASS] ${name}`)
    passed++
  } catch (err) {
    console.error(`[FAIL] ${name}`)
    throw err
  }
}

// -----------------------------------------------------------------------------
// Test 1: Orthogonal fields (Update A priority fails, Update B title preserved)
// -----------------------------------------------------------------------------
runTest('1. Orthogonal fields: Priority rollback preserves concurrent title edit', () => {
  const currentTask = { id: '1', title: 'New Title', priority: 'high', completed: false }
  const updatesA = { priority: 'high' }
  const previousFieldsA = { priority: 'low' }
  const opFieldVersionsA = { priority: 1 }
  const currentFieldVersions = { priority: 1, title: 1 }

  const result = applyFieldRollback(
    currentTask,
    updatesA,
    previousFieldsA,
    opFieldVersionsA,
    currentFieldVersions
  )

  assert.equal(result.priority, 'low', 'Priority should revert to low')
  assert.equal(result.title, 'New Title', 'Title should remain New Title (not wiped out)')
  assert.equal(result.completed, false, 'Completed status untouched')
})

// -----------------------------------------------------------------------------
// Test 2: Overlapping field - Older fails after newer succeeds (stale rollback skipped)
// -----------------------------------------------------------------------------
runTest('2. Overlapping field: Stale older rollback is skipped when newer has succeeded', () => {
  const currentTask = { id: '1', title: 'v2', priority: 'medium' }
  const updatesA = { title: 'v1' }
  const previousFieldsA = { title: 'v0' }
  const opFieldVersionsA = { title: 1 }
  const currentFieldVersions = { title: 2 } // Newer operation already bumped version to 2

  const evalResult = evaluateFieldRollback(
    currentTask,
    updatesA,
    previousFieldsA,
    opFieldVersionsA,
    currentFieldVersions
  )

  assert.equal(evalResult.nextTask.title, 'v2', 'Title must remain v2')
  assert.equal(evalResult.skippedKeys.length, 1, 'Title should be in skippedKeys')
  assert.equal(evalResult.skippedKeys[0], 'title', 'Skipped key must be title')
  assert.equal(evalResult.rolledBackKeys.length, 0, 'No keys should be rolled back')
})

// -----------------------------------------------------------------------------
// Test 3: Overlapping field - Newer fails while older is pending (version restores to older)
// -----------------------------------------------------------------------------
runTest('3. Overlapping field: Newer fails while older is pending, restores to older pending value', () => {
  // Op A set title to 'v1' (ver 1).
  // Op B set title to 'v2' (ver 2).
  // Op B fails while Op A is still pending:
  const currentTask = { id: '1', title: 'v2', priority: 'medium' }
  const updatesB = { title: 'v2' }
  const previousFieldsB = { title: 'v1' }
  const opFieldVersionsB = { title: 2 }
  const prevFieldVersionsB = { title: 1 }
  const currentFieldVersions = { title: 2 }

  const evalB = evaluateFieldRollback(
    currentTask,
    updatesB,
    previousFieldsB,
    opFieldVersionsB,
    currentFieldVersions,
    prevFieldVersionsB
  )

  assert.equal(evalB.nextTask.title, 'v1', 'Title reverts to v1 (Op A pending state)')
  assert.equal(evalB.nextFieldVersions.title, 1, 'Field version restored to 1')
  assert.equal(evalB.rolledBackKeys.length, 1)

  // Later, Op A also fails:
  const updatesA = { title: 'v1' }
  const previousFieldsA = { title: 'v0' }
  const opFieldVersionsA = { title: 1 }
  const prevFieldVersionsA = { title: 0 }

  const evalA = evaluateFieldRollback(
    evalB.nextTask,
    updatesA,
    previousFieldsA,
    opFieldVersionsA,
    evalB.nextFieldVersions,
    prevFieldVersionsA
  )

  assert.equal(evalA.nextTask.title, 'v0', 'Title reverts to initial v0 once Op A also fails')
  assert.equal(evalA.nextFieldVersions.title, 0, 'Field version restored to 0')
})

// -----------------------------------------------------------------------------
// Test 4: Multi-field update rollback
// -----------------------------------------------------------------------------
runTest('4. Multi-field update: Partial failure only affects matching versions', () => {
  const currentTask = { id: '1', title: 'Updated Title', description: 'New Description', priority: 'high' }
  // Op A updated title and description together
  const updates = { title: 'Updated Title', description: 'New Description' }
  const previousFields = { title: 'Old Title', description: 'Old Description' }
  const opFieldVersions = { title: 1, description: 1 }
  // But a concurrent Op B already updated description to version 2
  const currentFieldVersions = { title: 1, description: 2 }

  const evalResult = evaluateFieldRollback(
    currentTask,
    updates,
    previousFields,
    opFieldVersions,
    currentFieldVersions
  )

  assert.equal(evalResult.nextTask.title, 'Old Title', 'Title reverted to Old Title')
  assert.equal(evalResult.nextTask.description, 'New Description', 'Description kept at newer version')
  assert.equal(evalResult.rolledBackKeys.includes('title'), true)
  assert.equal(evalResult.skippedKeys.includes('description'), true)
})

console.log(`\nAll ${passed} taskRollback tests passed successfully!`)
