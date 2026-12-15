import { Tag, Task } from '@/types'
import {
  createTagStore,
  TagStoreAdapter,
  TagStoreState,
  upsertTagSorted,
  reconcileFilterTag,
  syncTasksWithTagUpdate,
  syncTasksWithTagDelete,
  syncTasksWithTags,
} from './tagStore'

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

function makeTag(id: string, name: string, color = '#111827'): Tag {
  return { id, user_id: 'u1', name, color, created_at: '2026-12-05T00:00:00Z' }
}

function makeTask(id: string, tags: Tag[]): Task {
  return {
    id,
    user_id: 'u1',
    title: `Task ${id}`,
    description: null,
    date: '2026-12-05',
    completed: false,
    order_index: 0,
    reminder_time: null,
    recurrence: null,
    created_at: '2026-12-05T00:00:00Z',
    tags,
  }
}

function createDeferred<T>() {
  let resolve!: (val: T) => void
  let reject!: (err: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

async function runTests() {
  console.log('=== Tag Store Architecture & Concurrency Tests ===')

  const baseAdapter: TagStoreAdapter = {
    fetchTags: async () => ({ data: [makeTag('t2', 'Work'), makeTag('t1', 'Home')], error: null }),
    createTag: async (name, color) => ({ data: makeTag('t3', name, color), error: null }),
    updateTag: async (id, updates) => ({
      data: makeTag(id, updates.name ?? 'Updated', updates.color ?? '#000000'),
      error: null,
    }),
    deleteTag: async () => ({ error: null }),
    addTagToTask: async () => ({ error: null }),
    removeTagFromTask: async () => ({ error: null }),
    getTaskTags: async () => ({ data: [makeTag('t1', 'Home')], error: null }),
  }

  // 1. Multiple consumers receive consistent initial sorted tag state
  const store = createTagStore(baseAdapter)
  let consumerA: TagStoreState = store.getState()
  let consumerB: TagStoreState = store.getState()
  const unsubA = store.subscribe((s) => {
    consumerA = s
  })
  const unsubB = store.subscribe((s) => {
    consumerB = s
  })

  await store.fetchTags()
  assertEqual(consumerA.tags.length, 2, 'Consumer A initial count')
  assertEqual(consumerB.tags.length, 2, 'Consumer B initial count')
  assertEqual(consumerA.tags[0].name, 'Home', 'Sorted alphabetically')
  assertEqual(consumerB.tags[1].name, 'Work', 'Consumer B matches Consumer A')
  console.log('[PASS] 1. Multiple consumers receive consistent initial tag state')

  // 2. Creating a tag updates all consumers
  const createRes = await store.createTag('Urgent', '#dc2626')
  assertEqual(createRes.error, null, 'createTag succeeds')
  assertEqual(consumerA.tags.length, 3, 'Consumer A sees new tag')
  assertEqual(consumerB.tags.length, 3, 'Consumer B sees new tag')
  assertEqual(consumerB.tags[1].name, 'Urgent', 'Sorted after create')
  console.log('[PASS] 2. Creating a tag updates all relevant consumers')

  // 3. Editing a tag updates consumers and task displays
  const updateRes = await store.updateTag('t3', { name: 'Alpha', color: '#059669' })
  assertEqual(updateRes.error, null, 'updateTag succeeds')
  assertEqual(consumerA.tags[0].name, 'Alpha', 'Renamed tag re-sorted to top')
  assertEqual(consumerB.tags[0].color, '#059669', 'Consumer B sees updated color')
  const tasksBeforeEdit = [makeTask('task1', [makeTag('t3', 'Urgent', '#dc2626')])]
  const tasksAfterEdit = syncTasksWithTagUpdate(tasksBeforeEdit, updateRes.data!)
  assertEqual(tasksAfterEdit[0].tags?.[0].name, 'Alpha', 'Task display updated with new tag name')
  assertEqual(tasksAfterEdit[0].tags?.[0].color, '#059669', 'Task display updated with new tag color')
  console.log('[PASS] 3. Editing a tag updates consumers and existing task displays')

  // 4. getTaskTags surfaces errors rather than returning []
  const failingGetTaskTagsStore = createTagStore({
    ...baseAdapter,
    getTaskTags: async () => ({ data: null, error: { message: 'network error' } }),
  })
  const taskTagErr = await failingGetTaskTagsStore.getTaskTags('task1')
  assertEqual(taskTagErr.data, null, 'Failed getTaskTags returns null data')
  assert(Boolean(taskTagErr.error), 'Failed getTaskTags preserves error')
  console.log('[PASS] 4. Task-tag fetch error is surfaced without silently returning empty array')

  // 5. Deleting a tag updates consumers, task displays, and active filter
  const delRes = await store.deleteTag('t3')
  assertEqual(delRes.error, null, 'deleteTag succeeds')
  assertEqual(consumerA.tags.length, 2, 'Consumer A removes deleted tag')
  assertEqual(consumerB.tags.length, 2, 'Consumer B removes deleted tag')
  const tasksAfterDel = syncTasksWithTagDelete(tasksAfterEdit, 't3')
  assertEqual(tasksAfterDel[0].tags?.length, 0, 'Deleted tag removed from task display')
  assertEqual(reconcileFilterTag('t3', consumerA.tags, false), null, 'Deleted active filter cleared')
  assertEqual(reconcileFilterTag('t1', consumerA.tags, false), 't1', 'Valid active filter preserved')
  console.log('[PASS] 5. Deleting a tag updates consumers, task displays, and active filter')

  // 6. Duplicate concurrent createTag calls for same name are prevented
  const deferredCreate = createDeferred<{ data: Tag | null; error: unknown }>()
  let createCalls = 0
  const dedupStore = createTagStore({
    ...baseAdapter,
    createTag: () => {
      createCalls += 1
      return deferredCreate.promise
    },
  })
  const c1 = dedupStore.createTag('Focus', '#111827')
  const c2 = dedupStore.createTag('  focus  ', '#111827')
  assertEqual(createCalls, 1, 'Duplicate concurrent createTag blocked')
  deferredCreate.resolve({ data: makeTag('t9', 'Focus'), error: null })
  const [r1, r2] = await Promise.all([c1, c2])
  assertEqual(r1.error, null, 'First create succeeds')
  assert(Boolean(r2.error), 'Duplicate concurrent create rejected')
  console.log('[PASS] 6. Duplicate concurrent tag creation prevented')

  // 7. Failed updateTag & deleteTag restore previous state; failed fetchTags preserves existing tags
  let shouldFail = true
  const rollbackStore = createTagStore({
    ...baseAdapter,
    updateTag: async () => ({ data: null, error: { message: 'update failed' } }),
    deleteTag: async () => ({ error: { message: 'delete failed' } }),
    fetchTags: async () =>
      shouldFail
        ? { data: null, error: { message: 'fetch failed' } }
        : { data: [makeTag('t1', 'Home')], error: null },
  })
  shouldFail = false
  await rollbackStore.fetchTags()
  assertEqual(rollbackStore.getState().tags.length, 1, 'Seeded 1 tag')
  shouldFail = true
  await rollbackStore.fetchTags()
  assertEqual(rollbackStore.getState().tags.length, 1, 'Failed fetch preserves existing tags')
  assert(Boolean(rollbackStore.getState().error), 'Failed fetch exposes error')

  const failedUpdate = await rollbackStore.updateTag('t1', { name: 'Broken' })
  assert(Boolean(failedUpdate.error), 'updateTag error returned')
  assertEqual(rollbackStore.getState().tags[0].name, 'Home', 'Failed update restores previous name')

  const failedDelete = await rollbackStore.deleteTag('t1')
  assert(Boolean(failedDelete.error), 'deleteTag error returned')
  assertEqual(rollbackStore.getState().tags.length, 1, 'Failed delete restores deleted tag')
  console.log('[PASS] 7. Failed mutations restore previous state cleanly')

  // 8. Out-of-order fetchTags responses do not overwrite newer state
  const slowReq = createDeferred<{ data: Tag[] | null; error: unknown }>()
  const fastReq = createDeferred<{ data: Tag[] | null; error: unknown }>()
  let fetchCount = 0
  const oooStore = createTagStore({
    ...baseAdapter,
    fetchTags: () => {
      fetchCount += 1
      return fetchCount === 1 ? slowReq.promise : fastReq.promise
    },
  })
  const pSlow = oooStore.fetchTags()
  const pFast = oooStore.fetchTags()
  fastReq.resolve({ data: [makeTag('t-new', 'Newest')], error: null })
  await pFast
  assertEqual(oooStore.getState().tags[0].id, 't-new', 'Newer fetch applied')
  slowReq.resolve({ data: [makeTag('t-old', 'Stale')], error: null })
  await pSlow
  assertEqual(oooStore.getState().tags[0].id, 't-new', 'Stale fetch did not overwrite newer state')
  console.log('[PASS] 8. Out-of-order fetchTags responses ignored')

  // 9. Realtime events do not create duplicates
  oooStore.applyRealtimeTag('INSERT', makeTag('t-new', 'Newest'))
  assertEqual(oooStore.getState().tags.length, 1, 'Duplicate realtime INSERT ignored/upserted')
  oooStore.applyRealtimeTag('UPDATE', makeTag('t-new', 'Newest Edited'))
  assertEqual(oooStore.getState().tags[0].name, 'Newest Edited', 'Realtime UPDATE applied')
  oooStore.applyRealtimeTag('DELETE', { id: 't-new' })
  assertEqual(oooStore.getState().tags.length, 0, 'Realtime DELETE applied')
  assertEqual(upsertTagSorted([makeTag('t1', 'A')], makeTag('t1', 'A')).length, 1, 'upsertTagSorted deduplicates')
  console.log('[PASS] 9. Realtime events do not create duplicates')

  // 10. Unsubscribed (unmounted) consumer does not receive stale updates
  let unmountedCalls = 0
  const unsubTest = store.subscribe(() => {
    unmountedCalls += 1
  })
  unsubTest()
  await store.createTag('AfterUnmount', '#000000')
  assertEqual(unmountedCalls, 0, 'Unsubscribed listener received zero updates')
  unsubA()
  unsubB()
  console.log('[PASS] 10. Unmounted/unsubscribed consumers do not receive updates')

  // 11. storeEpoch resets prevent late account mutations/rollbacks from leaking after user switch
  const lateCreate = createDeferred<{ data: Tag | null; error: unknown }>()
  const lateDelete = createDeferred<{ error: unknown }>()
  const isolatedStore = createTagStore({
    ...baseAdapter,
    createTag: () => lateCreate.promise,
    deleteTag: () => lateDelete.promise,
  })
  await isolatedStore.fetchTags()
  assertEqual(isolatedStore.getState().hasLoaded, true, 'fetchTags sets hasLoaded=true')
  const pCreate = isolatedStore.createTag('UserA Tag', '#111111')
  const pDelete = isolatedStore.deleteTag('t1')
  isolatedStore.reset()
  assertEqual(isolatedStore.getState().hasLoaded, false, 'reset sets hasLoaded=false')
  lateCreate.resolve({ data: makeTag('t-leak', 'UserA Tag'), error: null })
  lateDelete.resolve({ error: new Error('network failed') })
  await Promise.all([pCreate, pDelete])
  assertEqual(isolatedStore.getState().tags.length, 0, 'Late UserA create & delete rollback must not leak after reset')

  // 12. reconcileFilterTag preserves active filter when offline (hasLoaded=false) or error set
  assertEqual(reconcileFilterTag('t1', [], false, { hasLoaded: false }), 't1', 'Unloaded offline store preserves active tag filter')
  assertEqual(reconcileFilterTag('t1', [], false, { error: 'Offline', hasLoaded: true }), 't1', 'Errored store preserves active tag filter')
  assertEqual(reconcileFilterTag('t1', [], false, { hasLoaded: true, error: null }), null, 'Loaded store clears deleted tag filter')
  console.log('[PASS] 11-12. storeEpoch fencing & offline/error filter preservation pass')

  // 13. syncTasksWithTags preserves newly attached tags before tags INSERT arrives, while stripping deleted tags
  const raceStore = createTagStore(baseAdapter)
  await raceStore.fetchTags()
  const tagMapBeforeInsert = new Map(raceStore.getState().tags.map((t) => [t.id, t]))
  const newRemoteTag = makeTag('t-remote-new', 'RemoteNew', '#ec4899')
  const tasksFromFetchTaskTags = [makeTask('task-race', [makeTag('t1', 'OldName'), newRemoteTag])]

  const syncedRace = syncTasksWithTags(tasksFromFetchTaskTags, tagMapBeforeInsert, raceStore.getState().deletedTagIds)
  assertEqual(syncedRace[0].tags?.length, 2, 'New tag not yet in tagMap is preserved')
  assertEqual(syncedRace[0].tags?.[0].name, 'Home', 'Existing tag updated from tagMap')
  assertEqual(syncedRace[0].tags?.[1].id, 't-remote-new', 'Newly fetched tag not stripped during realtime race')

  raceStore.applyRealtimeTag('DELETE', { id: 't1' })
  const tagMapAfterDelete = new Map(raceStore.getState().tags.map((t) => [t.id, t]))
  const syncedAfterDelete = syncTasksWithTags(tasksFromFetchTaskTags, tagMapAfterDelete, raceStore.getState().deletedTagIds)
  assertEqual(syncedAfterDelete[0].tags?.length, 1, 'Confirmed deleted tag is stripped')
  assertEqual(syncedAfterDelete[0].tags?.[0].id, 't-remote-new', 'Non-deleted new tag still preserved')
  console.log('[PASS] 13. syncTasksWithTags handles tasks-before-tags realtime race cleanly')

  // 14. In-flight fetchTags() does not drop or mark deleted a tag added concurrently via Realtime INSERT
  let resolveStaleFetch!: (v: { data: Tag[] | null; error: unknown }) => void
  const staleFetchPromise = new Promise<{ data: Tag[] | null; error: unknown }>((res) => {
    resolveStaleFetch = res
  })
  const concurrentStore = createTagStore({
    ...baseAdapter,
    fetchTags: () => staleFetchPromise,
  })
  const pendingFetch = concurrentStore.fetchTags()
  const concurrentTag = makeTag('t-concurrent', 'ConcurrentNew', '#14b8a6')
  concurrentStore.applyRealtimeTag('INSERT', concurrentTag)
  resolveStaleFetch({ data: [makeTag('t1', 'Home')], error: null })
  await pendingFetch
  assert(
    concurrentStore.getState().tags.some((t) => t.id === 't-concurrent'),
    'Concurrently inserted tag must survive stale fetchTags resolution'
  )
  assert(
    !concurrentStore.getState().deletedTagIds.has('t-concurrent'),
    'Concurrently inserted tag must not be added to deletedTagIds'
  )
  console.log('[PASS] 14. Stale fetchTags preserves concurrently inserted tags')

  // 15. updateTag rejects empty or whitespace-only names without calling adapter
  let updateAdapterCalled = false
  const validationStore = createTagStore({
    ...baseAdapter,
    updateTag: async () => {
      updateAdapterCalled = true
      return { data: null, error: null }
    },
  })
  await validationStore.fetchTags()
  const emptyUpdateRes = await validationStore.updateTag('t1', { name: '   ' })
  assert(emptyUpdateRes.error instanceof Error, 'Empty/whitespace tag name must return an Error')
  assertEqual(updateAdapterCalled, false, 'adapter.updateTag must not be called for empty name')
  assertEqual(validationStore.getState().tags[0].name, 'Home', 'Existing tag name must remain unchanged')
  console.log('[PASS] 15. updateTag rejects empty/whitespace-only names')

  console.log('\nAll 15 tag store architecture & concurrency tests passed!')
}

runTests().catch((err) => {
  console.error(err)
  throw err
})
