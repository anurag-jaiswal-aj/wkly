import { createSupabaseOfflineExecutor } from './offlineExecutor'
import { replayOfflineQueue, getOfflineQueueStorageKey, type OfflineQueueItem } from '@/hooks/useOfflineQueue'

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

  console.log('All 12 offline executor & lifecycle unit tests passed!')
}

runTests().catch((err) => {
  console.error(err)
  throw err
})
