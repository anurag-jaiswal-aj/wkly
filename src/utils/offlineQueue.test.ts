function assert(condition: boolean, message: string): void {
  if (!condition) throw new Error(`Assertion failed: ${message}`)
}

function assertEqual<T>(actual: T, expected: T, message: string): void {
  const a = JSON.stringify(actual)
  const e = JSON.stringify(expected)
  if (a !== e) throw new Error(`Assertion failed (${message}): expected ${e}, got ${a}`)
}
import {
  getOfflineQueueStorageKey,
  isValidOfflineQueueItem,
  parseOfflineQueue,
  enqueueOfflineItem,
  classifyReplayError,
  replayOfflineQueue,
  type OfflineQueueItem,
} from '../hooks/useOfflineQueue'

console.log('=== Offline Queue Unit Tests ===')

// 1. User-scoped storage key isolation
assertEqual(getOfflineQueueStorageKey('user-a'), 'wkly_offline_queue_user-a', 'user-a key')
assertEqual(getOfflineQueueStorageKey('user-b'), 'wkly_offline_queue_user-b', 'user-b key')
assertEqual(getOfflineQueueStorageKey(null), null, 'null key fails closed')
assertEqual(getOfflineQueueStorageKey(undefined), null, 'undefined key fails closed')
assertEqual(getOfflineQueueStorageKey(''), null, 'empty string key fails closed')
console.log('[PASS] 1. User-scoped storage key isolates queues per user')

// 2. Valid queue restoration
const validItem: OfflineQueueItem = {
  id: 'item-1',
  action: 'create',
  table: 'tasks',
  data: { title: 'Test' },
  timestamp: 1700000000000,
}
assertEqual(parseOfflineQueue(JSON.stringify([validItem])), [validItem], 'valid queue')
console.log('[PASS] 2. Valid queue restoration succeeds')

// 3. Malformed JSON & non-array JSON
assertEqual(parseOfflineQueue('{corrupted-json'), [], 'corrupted json')
assertEqual(parseOfflineQueue('{"not":"an-array"}'), [], 'non-array json')
assertEqual(parseOfflineQueue('null'), [], 'null json')
console.log('[PASS] 3. Malformed JSON & non-array JSON degrade safely to []')

// 4. Partially malformed queue entries preserve valid entries
const mixed = [
  null,
  { id: '', action: 'create', table: 'tasks', data: {}, timestamp: 1 },
  { id: 'bad-action', action: 'drop', table: 'tasks', data: {}, timestamp: 1 },
  validItem,
]
assertEqual(parseOfflineQueue(JSON.stringify(mixed)), [validItem], 'mixed queue')
assertEqual(isValidOfflineQueueItem(validItem), true, 'valid item')
assertEqual(isValidOfflineQueueItem(null), false, 'null item')
console.log('[PASS] 4. Partially malformed entries are filtered while preserving valid entries')

// 5. Duplicate prevention & ordering
let queue: OfflineQueueItem[] = []
queue = enqueueOfflineItem(queue, { action: 'create', table: 'tasks', data: { title: 'A' } })
queue = enqueueOfflineItem(queue, { action: 'create', table: 'tasks', data: { title: 'A' } })
assert(queue.length === 1, 'Duplicate operation should not be appended')
queue = enqueueOfflineItem(queue, { action: 'update', table: 'tasks', data: { id: '1', title: 'B' } })
assertEqual(queue.length, 2, 'queue length 2')
assertEqual(queue[0].action, 'create', 'first action create')
assertEqual(queue[1].action, 'update', 'second action update')
console.log('[PASS] 5. Duplicate prevention & FIFO ordering work')

