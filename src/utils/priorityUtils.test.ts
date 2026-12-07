import { Task } from '@/types'
import {
  normalizePriority,
  getPriorityRank,
  matchesPriorityFilter,
  sortTasksByPriority,
} from './priorityUtils'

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

function makeTask(
  id: string,
  priority: Task['priority'] | string,
  orderIndex: number,
  completed = false,
  createdAt = '2026-12-05T00:00:00Z'
): Task {
  return {
    id,
    user_id: 'u1',
    title: `Task ${id}`,
    description: null,
    date: '2026-12-05',
    completed,
    order_index: orderIndex,
    reminder_time: null,
    recurrence: null,
    created_at: createdAt,
    priority: priority as Task['priority'],
  }
}

console.log('=== Priority System & Triage Unit Tests ===')

// 1. normalizePriority handles valid, null, undefined, and unexpected legacy values
assertEqual(normalizePriority('high'), 'high', 'high')
assertEqual(normalizePriority('medium'), 'medium', 'medium')
assertEqual(normalizePriority('low'), 'low', 'low')
assertEqual(normalizePriority(null), null, 'null')
assertEqual(normalizePriority(undefined), null, 'undefined')
assertEqual(normalizePriority('urgent'), null, 'unexpected legacy string -> null')
assertEqual(normalizePriority(''), null, 'empty string -> null')
console.log('[PASS] 1. normalizePriority safely handles valid, null, undefined, and legacy values')

// 2. getPriorityRank produces deterministic weights
assert(getPriorityRank('high') > getPriorityRank('medium'), 'high > medium')
assert(getPriorityRank('medium') > getPriorityRank('low'), 'medium > low')
assert(getPriorityRank('low') > getPriorityRank(null), 'low > none')
assertEqual(getPriorityRank('invalid'), 0, 'invalid -> 0')
console.log('[PASS] 2. getPriorityRank produces monotonic triage weights')

// 3. matchesPriorityFilter handles all, high, medium, low, and none
const highTask = makeTask('h', 'high', 0)
const medTask = makeTask('m', 'medium', 1)
const lowTask = makeTask('l', 'low', 2)
const noneTask = makeTask('n', null, 3)
const legacyTask = makeTask('x', 'legacy-weird', 4)

assert(matchesPriorityFilter(highTask, 'all'), 'all matches high')
assert(matchesPriorityFilter(noneTask, 'all'), 'all matches null')
assert(matchesPriorityFilter(highTask, 'high'), 'high matches high')
assert(matchesPriorityFilter(lowTask, 'low'), 'low matches low')
assert(!matchesPriorityFilter(medTask, 'high'), 'high excludes medium')
assert(matchesPriorityFilter(noneTask, 'none'), 'none matches null')
assert(matchesPriorityFilter(legacyTask, 'none'), 'none matches invalid legacy priority')
console.log('[PASS] 3. matchesPriorityFilter filters accurately across all modes')

// 4. sortTasksByPriority sorts deterministically (rank desc, then order_index, created_at, id)
const unsorted = [
  makeTask('t-none', null, 0),
  makeTask('t-low', 'low', 0),
  makeTask('t-high-2', 'high', 2),
  makeTask('t-med', 'medium', 1),
  makeTask('t-high-1', 'high', 1),
  makeTask('t-high-1b', 'high', 1, false, '2026-12-05T00:00:01Z'),
]
const sorted = sortTasksByPriority(unsorted)
assertEqual(sorted.map((t) => t.id).join(','), 't-high-1,t-high-1b,t-high-2,t-med,t-low,t-none', 'Deterministic priority + tie-break order')
// Does not mutate original array
assertEqual(unsorted[0].id, 't-none', 'Original array not mutated')
console.log('[PASS] 4. sortTasksByPriority sorts deterministically without mutating input')

console.log('\nAll 4 priority system unit tests passed!')
