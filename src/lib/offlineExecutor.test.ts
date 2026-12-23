import { createSupabaseOfflineExecutor } from './offlineExecutor'
import {
  replayOfflineQueue,
  getOfflineQueueStorageKey,
  enqueueOfflineItem,
  mergeReplaySnapshotWithConcurrent,
  applyRebaseToQueue,
  type OfflineQueueItem,
} from '@/hooks/useOfflineQueue'

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg)
}

async function runTests() {
  console.log('=== Offline Executor Unit Tests ===')

  const calls: Array<{ fn: string; params: Record<string, unknown> | undefined }> = []
  const mockClient = {
    rpc: async (fn: string, params?: Record<string, unknown>) => {
      calls.push({ fn, params })
      return { error: null }
    },
  }

  const executor = createSupabaseOfflineExecutor(mockClient)

  const createItem: OfflineQueueItem = {
    id: '1',
    action: 'create',
    table: 'tasks',
    data: { p_task: { id: 't1', title: 'Offline Task' }, p_subtasks: [], p_tag_ids: [] },
    timestamp: Date.now(),
  }
  await executor(createItem)
  assert(calls[0].fn === 'create_task', 'Expected create_task RPC')
  console.log('[PASS] 1. create dispatches create_task RPC')

  const updateItem: OfflineQueueItem = {
    id: '2',
    action: 'update',
    table: 'tasks',
    data: { p_id: 't1', p_expected_version: 1, p_patch: { title: 'Updated' } },
    timestamp: Date.now(),
  }
  await executor(updateItem)
  assert(calls[1].fn === 'update_task', 'Expected update_task RPC')
  assert(calls[1].params?.p_id === 't1', 'Expected p_id t1')
  console.log('[PASS] 2. update dispatches update_task RPC')

  const toggleItem: OfflineQueueItem = {
    id: '3',
    action: 'update',
    table: 'tasks',
    data: { rpc: 'toggle_task_complete', p_id: 't1', p_expected_version: 2, p_completed: true },
    timestamp: Date.now(),
  }
  await executor(toggleItem)
  assert(calls[2].fn === 'toggle_task_complete', 'Expected toggle_task_complete RPC')
  assert(calls[2].params?.p_completed === true, 'Expected p_completed true')
  console.log('[PASS] 3. toggle_task_complete dispatches toggle_task_complete RPC')

  const deleteItem: OfflineQueueItem = {
    id: '4',
    action: 'delete',
    table: 'tasks',
    data: { p_id: 't1', p_expected_version: 2 },
    timestamp: Date.now(),
  }
  await executor(deleteItem)
  assert(calls[3].fn === 'delete_task', 'Expected delete_task RPC')
  assert(calls[3].params?.p_id === 't1', 'Expected p_id t1')
  console.log('[PASS] 4. delete dispatches delete_task RPC')

  const failingExecutor = createSupabaseOfflineExecutor({
    rpc: async () => ({ error: { status: 503, message: 'Service Unavailable' } }),
  })
  let threw = false
  try {
    await failingExecutor(createItem)
  } catch (err) {
    threw = typeof err === 'object' && err !== null && (err as { status?: number }).status === 503
  }
  assert(threw, 'Expected 503 error to be thrown')
  console.log('[PASS] 5. RPC errors are thrown for replayOfflineQueue classification')

  // 6. Full create -> update -> toggle -> delete replay ordering
  const orderCalls: string[] = []
  const orderExec = createSupabaseOfflineExecutor({
    rpc: async (fn: string) => {
      orderCalls.push(fn)
      return { error: null }
    },
  })
  const seq: OfflineQueueItem[] = [createItem, updateItem, toggleItem, deleteItem]
  const seqRes = await replayOfflineQueue(seq, orderExec)
  assert(seqRes.remaining.length === 0, 'Expected all 4 items replayed')
  assert(orderCalls.join(',') === 'create_task,update_task,toggle_task_complete,delete_task', 'Expected exact RPC order')
  console.log('[PASS] 6. create -> update -> toggle -> delete replays in exact order')

  // 7. Account isolation
  assert(getOfflineQueueStorageKey('user-a') === 'wkly_offline_queue_user-a', 'Expected user-a key')
  assert(getOfflineQueueStorageKey('user-b') === 'wkly_offline_queue_user-b', 'Expected user-b key')
  assert(getOfflineQueueStorageKey(null) === null, 'Expected null key when logged out')
  console.log('[PASS] 7. User-scoped queue keys isolate accounts and fail closed when logged out')

  // 8. Transient failure -> retry succeeds
  let attempt = 0
  const transientExec = createSupabaseOfflineExecutor({
    rpc: async () => {
      attempt += 1
      if (attempt === 1) return { error: { status: 503, message: 'Service Unavailable' } }
      return { error: null }
    },
  })
  const firstPass = await replayOfflineQueue([createItem], transientExec)
  assert(firstPass.transientFailedIds.length === 1, 'Expected 1 transient failure')
  assert(firstPass.remaining[0].retryCount === 1, 'Expected retryCount=1')
  const secondPass = await replayOfflineQueue(
    firstPass.remaining.map((i) => ({ ...i, nextRetryAt: Date.now() - 1 })),
    transientExec
  )
  assert(secondPass.remaining.length === 0 && secondPass.succeededIds.length === 1, 'Expected retry to succeed')
  console.log('[PASS] 8. Transient failure increments retryCount and succeeds on retry')

  // 9. Permanent failure -> retained as failed, not silently discarded or auto-retried
  let permCalls = 0
  const permExec = createSupabaseOfflineExecutor({
    rpc: async () => {
      permCalls += 1
      return { error: { code: 'PT409', message: 'Version conflict' } }
    },
  })
  const permPass1 = await replayOfflineQueue([updateItem], permExec)
  assert(permPass1.permanentFailedIds.length === 1, 'Expected 1 permanent failure')
  assert(permPass1.remaining[0].status === 'failed', 'Expected status=failed')
  const permPass2 = await replayOfflineQueue(permPass1.remaining, permExec)
  assert(permCalls === 1 && permPass2.remaining.length === 1, 'Expected failed item retained without auto-retry')
  console.log('[PASS] 9. Permanent failure retained safely as failed without silent discard')

  // 10. Transient retry cap (3) & PT404 permanent classification
  const pt404Res = await replayOfflineQueue([updateItem], createSupabaseOfflineExecutor({
    rpc: async () => ({ error: { code: 'PT404', message: 'Task not found' } }),
  }))
  assert(pt404Res.permanentFailedIds.length === 1 && pt404Res.remaining[0].status === 'failed', 'Expected PT404 permanent')

  let capItem: OfflineQueueItem = { ...createItem, id: 'cap-1' }
  const always503 = createSupabaseOfflineExecutor({ rpc: async () => ({ error: { status: 503, message: 'Down' } }) })
  for (let i = 0; i < 3; i++) {
    const r = await replayOfflineQueue([{ ...capItem, nextRetryAt: Date.now() - 1 }], always503)
    capItem = r.remaining[0]
  }
  assert(capItem.retryCount === 3 && capItem.status === 'failed', 'Expected transient retry cap at 3 to mark failed')
  console.log('[PASS] 10. PT404 is permanent and transient failures cap at 3 retries')

  // 11. Offline create -> update -> delete remaps tempId to server-generated UUID
  const remapCalls: Array<{ fn: string; p_id?: unknown }> = []
  const remapExec = createSupabaseOfflineExecutor({
    rpc: async (fn: string, params?: Record<string, unknown>) => {
      remapCalls.push({ fn, p_id: params?.p_id })
      if (fn === 'create_task') return { data: { id: 'server-uuid-999' }, error: null }
      return { error: null }
    },
  })
  const tempCreate: OfflineQueueItem = {
    id: 'c1',
    action: 'create',
    table: 'tasks',
    data: { p_task: { id: 'temp-123', title: 'Offline New' }, p_subtasks: [], p_tag_ids: [] },
    timestamp: Date.now(),
  }
  const tempUpdate: OfflineQueueItem = {
    id: 'u1',
    action: 'update',
    table: 'tasks',
    data: { p_id: 'temp-123', p_expected_version: 1, p_patch: { title: 'Offline Edited' } },
    timestamp: Date.now() + 1,
  }
  const remapRes = await replayOfflineQueue([tempCreate, tempUpdate], remapExec)
  assert(remapRes.remaining.length === 0 && remapCalls[1].p_id === 'server-uuid-999', 'Expected temp-123 remapped to server-uuid-999')
  console.log('[PASS] 11. Offline create -> update remaps tempId to server UUID')

  // 12. Create failure blocks dependent update/delete on same tempId
  let depExecCalls = 0
  const failCreateExec = createSupabaseOfflineExecutor({
    rpc: async (fn: string) => {
      depExecCalls += 1
      if (fn === 'create_task') return { error: { status: 503, message: 'Create failed' } }
      return { error: null }
    },
  })
  const blockedRes = await replayOfflineQueue([tempCreate, tempUpdate], failCreateExec)
  assert(depExecCalls === 1 && blockedRes.remaining.length === 2, 'Expected dependent update blocked when create fails')
  console.log('[PASS] 12. Create failure blocks dependent update on same tempId')

  // 13. Multiple offline mutations on the same task advance p_expected_version sequentially
  const seqVersions: number[] = []
  const seqExec = createSupabaseOfflineExecutor({
    rpc: async (_fn: string, params: Record<string, unknown>) => {
      if (typeof params.p_expected_version === 'number') {
        seqVersions.push(params.p_expected_version)
      }
      return { error: null }
    },
  })
  const seqQueue: OfflineQueueItem[] = [
    { id: 's1', action: 'update', table: 'tasks', data: { p_id: 'task-seq', p_expected_version: 3, p_title: 'Edit 1' }, timestamp: 1 },
    { id: 's2', action: 'update', table: 'tasks', data: { p_id: 'task-seq', p_expected_version: 3, p_priority: 'high' }, timestamp: 2 },
    { id: 's3', action: 'update', table: 'tasks', data: { p_id: 'task-seq', p_expected_version: 3, p_completed: true }, timestamp: 3 },
  ]
  const seqVersionRes = await replayOfflineQueue(seqQueue, seqExec)
  assert(seqVersionRes.remaining.length === 0 && seqVersionRes.succeededIds.length === 3, 'Expected all 3 sequential mutations to succeed')
  assert(
    seqVersions.length === 3 && seqVersions[0] === 3 && seqVersions[1] === 4 && seqVersions[2] === 5,
    `Expected sequential versions [3, 4, 5], got ${JSON.stringify(seqVersions)}`
  )
  console.log('[PASS] 13. Multiple offline mutations on same task advance p_expected_version sequentially')

  // 14. Transient failure mid-sequence blocks dependent mutation without corrupting version, while independent task replays
  const midVersions: Array<{ id: unknown; v: unknown }> = []
  let midAttempt = 0
  const midExec = createSupabaseOfflineExecutor({
    rpc: async (_fn: string, params: Record<string, unknown>) => {
      midAttempt += 1
      if (params.p_id === 'task-seq' && midAttempt === 2) {
        return { error: { status: 503, message: 'Transient mid-sequence failure' } }
      }
      midVersions.push({ id: params.p_id, v: params.p_expected_version })
      return { error: null }
    },
  })
  const midQueue: OfflineQueueItem[] = [
    { id: 'm1', action: 'update', table: 'tasks', data: { p_id: 'task-seq', p_expected_version: 3, p_title: 'Edit 1' }, timestamp: 1 },
    { id: 'm2', action: 'update', table: 'tasks', data: { p_id: 'task-seq', p_expected_version: 3, p_priority: 'high' }, timestamp: 2 },
    { id: 'm3', action: 'update', table: 'tasks', data: { p_id: 'task-seq', p_expected_version: 3, p_completed: true }, timestamp: 3 },
    { id: 'm4', action: 'update', table: 'tasks', data: { p_id: 'task-other', p_expected_version: 1, p_title: 'Other' }, timestamp: 4 },
  ]
  const midRes = await replayOfflineQueue(midQueue, midExec)
  assert(midRes.succeededIds.includes('m1') && midRes.succeededIds.includes('m4'), 'Expected m1 and independent m4 to succeed')
  assert(midRes.remaining.map((i) => i.id).join(',') === 'm2,m3', 'Expected m2 and blocked m3 to remain')
  assert((midRes.remaining[0].data as Record<string, unknown>).p_expected_version === 4, 'Expected remaining m2 to advance p_expected_version to 4 after m1 succeeded')
  assert((midRes.remaining[1].data as Record<string, unknown>).p_expected_version === 4, 'Expected blocked m3 to advance p_expected_version to 4 after m1 succeeded')

  // Second replay invocation (e.g. after reload / backoff) succeeds with versions 4 and 5
  const midRetryRes = await replayOfflineQueue(
    midRes.remaining.map((i) => ({ ...i, nextRetryAt: Date.now() - 1 })),
    midExec
  )
  assert(midRetryRes.remaining.length === 0 && midRetryRes.succeededIds.join(',') === 'm2,m3', 'Expected m2 and m3 to succeed on second invocation')
  const seqAfterRetry = midVersions.filter((x) => x.id === 'task-seq').map((x) => x.v)
  assert(
    seqAfterRetry.join(',') === '3,4,5',
    `Expected task-seq versions across two invocations to be [3,4,5], got ${JSON.stringify(seqAfterRetry)}`
  )
  console.log('[PASS] 14. Mid-sequence transient failure advances remaining versions safely across invocations')

  // 15. Mixed update + toggle_task_complete on same task advances p_expected_version sequentially
  const mixedVersions: Array<{ rpc: string; v: unknown }> = []
  const mixedExec = async (item: OfflineQueueItem) => {
    const d = item.data as Record<string, unknown>
    mixedVersions.push({ rpc: String(d.rpc), v: d.p_expected_version })
  }
  const mixedQueue: OfflineQueueItem[] = [
    {
      id: 'mix-upd',
      action: 'update',
      table: 'tasks',
      timestamp: Date.now(),
      data: { rpc: 'update_task', p_id: 'task-mix', p_expected_version: 3, p_patch: { title: 'Updated' } },
      retryCount: 0,
    },
    {
      id: 'mix-tog',
      action: 'update',
      table: 'tasks',
      timestamp: Date.now() + 1,
      data: { rpc: 'toggle_task_complete', p_id: 'task-mix', p_expected_version: 3, p_completed: true },
      retryCount: 0,
    },
  ]
  const mixedRes = await replayOfflineQueue(mixedQueue, mixedExec)
  assert(mixedRes.remaining.length === 0 && mixedRes.succeededIds.join(',') === 'mix-upd,mix-tog', 'Expected mixed update + toggle to succeed')
  assert(
    mixedVersions.map((x) => `${x.rpc}:${x.v}`).join(',') === 'update_task:3,toggle_task_complete:4',
    `Expected update_task:3,toggle_task_complete:4, got ${JSON.stringify(mixedVersions)}`
  )
  console.log('[PASS] 15. Mixed update + toggle_task_complete advances p_expected_version sequentially')

  // 16. mergeReplaySnapshotWithConcurrent preserves concurrently enqueued items and applies idRemap/versionDelta
  const initialSnapshot: OfflineQueueItem[] = [
    {
      id: 'snap-1',
      action: 'update',
      table: 'tasks',
      timestamp: 100,
      data: { p_id: 'temp-1', p_expected_version: 1, p_patch: { title: 'Original' } },
    },
  ]
  const snapshotIds = new Set(['snap-1'])
  const liveQueueWithConcurrent: OfflineQueueItem[] = [
    ...initialSnapshot,
    {
      id: 'conc-1',
      action: 'update',
      table: 'tasks',
      timestamp: 101,
      data: { p_id: 'temp-1', p_expected_version: 1, p_patch: { title: 'Concurrent Edit' } },
    },
  ]
  const merged = mergeReplaySnapshotWithConcurrent(
    initialSnapshot,
    liveQueueWithConcurrent,
    snapshotIds,
    new Map([['temp-1', 'srv-uuid-1']]),
    new Map([['tasks:srv-uuid-1', 2]])
  )
  assert(merged.length === 2, `Expected 2 merged items, got ${merged.length}`)
  assert(merged[0].id === 'snap-1' && merged[1].id === 'conc-1', 'Expected deterministic order [snap-1, conc-1]')
  assert((merged[1].data as Record<string, unknown>).p_id === 'srv-uuid-1', 'Expected concurrent item p_id remapped to srv-uuid-1')
  assert((merged[1].data as Record<string, unknown>).p_expected_version === 3, 'Expected concurrent item p_expected_version shifted to 3')
  console.log('[PASS] 16. mergeReplaySnapshotWithConcurrent preserves and translates concurrent items')

  // 17. applyRebaseToQueue defaults missing p_expected_version to 1 when computing downstream versionShift
  const rebaseQueue: OfflineQueueItem[] = [
    {
      id: 'reb-1',
      action: 'update',
      table: 'tasks',
      timestamp: 200,
      status: 'failed',
      failureReason: 'conflict',
      data: { p_id: 'task-reb', p_patch: { title: 'Head edit' } },
    },
    {
      id: 'reb-2',
      action: 'update',
      table: 'tasks',
      timestamp: 201,
      data: { p_id: 'task-reb', p_expected_version: 2, p_patch: { title: 'Follow-up edit' } },
    },
  ]
  const rebased = applyRebaseToQueue(rebaseQueue, 'reb-1', 4)
  assert((rebased[0].data as Record<string, unknown>).p_expected_version === 4, 'Expected head item rebased to v4')
  assert((rebased[1].data as Record<string, unknown>).p_expected_version === 5, 'Expected downstream item shifted from v2 to v5')
  console.log('[PASS] 17. applyRebaseToQueue defaults missing p_expected_version to 1')

  // 18. Concurrent enqueueOfflineItem calls preserve deterministic order and unique IDs
  let qConc: OfflineQueueItem[] = []
  qConc = enqueueOfflineItem(qConc, { action: 'create', table: 'tasks', data: { p_task: { id: 'a' } } })
  qConc = enqueueOfflineItem(qConc, { action: 'create', table: 'tasks', data: { p_task: { id: 'b' } } })
  assert(qConc.length === 2 && qConc[0].id !== qConc[1].id, 'Expected 2 distinct queued items')
  assert(
    ((qConc[0].data as Record<string, unknown>).p_task as Record<string, unknown>).id === 'a' &&
      ((qConc[1].data as Record<string, unknown>).p_task as Record<string, unknown>).id === 'b',
    'Expected deterministic FIFO order'
  )
  console.log('[PASS] 18. enqueueOfflineItem preserves deterministic order and unique IDs')

  // 19. p_mutation_id forwarded on create/update/toggle and omitted on legacy entries
  const mutCalls: Array<{ fn: string; params: Record<string, unknown> }> = []
  const mutExecutor = createSupabaseOfflineExecutor({
    rpc: async (fn, params) => {
      mutCalls.push({ fn, params: (params ?? {}) as Record<string, unknown> })
      return { data: { id: 'srv-mut-1' }, error: null }
    },
  })
  await mutExecutor({
    id: 'm1',
    action: 'create',
    table: 'tasks',
    data: { p_task: { title: 'Idem' }, p_mutation_id: 'mut-uuid-1' },
    timestamp: Date.now(),
    retryCount: 0,
  })
  await mutExecutor({
    id: 'm2',
    action: 'update',
    table: 'tasks',
    data: { p_id: 'srv-mut-1', p_expected_version: 1, p_patch: { title: 'Idem 2' }, p_mutation_id: 'mut-uuid-2' },
    timestamp: Date.now(),
    retryCount: 0,
  })
  await mutExecutor({
    id: 'm3',
    action: 'update',
    table: 'tasks',
    data: { rpc: 'toggle_task_complete', p_id: 'srv-mut-1', p_expected_version: 2, p_completed: true, p_mutation_id: 'mut-uuid-3' },
    timestamp: Date.now(),
    retryCount: 0,
  })
  await mutExecutor({
    id: 'm4',
    action: 'create',
    table: 'tasks',
    data: { p_task: { title: 'Legacy' } },
    timestamp: Date.now(),
    retryCount: 0,
  })
  assert(mutCalls[0].params.p_mutation_id === 'mut-uuid-1', 'Expected p_mutation_id on create_task')
  assert(mutCalls[1].params.p_mutation_id === 'mut-uuid-2', 'Expected p_mutation_id on update_task')
  assert(mutCalls[2].params.p_mutation_id === 'mut-uuid-3', 'Expected p_mutation_id on toggle_task_complete')
  assert(!('p_mutation_id' in mutCalls[3].params), 'Expected legacy entry without p_mutation_id to omit it')
  console.log('[PASS] 19. p_mutation_id forwarded on create/update/toggle and omitted on legacy entries')

  // 20. reorder_tasks_occ replay translates tempId, advances versionDelta, and isolates PT404
  const reorderCalls: Array<{ fn: string; params: Record<string, unknown> }> = []
  const reorderExecutor = createSupabaseOfflineExecutor({
    rpc: async (fn, params) => {
      reorderCalls.push({ fn, params: (params ?? {}) as Record<string, unknown> })
      if (fn === 'create_task') return { data: { id: 'srv-reorder-1' }, error: null }
      return { data: null, error: null }
    },
  })
  const reorderQueue: OfflineQueueItem[] = [
    {
      id: 'rq1',
      action: 'create',
      table: 'tasks',
      data: { p_task: { id: 'temp-r1', title: 'R1' } },
      timestamp: 1,
      retryCount: 0,
    },
    {
      id: 'rq2',
      action: 'update',
      table: 'tasks',
      data: {
        rpc: 'reorder_tasks_occ',
        p_updates: [
          { id: 'temp-r1', order_index: 0, expected_version: 1 },
          { id: 'existing-r2', order_index: 1, expected_version: 3 },
        ],
      },
      timestamp: 2,
      retryCount: 0,
    },
    {
      id: 'rq3',
      action: 'update',
      table: 'tasks',
      data: { p_id: 'existing-r2', p_expected_version: 3, p_patch: { title: 'After reorder' } },
      timestamp: 3,
      retryCount: 0,
    },
  ]
  const reorderRes = await replayOfflineQueue(reorderQueue, reorderExecutor)
  assert(reorderRes.remaining.length === 0, 'Expected all reorder-combined items to succeed')
  assert(reorderCalls[1].fn === 'reorder_tasks_occ', 'Expected reorder_tasks_occ RPC')
  const sentUpdates = reorderCalls[1].params.p_updates as Array<{ id: string; expected_version: number }>
  assert(sentUpdates[0].id === 'srv-reorder-1', 'Expected tempId translated in reorder_tasks_occ p_updates')
  assert(reorderCalls[2].params.p_expected_version === 4, 'Expected versionDelta +1 after reorder_tasks_occ')
  console.log('[PASS] 20. reorder_tasks_occ replay translates tempId and advances versionDelta')

  // 21. reorder_tasks_occ advances expected_version via versionDelta even when idRemap is empty
  const noRemapCalls: Array<{ fn: string; params: Record<string, unknown> }> = []
  const noRemapExecutor = createSupabaseOfflineExecutor({
    rpc: async (fn, params) => {
      noRemapCalls.push({ fn, params: (params ?? {}) as Record<string, unknown> })
      return { data: null, error: null }
    },
  })
  const noRemapQueue: OfflineQueueItem[] = [
    {
      id: 'nr1',
      action: 'update',
      table: 'tasks',
      data: { p_id: 'srv-a', p_expected_version: 2, p_patch: { title: 'Edited' } },
      timestamp: 1,
      retryCount: 0,
    },
    {
      id: 'nr2',
      action: 'update',
      table: 'tasks',
      data: {
        rpc: 'reorder_tasks_occ',
        p_updates: [{ id: 'srv-a', order_index: 0, expected_version: 2 }],
      },
      timestamp: 2,
      retryCount: 0,
    },
  ]
  const noRemapRes = await replayOfflineQueue(noRemapQueue, noRemapExecutor)
  assert(noRemapRes.remaining.length === 0, 'Expected reorder after update without idRemap to succeed')
  const nrUpdates = noRemapCalls[1].params.p_updates as Array<{ id: string; expected_version: number }>
  assert(nrUpdates[0].expected_version === 3, 'Expected reorder expected_version bumped to 3 when idRemap is empty')
  console.log('[PASS] 21. reorder_tasks_occ advances expected_version via versionDelta when idRemap is empty')

  // 22. delete_task PT404 converges cleanly as success
  const pt404DeleteRes = await replayOfflineQueue(
    [
      {
        id: 'del-404',
        action: 'delete',
        table: 'tasks',
        data: { p_id: 'already-gone', p_expected_version: 1 },
        timestamp: 1,
        retryCount: 0,
      },
    ],
    async () => {
      throw Object.assign(new Error('Task not found'), { code: 'PT404' })
    }
  )
  assert(pt404DeleteRes.remaining.length === 0, 'Expected delete_task PT404 to converge cleanly')
  console.log('[PASS] 22. delete_task PT404 converges cleanly as success')

  console.log('All 22 offline executor & lifecycle unit tests passed!')
}

runTests().catch((err) => {
  console.error(err)
  throw err
})
