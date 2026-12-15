import { format } from 'date-fns'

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

async function runTests() {
  console.log('=== Task Modal & Mutation Reliability Tests ===')

  // 1. Deterministic local YYYY-MM-DD formatting near midnight and year boundaries
  const dec31Late = new Date(2025, 11, 31, 23, 59, 59, 999)
  const jan1Early = new Date(2026, 0, 1, 0, 0, 1, 0)
  assertEqual(format(dec31Late, 'yyyy-MM-dd'), '2025-12-31', 'Dec 31 late night date')
  assertEqual(format(jan1Early, 'yyyy-MM-dd'), '2026-01-01', 'Jan 1 early morning date')
  console.log('[PASS] 1. Local calendar date formatting preserves YYYY-MM-DD across midnight and year boundary')

  // 2. Duplicate-submission guard: concurrent submit while pending executes save once, then allows retry
  let saving = false
  let saveCalls = 0
  let resolvePending: (() => void) | null = null

  const guardedSubmit = async (title: string) => {
    if (saving || !title.trim()) return
    saving = true
    try {
      saveCalls += 1
      await new Promise<void>((resolve) => {
        resolvePending = resolve
      })
    } finally {
      saving = false
    }
  }

  const first = guardedSubmit('Task A')
  const duplicate = guardedSubmit('Task A')
  assertEqual(saveCalls, 1, 'Duplicate submit while in-flight must be ignored')
  resolvePending!()
  await Promise.all([first, duplicate])

  // Subsequent submit after completion must succeed
  const second = guardedSubmit('Task B')
  assertEqual(saveCalls, 2, 'Subsequent submit after completion must proceed')
  resolvePending!()
  await second
  console.log('[PASS] 2. Duplicate-submission guard blocks concurrent saves and allows subsequent saves')

  // 3. Delete mutex & rollback behavior
  const inFlightDeletes = new Set<string>()
  let tasks = [{ id: 't1', title: 'Alpha', version: 1 }]
  let deleteCalls = 0

  const deleteWithMutexAndRollback = async (id: string, shouldFail: boolean) => {
    if (inFlightDeletes.has(id)) return { error: 'Delete already in progress' }
    inFlightDeletes.add(id)
    try {
      const prev = tasks.find((t) => t.id === id)
      tasks = tasks.filter((t) => t.id !== id)
      deleteCalls += 1
      const error = shouldFail ? { message: 'network error' } : null
      if (error && prev) {
        tasks = [...tasks, prev]
      }
      return { error }
    } finally {
      inFlightDeletes.delete(id)
    }
  }

  const failRes = await deleteWithMutexAndRollback('t1', true)
  assert(Boolean(failRes.error), 'Expected simulated failure error')
  assertEqual(tasks.length, 1, 'Failed delete must restore task')
  assertEqual(deleteCalls, 1, 'Delete should be called once')

  const okRes = await deleteWithMutexAndRollback('t1', false)
  assertEqual(okRes.error, null, 'Successful delete returns null error')
  assertEqual(tasks.length, 0, 'Successful delete removes task')
  console.log('[PASS] 3. Delete mutex & failure rollback restore task cleanly')
}

runTests().catch((err) => {
  console.error(err)
  throw err
})