async function runReplayTests() {
  // 6. Error classification
  assertEqual(classifyReplayError(new TypeError('Failed to fetch')), 'transient', 'network error is transient')
  assertEqual(classifyReplayError({ status: 503 }), 'transient', '503 is transient')
  assertEqual(classifyReplayError({ status: 429 }), 'transient', '429 is transient')
  assertEqual(classifyReplayError({ code: 'PT409', status: 409 }), 'permanent', 'PT409 is permanent')
  assertEqual(classifyReplayError({ status: 400 }), 'permanent', '400 is permanent')
  console.log('[PASS] 6. Failure classification distinguishes transient vs permanent')

  // 7. Dependent ordering + partial replay + independent progress
  const items: OfflineQueueItem[] = [
    { id: '1', action: 'create', table: 'tasks', data: { id: 'task-1', title: 'T1' }, timestamp: 1 },
    { id: '2', action: 'update', table: 'tasks', data: { id: 'task-1', title: 'T1b' }, timestamp: 2 },
    { id: '3', action: 'create', table: 'tasks', data: { id: 'task-2', title: 'T2' }, timestamp: 3 },
  ]
  const executed: string[] = []
  const res1 = await replayOfflineQueue(items, async (item) => {
    executed.push(item.id)
    if (item.id === '1') throw Object.assign(new Error('Network down'), { status: 503 })
  })
  assertEqual(executed, ['1', '3'], 'item 2 blocked by failed item 1, independent item 3 proceeds')
  assertEqual(res1.succeededIds, ['3'], 'item 3 succeeded')
  assertEqual(res1.transientFailedIds, ['1'], 'item 1 transient failed')
  assertEqual(res1.remaining.map((i) => i.id), ['1', '2'], 'item 1 and blocked item 2 retained')
  assertEqual(res1.remaining[0].retryCount, 1, 'retryCount incremented')
  console.log('[PASS] 7. Partial replay, dependent blocking, and transient retention work')

  // 8. Permanent failure is not retried on subsequent replay
  const permItems: OfflineQueueItem[] = [
    { id: 'p1', action: 'update', table: 'tasks', data: { id: 'task-9', title: 'X' }, timestamp: 1 },
  ]
  const res2 = await replayOfflineQueue(permItems, async () => {
    throw Object.assign(new Error('Conflict'), { code: 'PT409', status: 409 })
  })
  assertEqual(res2.permanentFailedIds, ['p1'], 'p1 marked permanent failure')
  assertEqual(res2.remaining[0].status, 'failed', 'p1 status set to failed')

  let retried = false
  const res3 = await replayOfflineQueue(res2.remaining, async () => {
    retried = true
  })
  assertEqual(retried, false, 'permanently failed item is not auto-retried')
  assertEqual(res3.remaining.length, 1, 'permanently failed item preserved')
  console.log('[PASS] 8. Permanent failure is marked failed and not auto-retried')

  // 9. Abort mid-replay preserves remaining items
  let abort = false
  const res4 = await replayOfflineQueue(
    items,
    async () => {
      abort = true
    },
    () => abort
  )
  assertEqual(res4.succeededIds, ['1'], 'first item succeeded before abort')
  assertEqual(res4.remaining.map((i) => i.id), ['2', '3'], 'remaining items preserved on abort')
  console.log('[PASS] 9. Mid-replay abort (unmount/account switch) preserves remaining items')

  // 10. nextRetryAt backoff window is respected per-item and blocks dependent entity
  const futureRetryMs = Date.now() + 60_000
  const backoffItems: OfflineQueueItem[] = [
    { id: 'b1', action: 'update', table: 'tasks', data: { p_id: 'task-backoff' }, timestamp: 1, nextRetryAt: futureRetryMs },
    { id: 'b2', action: 'delete', table: 'tasks', data: { p_id: 'task-backoff' }, timestamp: 2 },
    { id: 'b3', action: 'update', table: 'tasks', data: { p_id: 'task-ready' }, timestamp: 3 },
  ]
  const executedBackoff: string[] = []
  const res5 = await replayOfflineQueue(backoffItems, async (item) => {
    executedBackoff.push(item.id)
  })
  assertEqual(executedBackoff, ['b3'], 'only ready item executes while backoff item and its dependent stay queued')
  assertEqual(res5.remaining.map((i) => i.id), ['b1', 'b2'], 'backoff item and dependent remain in queue')
  console.log('[PASS] 10. Per-item nextRetryAt backoff is enforced and blocks dependent entity')

  console.log('\nAll 10 offline queue unit tests passed!')
}

runReplayTests().catch((err) => {
  console.error(err)
  throw err
})
