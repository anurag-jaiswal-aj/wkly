import {
  parseOutboxSyncState,
  processOutboxSyncState,
  getOutboxCursorStorageKey,
} from './outboxRecovery'

function assert(condition: boolean, message: string) {
  if (!condition) throw new Error(message)
}

async function runTests() {
  console.log('=== Outbox Recovery Unit Tests ===')

  // 1. parseOutboxSyncState handles malformed input safely
  assert(parseOutboxSyncState(null) === null, 'null should return null')
  assert(parseOutboxSyncState({ current_last_seq: 'bad' }) === null, 'invalid seq should return null')

  const valid = parseOutboxSyncState({
    current_last_seq: 12,
    min_seq: 5,
    needs_snapshot_resync: false,
    events: [
      { id: 'e2', seq: 12, event_type: 'task.updated', entity_type: 'task', entity_id: 't1' },
      { id: 'e1', seq: 11, event_type: 'task.created', entity_type: 'task', entity_id: 't1' },
    ],
  })
  assert(valid !== null && valid.events[0].seq === 11 && valid.events[1].seq === 12, 'Events should be sorted by seq ASC')
  console.log('[PASS] 1. parseOutboxSyncState validates and sorts events deterministically')

  // 2. Total purge / needs_snapshot_resync triggers snapshot resync and advances cursor
  let resynced = false
  const nextSeqAfterPurge = await processOutboxSyncState({
    state: {
      current_last_seq: 150,
      min_seq: null,
      needs_snapshot_resync: true,
      events: [],
    },
    lastSeq: 100,
    onApplyEvents: async () => {
      throw new Error('Should not apply incremental events when resync is required')
    },
    onSnapshotResync: async () => {
      resynced = true
    },
  })
  assert(resynced && nextSeqAfterPurge === 150, 'Total purge must trigger snapshot resync and advance cursor to 150')
  console.log('[PASS] 2. Total-purge detection triggers snapshot resync and advances cursor')

  // 3. Duplicate events (seq <= lastSeq) are skipped and cursor preserved on error
  let appliedCount = 0
  const nextSeqIncremental = await processOutboxSyncState({
    state: valid!,
    lastSeq: 11,
    onApplyEvents: async (events) => {
      appliedCount = events.length
      assert(events[0].seq === 12, 'Should only apply unseen seq 12')
    },
    onSnapshotResync: async () => {
      throw new Error('Should not resync')
    },
  })
  assert(appliedCount === 1 && nextSeqIncremental === 12, 'Should deduplicate seq <= lastSeq')
  console.log('[PASS] 3. Duplicate events skipped and cursor advances to max applied seq')

  // 4. Cursor preserved when onApplyEvents throws
  let failedCursor = 11
  let threw = false
  try {
    failedCursor = await processOutboxSyncState({
      state: valid!,
      lastSeq: 11,
      onApplyEvents: async () => {
        throw new Error('Network error during snapshot')
      },
      onSnapshotResync: async () => {},
    })
  } catch {
    threw = true
  }
  assert(threw && failedCursor === 11, 'Cursor must remain 11 when onApplyEvents fails')
  console.log('[PASS] 4. Cursor preserved on event application failure')

  // 5. Multi-page catch-up advances cursor page-by-page without skipping
  const page1 = parseOutboxSyncState({
    current_last_seq: 15,
    min_seq: 1,
    needs_snapshot_resync: false,
    events: [
      { id: 'e12', seq: 12, event_type: 'task.created', entity_type: 'task', entity_id: 't2' },
    ],
  })!
  const cursorAfterP1 = await processOutboxSyncState({
    state: page1,
    lastSeq: 11,
    onApplyEvents: async () => {},
    onSnapshotResync: async () => {},
  })
  assert(cursorAfterP1 === 12, `Expected cursor 12 after page 1, got ${cursorAfterP1}`)
  assert(
    getOutboxCursorStorageKey('user-a') !== getOutboxCursorStorageKey('user-b'),
    'Outbox cursor keys must be user-scoped'
  )
  console.log('[PASS] 5. Multi-page catch-up advances cursor per page and isolates users')

  // 6. Stale client cursor (current_last_seq < lastSeq) triggers snapshot resync and resets cursor
  let resetResynced = false
  const resetCursor = await processOutboxSyncState({
    state: {
      current_last_seq: 10,
      min_seq: 1,
      needs_snapshot_resync: false,
      events: [],
    },
    lastSeq: 50,
    onApplyEvents: async () => {
      throw new Error('Should not apply incremental events when cursor is ahead of server')
    },
    onSnapshotResync: async () => {
      resetResynced = true
    },
  })
  assert(resetResynced && resetCursor === 10, `Expected resync and cursor reset to 10, got ${resetCursor}`)
  console.log('[PASS] 6. Stale client cursor triggers snapshot resync and resets cursor')

  // 7. Empty events with current_last_seq > lastSeq triggers snapshot resync instead of silently skipping
  let gapResynced = false
  const gapCursor = await processOutboxSyncState({
    state: {
      current_last_seq: 25,
      min_seq: 1,
      needs_snapshot_resync: false,
      events: [],
    },
    lastSeq: 10,
    onApplyEvents: async () => {
      throw new Error('Should not apply incremental events when events list is empty')
    },
    onSnapshotResync: async () => {
      gapResynced = true
    },
  })
  assert(gapResynced && gapCursor === 25, `Expected resync and cursor 25, got ${gapCursor}`)
  console.log('[PASS] 7. Empty events with current_last_seq > lastSeq triggers snapshot resync')

  console.log('All outboxRecovery unit tests passed!')
}

runTests().catch((err) => {
  console.error(err)
  throw err
})
