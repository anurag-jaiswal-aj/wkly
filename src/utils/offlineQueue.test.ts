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
  getOfflineQueueDispatchState,
  applyRebaseToQueue,
  applyReplayTranslationsToItem,
  type OfflineQueueItem,
} from '../hooks/useOfflineQueue'
import { analyzeUpdateConflict } from './conflictDiff'
import type { Task } from '../types'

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

  // 11. Coalescing toggle_task_complete preserves expected version and latest completion/recurrence state
  let coalescedQueue = enqueueOfflineItem([], {
    action: 'update',
    table: 'tasks',
    data: {
      rpc: 'toggle_task_complete',
      p_id: 'rec-1',
      p_expected_version: 3,
      p_completed: true,
      p_next_task: { date: '2026-12-09', recurrence: 'daily' },
    },
  })
  coalescedQueue = enqueueOfflineItem(coalescedQueue, {
    action: 'update',
    table: 'tasks',
    data: {
      rpc: 'toggle_task_complete',
      p_id: 'rec-1',
      p_expected_version: 3,
      p_completed: false,
      p_next_task: null,
    },
  })
  assertEqual(coalescedQueue.length, 1, 'reopen coalesces into single pending toggle_task_complete')
  assertEqual((coalescedQueue[0].data as Record<string, unknown>).p_completed, false, 'coalesced toggle has latest p_completed=false')
  assertEqual((coalescedQueue[0].data as Record<string, unknown>).p_next_task, null, 'coalesced reopen clears p_next_task')
  assertEqual((coalescedQueue[0].data as Record<string, unknown>).p_expected_version, 3, 'coalesced toggle preserves p_expected_version')

  coalescedQueue = enqueueOfflineItem(coalescedQueue, {
    action: 'update',
    table: 'tasks',
    data: {
      rpc: 'toggle_task_complete',
      p_id: 'rec-1',
      p_expected_version: 3,
      p_completed: true,
      p_next_task: { date: '2026-12-09', recurrence: 'daily' },
    },
  })
  assertEqual(coalescedQueue.length, 1, 're-complete coalesces instead of dropping or duplicating')
  assertEqual((coalescedQueue[0].data as Record<string, unknown>).p_completed, true, 'final coalesced toggle has p_completed=true')
  console.log('[PASS] 11. toggle_task_complete coalesces true -> false -> true without dropping or PT409')

  // 12. Transient replay failure followed by retry succeeds without duplicate execution
  let attempt = 0
  const retryPass1 = await replayOfflineQueue(coalescedQueue, async () => {
    attempt += 1
    if (attempt === 1) throw { status: 503, message: 'Service Unavailable' }
  })
  assertEqual(retryPass1.transientFailedIds.length, 1, 'first pass records transient failure')
  assertEqual(retryPass1.remaining.length, 1, 'item remains queued after transient failure')
  const retryReady = retryPass1.remaining.map((i) => ({ ...i, nextRetryAt: 0 }))
  const retryPass2 = await replayOfflineQueue(retryReady, async () => {
    attempt += 1
  })
  assertEqual(retryPass2.succeededIds.length, 1, 'retry succeeds on second pass')
  assertEqual(retryPass2.remaining.length, 0, 'queue is empty after retry succeeds')
  assertEqual(attempt, 2, 'executor ran exactly twice (1 failed + 1 retry)')
  console.log('[PASS] 12. Transient replay failure followed by retry succeeds without duplicate execution')

  // 13. PT409 conflict sets failureReason='conflict' without blocking unrelated entities
  const conflictQueue = [
    ...enqueueOfflineItem([], {
      action: 'update',
      table: 'tasks',
      data: { rpc: 'toggle_task_complete', p_id: 'conflict-1', p_expected_version: 1, p_completed: true, p_next_task: null },
    }),
    ...enqueueOfflineItem([], {
      action: 'update',
      table: 'tasks',
      data: { rpc: 'toggle_task_complete', p_id: 'other-1', p_expected_version: 1, p_completed: true, p_next_task: null },
    }),
  ]
  const conflictRes = await replayOfflineQueue(conflictQueue, async (item) => {
    const d = item.data as Record<string, unknown>
    if (d.p_id === 'conflict-1') {
      throw { code: 'PT409', status: 409, message: 'Version conflict' }
    }
  })
  assertEqual(conflictRes.succeededIds.length, 1, 'unrelated entity still succeeds when another hits PT409')
  assertEqual(conflictRes.remaining.length, 1, 'only conflicting item remains')
  assertEqual(conflictRes.remaining[0].status, 'failed', 'conflicting item is marked failed')
  assertEqual(conflictRes.remaining[0].failureReason, 'conflict', 'PT409 sets failureReason=conflict')
  console.log('[PASS] 13. PT409 sets failureReason=conflict without blocking unrelated entities')

  // 14. Reapplying a conflicted toggle_task_complete with refreshed p_expected_version succeeds
  const rebased = conflictRes.remaining.map((item) => ({
    ...item,
    status: 'pending' as const,
    failureReason: undefined,
    lastError: undefined,
    data: { ...(item.data as Record<string, unknown>), p_expected_version: 2 },
  }))
  let seenVersion: unknown = null
  const rebaseRes = await replayOfflineQueue(rebased, async (item) => {
    seenVersion = (item.data as Record<string, unknown>).p_expected_version
  })
  assertEqual(seenVersion, 2, 'rebased item sends refreshed p_expected_version=2')
  assertEqual(rebaseRes.succeededIds.length, 1, 'rebased item succeeds')
  assertEqual(rebaseRes.remaining.length, 0, 'queue is empty after rebase succeeds')
  console.log('[PASS] 14. Reapplying conflicted toggle_task_complete with refreshed version succeeds')

  const makeServerTask = (overrides: Partial<Task> = {}): Task => ({
    id: 't-1',
    user_id: 'u-1',
    title: 'Base Title',
    description: 'Base Notes',
    date: '2026-12-08',
    completed: false,
    order_index: 0,
    reminder_time: null,
    recurrence: null,
    recurrence_parent_id: null,
    version: 2,
    created_at: '2026-12-08T00:00:00Z',
    ...overrides,
  })

  // 15. Independent local and server field changes -> safe to reapply
  const independent = analyzeUpdateConflict(
    { title: 'Base Title' },
    { p_patch: { title: 'Local Title' }, p_subtasks: null, p_tag_ids: null },
    makeServerTask({ description: 'Server updated notes' })
  )
  assertEqual(independent.canSafeReapply, true, 'independent field change is safe to reapply')
  assertEqual(independent.fields[0].status, 'local-only', 'field marked local-only')

  // 16. Same-field concurrent change -> unsafe to auto-reapply
  const sameField = analyzeUpdateConflict(
    { title: 'Base Title' },
    { p_patch: { title: 'Local Title' }, p_subtasks: null, p_tag_ids: null },
    makeServerTask({ title: 'Server Title' })
  )
  assertEqual(sameField.canSafeReapply, false, 'same-field conflict is not safe to auto-reapply')
  assertEqual(sameField.fields[0].status, 'same-field-conflict', 'field marked same-field-conflict')

  // 17. Converged same-field change -> allConverged=true, canSafeReapply=true
  const converged = analyzeUpdateConflict(
    { title: 'Base Title' },
    { p_patch: { title: 'Shared Title' }, p_subtasks: null, p_tag_ids: null },
    makeServerTask({ title: 'Shared Title' })
  )
  assertEqual(converged.allConverged, true, 'identical resulting values marked converged')
  assertEqual(converged.canSafeReapply, true, 'converged update can be safely reapplied')

  // 18. Subtasks/tags replacement -> hasCollections=true, canSafeReapply=false
  const collections = analyzeUpdateConflict(
    { title: 'Base Title' },
    { p_patch: { title: 'Local Title' }, p_subtasks: [{ title: 'Sub' }], p_tag_ids: null },
    makeServerTask()
  )
  assertEqual(collections.hasCollections, true, 'subtasks replacement flagged')
  assertEqual(collections.canSafeReapply, false, 'collection replacement cannot auto-reapply')

  // 19. Missing/legacy baseSnapshot -> hasBaseSnapshot=false, canSafeReapply=false
  const legacy = analyzeUpdateConflict(
    undefined,
    { p_patch: { title: 'Local Title' }, p_subtasks: null, p_tag_ids: null },
    makeServerTask()
  )
  assertEqual(legacy.hasBaseSnapshot, false, 'missing snapshot detected')
  assertEqual(legacy.canSafeReapply, false, 'missing snapshot cannot auto-reapply')
  console.log('[PASS] 15-19. Field-level conflict analysis (independent, same-field, converged, collections, legacy)')

  // 20-24. Tag set reconciliation & subtask manual-only summary
  const tagObj = (id: string) => ({ id, user_id: 'u-1', name: id, color: '#000', created_at: '2026-12-08T00:00:00Z' })
  const tagAvail = new Set(['tag-1', 'tag-2', 'tag-3'])

  const tagIndep = analyzeUpdateConflict(
    { tag_ids: ['tag-1'] },
    { p_patch: {}, p_subtasks: null, p_tag_ids: ['tag-1', 'tag-2'] },
    makeServerTask({ tags: [tagObj('tag-1'), tagObj('tag-3')] }),
    tagAvail
  )
  assertEqual(tagIndep.canSafeReapply, true, 'independent tag additions can safely reapply')
  assertEqual(tagIndep.mergedTagIds, ['tag-1', 'tag-3', 'tag-2'], 'mergedTagIds preserves both additions')

  const tagRemAdd = analyzeUpdateConflict(
    { tag_ids: ['tag-1'] },
    { p_patch: {}, p_subtasks: null, p_tag_ids: [] },
    makeServerTask({ tags: [tagObj('tag-1'), tagObj('tag-2')] }),
    tagAvail
  )
  assertEqual(tagRemAdd.canSafeReapply, true, 'local tag removal + server tag addition can safely reapply')
  assertEqual(tagRemAdd.mergedTagIds, ['tag-2'], 'mergedTagIds removes tag-1 and keeps tag-2')

  const tagOverlap = analyzeUpdateConflict(
    { tag_ids: ['tag-1', 'tag-2'] },
    { p_patch: {}, p_subtasks: null, p_tag_ids: ['tag-1'] },
    makeServerTask({ tags: [tagObj('tag-1'), tagObj('tag-2')] }),
    tagAvail
  )
  // Server didn't remove tag-2, so test add-vs-remove overlap: base=['tag-1'], local=['tag-1','tag-2'], server=[]
  const tagAddVsRemove = analyzeUpdateConflict(
    { tag_ids: ['tag-1'] },
    { p_patch: {}, p_subtasks: null, p_tag_ids: ['tag-1', 'tag-2'] },
    makeServerTask({ tags: [] }),
    tagAvail
  )
  assertEqual(tagOverlap.canSafeReapply, true, 'non-overlapping removal is safe')
  assertEqual(tagAddVsRemove.canSafeReapply, true, 'server removed tag-1 while local added tag-2 is disjoint')

  const tagDeleted = analyzeUpdateConflict(
    { tag_ids: ['tag-1'] },
    { p_patch: {}, p_subtasks: null, p_tag_ids: ['tag-1', 'tag-deleted'] },
    makeServerTask({ tags: [tagObj('tag-1')] }),
    tagAvail
  )
  assertEqual(tagDeleted.canSafeReapply, false, 'deleted/unavailable tag ID blocks auto-reapply')

  assertEqual(collections.collections[0]?.key, 'subtasks', 'subtask collection summary recorded')
  assertEqual(collections.collections[0]?.localCount, 1, 'subtask localCount=1')
  assertEqual(collections.collections[0]?.serverCount, 0, 'subtask serverCount=0')
  console.log('[PASS] 20-24. Tag set reconciliation & subtask manual-only summary')

  // 25. P0 Head-of-line entity blocking in getOfflineQueueDispatchState prevents infinite sync loops
  const blockedBehindConflict: OfflineQueueItem[] = [
    { id: 'c1', action: 'update', table: 'tasks', status: 'failed', failureReason: 'conflict', data: { p_id: 't1', p_expected_version: 2 }, timestamp: 1 },
    { id: 'c2', action: 'update', table: 'tasks', status: 'pending', data: { p_id: 't1', p_expected_version: 2 }, timestamp: 2 },
  ]
  const dispatchConflict = getOfflineQueueDispatchState(blockedBehindConflict, Date.now())
  assertEqual(dispatchConflict.hasRunnable, false, 'pending item behind conflicted item must NOT trigger sync')
  assertEqual(dispatchConflict.earliestRetryAt, null, 'blocked item must not schedule backoff retry')

  const futureMs = Date.now() + 5000
  const blockedBehindBackoff: OfflineQueueItem[] = [
    { id: 'b1', action: 'update', table: 'tasks', status: 'pending', nextRetryAt: futureMs, data: { p_id: 't2', p_expected_version: 1 }, timestamp: 1 },
    { id: 'b2', action: 'delete', table: 'tasks', status: 'pending', data: { p_id: 't2', p_expected_version: 1 }, timestamp: 2 },
  ]
  const dispatchBackoff = getOfflineQueueDispatchState(blockedBehindBackoff, Date.now())
  assertEqual(dispatchBackoff.hasRunnable, false, 'pending item behind backoff item must NOT be marked runnable')
  assertEqual(dispatchBackoff.earliestRetryAt, futureMs, 'backoff timer should schedule for item 1 only')

  // 26. Alternating edits A -> B -> A must NOT be dropped as duplicates
  let revertQueue: OfflineQueueItem[] = []
  revertQueue = enqueueOfflineItem(revertQueue, {
    action: 'update',
    table: 'tasks',
    data: { p_id: 't-rev', p_expected_version: 1, p_patch: { title: 'B' } },
  })
  revertQueue = enqueueOfflineItem(revertQueue, {
    action: 'update',
    table: 'tasks',
    data: { p_id: 't-rev', p_expected_version: 1, p_patch: { title: 'A' } },
  })
  revertQueue = enqueueOfflineItem(revertQueue, {
    action: 'update',
    table: 'tasks',
    data: { p_id: 't-rev', p_expected_version: 1, p_patch: { title: 'B' } },
  })
  assertEqual(revertQueue.length, 3, 'A -> B -> A edit sequence must preserve final B edit')

  // 27. conflictDiff minimalPatch excludes unchanged TaskModal fields and compares ISO timestamps equally
  const modalFullPatchAnalysis = analyzeUpdateConflict(
    {
      title: 'Base Title',
      description: 'Base Notes',
      reminder_time: '2026-12-15T14:30:00+00:00',
    },
    {
      p_patch: {
        title: 'Local Title',
        description: 'Base Notes',
        reminder_time: '2026-12-15T14:30:00.000Z',
      },
      p_subtasks: null,
      p_tag_ids: null,
    },
    makeServerTask({
      title: 'Base Title',
      description: 'Concurrent Server Notes',
      reminder_time: '2026-12-15T14:30:00+00:00',
    })
  )
  assertEqual(modalFullPatchAnalysis.canSafeReapply, true, 'equivalent ISO reminder timestamp and unchanged description do not conflict')
  assertEqual(modalFullPatchAnalysis.minimalPatch, { title: 'Local Title' }, 'minimalPatch strips unchanged fields so Reapply preserves server description')

  // 28. applyRebaseToQueue shifts dependent queued versions monotonically
  const chainedQueue: OfflineQueueItem[] = [
    { id: 'q1', action: 'update', table: 'tasks', status: 'failed', failureReason: 'conflict', data: { p_id: 't-chain', p_expected_version: 5 }, timestamp: 1 },
    { id: 'q2', action: 'update', table: 'tasks', status: 'pending', data: { p_id: 't-chain', p_expected_version: 5 }, timestamp: 2 },
  ]
  const rebasedChain = applyRebaseToQueue(chainedQueue, 'q1', 6, { p_patch: { title: 'Only Changed' } })
  assertEqual((rebasedChain[0].data as Record<string, unknown>).p_expected_version, 6, 'head rebased to 6')
  assertEqual((rebasedChain[1].data as Record<string, unknown>).p_expected_version, 6, 'dependent shifted to 6 so +delta=1 sends 7 cleanly')

  // 29. Mid-replay progress callback & abort preserves versionDelta and idRemap for remaining items
  const progressSnapshots: OfflineQueueItem[][] = []
  let shouldAbortMid = false
  const abortChain: OfflineQueueItem[] = [
    { id: 'c1', action: 'create', table: 'tasks', data: { p_task: { id: 'tmp-1', title: 'New' } }, timestamp: 1 },
    { id: 'u1', action: 'update', table: 'tasks', data: { p_id: 'tmp-1', p_expected_version: 1, p_patch: { title: 'Updated' } }, timestamp: 2 },
    { id: 'u2', action: 'update', table: 'tasks', data: { p_id: 'tmp-1', p_expected_version: 1, p_patch: { description: 'Later' } }, timestamp: 3 },
  ]
  const abortRes = await replayOfflineQueue(
    abortChain,
    async (it) => {
      if (it.id === 'c1') return { createdId: 'srv-1' }
      if (it.id === 'u1') shouldAbortMid = true
    },
    () => shouldAbortMid,
    (snap) => progressSnapshots.push(snap)
  )
  assertEqual(progressSnapshots.length, 2, 'onProgress fired for each completed item')
  assertEqual((abortRes.remaining[0].data as Record<string, unknown>).p_id, 'srv-1', 'aborted tail keeps idRemap')
  assertEqual((abortRes.remaining[0].data as Record<string, unknown>).p_expected_version, 2, 'aborted tail keeps versionDelta=1 from u1')

  // Direct check for applyReplayTranslationsToItem
  const translatedConcurrent = applyReplayTranslationsToItem(
    { id: 'later', action: 'update', table: 'tasks', data: { p_id: 'tmp-1', p_expected_version: 1 }, timestamp: 4 },
    new Map([['tmp-1', 'srv-1']]),
    new Map([['tasks:srv-1', 1]])
  )
  assertEqual((translatedConcurrent.data as Record<string, unknown>).p_id, 'srv-1', 'concurrent item receives idRemap')
  assertEqual((translatedConcurrent.data as Record<string, unknown>).p_expected_version, 2, 'concurrent item receives versionDelta')

  // 30. applyReplayTranslationsToItem remaps nested recurrence_parent_id in p_next_task, p_task, and p_patch
  const translatedRecurToggle = applyReplayTranslationsToItem(
    {
      id: 'recur-toggle',
      action: 'update',
      table: 'tasks',
      data: {
        p_id: 'tmp-parent',
        p_completed: true,
        p_expected_version: 1,
        p_next_task: { id: 'tmp-next', title: 'Daily', recurrence_parent_id: 'tmp-parent' },
      },
      timestamp: 5,
    },
    new Map([['tmp-parent', 'srv-parent']]),
    new Map()
  )
  const recurData = translatedRecurToggle.data as Record<string, unknown>
  assertEqual(recurData.p_id, 'srv-parent', 'toggle_task_complete p_id remapped')
  assertEqual((recurData.p_next_task as Record<string, unknown>).recurrence_parent_id, 'srv-parent', 'p_next_task.recurrence_parent_id remapped')

  console.log('[PASS] 25-30. Blocked queue loop guard, A->B->A dedup, minimalPatch rebase, abort progress, and recurrence_parent_id remap passed')

  console.log('\nAll 30 offline queue unit tests passed!')
}

runReplayTests().catch((err) => {
  console.error(err)
  throw err
})
