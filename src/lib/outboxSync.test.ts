function assertEqual<T>(actual: T, expected: T, msg?: string) {
  if (actual !== expected) {
    throw new Error(msg || `Expected ${String(expected)}, got ${String(actual)}`)
  }
}

async function assertRejects(fn: () => Promise<unknown>, pattern: RegExp) {
  let threw = false
  try {
    await fn()
  } catch (err) {
    threw = true
    const msg = err instanceof Error ? err.message : String(err)
    if (!pattern.test(msg)) {
      throw new Error(`Expected error matching ${pattern}, got: ${msg}`)
    }
  }
  if (!threw) {
    throw new Error(`Expected promise to reject matching ${pattern}`)
  }
}

type OutboxEvent = { seq: number; event_type: string; entity_type: string; entity_id: string }

function createDeferred<T>() {
  let resolve!: (v: T) => void
  let reject!: (e: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

function createOutboxCoordinator(
  queryEvents: (userId: string, afterSeq: number) => Promise<OutboxEvent[]>,
  onReconcile: (userId: string) => void
) {
  let lastSeq = 0
  let syncUserId: string | null = null
  let inFlight = false
  let pending = false
  let mounted = true

  const setUser = (userId: string | null) => {
    if (syncUserId !== userId) {
      lastSeq = 0
      pending = false
      syncUserId = userId
    }
  }

  const unmount = () => {
    mounted = false
    pending = false
  }

  const catchUp = async (userId: string) => {
    if (!mounted || syncUserId !== userId) return
    if (inFlight) {
      pending = true
      return
    }
    inFlight = true
    try {
      do {
        pending = false
        const events = await queryEvents(userId, lastSeq)
        if (!mounted || syncUserId !== userId) return
        if (events.length > 0) {
          const maxSeq = events[events.length - 1].seq
          if (maxSeq > lastSeq) {
            lastSeq = maxSeq
            onReconcile(userId)
          }
        }
      } while (pending && mounted && syncUserId === userId)
    } finally {
      inFlight = false
    }
  }

  return { setUser, unmount, catchUp, getLastSeq: () => lastSeq, isInFlight: () => inFlight }
}

async function runTests() {
  console.log('=== Outbox Synchronization Concurrency Tests ===')

  // A & B: Lost-wakeup protection + multiple pending triggers coalesced
  {
    const d1 = createDeferred<OutboxEvent[]>()
    const d2 = createDeferred<OutboxEvent[]>()
    let call = 0
    let reconciles = 0
    const coord = createOutboxCoordinator(async () => {
      call++
      return call === 1 ? d1.promise : d2.promise
    }, () => { reconciles++ })
    coord.setUser('user-a')

    const p1 = coord.catchUp('user-a')
    await coord.catchUp('user-a') // coalesced
    await coord.catchUp('user-a') // coalesced
    d1.resolve([{ seq: 1, event_type: 'task.inserted', entity_type: 'task', entity_id: 't1' }])
    await Promise.resolve()
    d2.resolve([{ seq: 2, event_type: 'task.updated', entity_type: 'task', entity_id: 't1' }])
    await p1
    assertEqual(call, 2)
    assertEqual(coord.getLastSeq(), 2)
    assertEqual(reconciles, 2)
    console.log('[PASS] A/B: Lost-wakeup protection & coalesced pending triggers')
  }

  // D: Failure does not advance cursor and unlocks inFlight
  {
    let shouldFail = true
    const coord = createOutboxCoordinator(async () => {
      if (shouldFail) throw new Error('network error')
      return [{ seq: 5, event_type: 'task.updated', entity_type: 'task', entity_id: 't1' }]
    }, () => {})
    coord.setUser('user-a')
    await assertRejects(() => coord.catchUp('user-a'), /network error/)
    assertEqual(coord.getLastSeq(), 0)
    assertEqual(coord.isInFlight(), false)
    shouldFail = false
    await coord.catchUp('user-a')
    assertEqual(coord.getLastSeq(), 5)
    console.log('[PASS] D: Query failure preserves cursor and unlocks for retry')
  }

  // E: User switching isolates old-user async response
  {
    const dA = createDeferred<OutboxEvent[]>()
    let reconciledUser: string | null = null
    const coord = createOutboxCoordinator(async () => dA.promise, (u) => { reconciledUser = u })
    coord.setUser('user-a')
    const pA = coord.catchUp('user-a')
    coord.setUser('user-b')
    dA.resolve([{ seq: 99, event_type: 'task.inserted', entity_type: 'task', entity_id: 't1' }])
    await pA
    assertEqual(coord.getLastSeq(), 0)
    assertEqual(reconciledUser, null)
    console.log('[PASS] E: User switching rejects stale user-a response')
  }

  // F: Component unmount ignores late resolution
  {
    const d = createDeferred<OutboxEvent[]>()
    let reconciles = 0
    const coord = createOutboxCoordinator(async () => d.promise, () => { reconciles++ })
    coord.setUser('user-a')
    const p = coord.catchUp('user-a')
    coord.unmount()
    d.resolve([{ seq: 10, event_type: 'task.inserted', entity_type: 'task', entity_id: 't1' }])
    await p
    assertEqual(coord.getLastSeq(), 0)
    assertEqual(reconciles, 0)
    console.log('[PASS] F: Unmount ignores late async resolution')
  }

  // G & H: Duplicate/out-of-order events & retention-gap recovery
  {
    let seqBatch: OutboxEvent[] = [{ seq: 10, event_type: 'task.updated', entity_type: 'task', entity_id: 't1' }]
    let reconciles = 0
    const coord = createOutboxCoordinator(async () => seqBatch, () => { reconciles++ })
    coord.setUser('user-a')
    await coord.catchUp('user-a')
    assertEqual(coord.getLastSeq(), 10)
    seqBatch = [{ seq: 8, event_type: 'task.updated', entity_type: 'task', entity_id: 't1' }]
    await coord.catchUp('user-a')
    assertEqual(coord.getLastSeq(), 10) // never regresses
    assertEqual(reconciles, 1)
    console.log('[PASS] G/H: Duplicate/out-of-order events never regress cursor')
  }

  console.log('All outbox synchronization concurrency tests passed!')
}

runTests()
