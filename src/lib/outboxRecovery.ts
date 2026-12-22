export function getOutboxCursorStorageKey(userId?: string | null): string | null {
  if (!userId) return null
  return `wkly_outbox_seq_${userId}`
}

export function loadOutboxCursor(userId?: string | null): number {
  const key = getOutboxCursorStorageKey(userId)
  if (!key || typeof window === 'undefined') return 0
  try {
    const raw = window.localStorage.getItem(key)
    if (!raw) return 0
    const parsed = Number(raw)
    return Number.isInteger(parsed) && parsed >= 0 ? parsed : 0
  } catch {
    return 0
  }
}

export function saveOutboxCursor(userId: string | null | undefined, seq: number): void {
  const key = getOutboxCursorStorageKey(userId)
  if (!key || typeof window === 'undefined' || !Number.isInteger(seq) || seq < 0) return
  try {
    window.localStorage.setItem(key, String(seq))
  } catch {
    // Ignore quota / restricted storage errors
  }
}

export interface OutboxEventRecord {
  id: string
  seq: number
  event_type: string
  entity_type: string
  entity_id: string
  metadata?: Record<string, unknown> | null
  created_at?: string
}

export interface OutboxSyncState {
  current_last_seq: number
  min_seq: number | null
  needs_snapshot_resync: boolean
  events: OutboxEventRecord[]
}

export function parseOutboxSyncState(raw: unknown): OutboxSyncState | null {
  if (!raw || typeof raw !== 'object') return null
  const record = raw as Record<string, unknown>
  if (typeof record.current_last_seq !== 'number' || !Number.isFinite(record.current_last_seq)) {
    return null
  }
  if (typeof record.needs_snapshot_resync !== 'boolean') {
    return null
  }
  const rawEvents = Array.isArray(record.events) ? record.events : []
  const events: OutboxEventRecord[] = rawEvents
    .filter((item): item is OutboxEventRecord => {
      if (!item || typeof item !== 'object') return false
      const e = item as Record<string, unknown>
      return (
        typeof e.id === 'string' &&
        typeof e.seq === 'number' &&
        Number.isFinite(e.seq) &&
        typeof e.event_type === 'string' &&
        typeof e.entity_type === 'string' &&
        typeof e.entity_id === 'string'
      )
    })
    .sort((a, b) => a.seq - b.seq)

  return {
    current_last_seq: record.current_last_seq,
    min_seq: typeof record.min_seq === 'number' ? record.min_seq : null,
    needs_snapshot_resync: record.needs_snapshot_resync,
    events,
  }
}

export async function processOutboxSyncState(params: {
  state: OutboxSyncState
  lastSeq: number
  onApplyEvents: (events: OutboxEventRecord[]) => Promise<void>
  onSnapshotResync: () => Promise<void>
}): Promise<number> {
  const { state, lastSeq, onApplyEvents, onSnapshotResync } = params

  if (state.needs_snapshot_resync || state.current_last_seq < lastSeq) {
    await onSnapshotResync()
    return Math.max(0, state.current_last_seq)
  }

  const unseen = state.events.filter((e) => e.seq > lastSeq)
  if (unseen.length > 0) {
    await onApplyEvents(unseen)
    const maxAppliedSeq = unseen[unseen.length - 1].seq
    return Math.max(lastSeq, maxAppliedSeq)
  }

  if (state.current_last_seq > lastSeq) {
    await onSnapshotResync()
    return state.current_last_seq
  }

  return lastSeq
}
