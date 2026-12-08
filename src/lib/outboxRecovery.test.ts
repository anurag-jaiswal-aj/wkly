import { parseOutboxSyncState, processOutboxSyncState } from './outboxRecovery'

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

  console.log('All outboxRecovery unit tests passed!')
}

runTests().catch((err) => {
  console.error(err)
  throw err
})
