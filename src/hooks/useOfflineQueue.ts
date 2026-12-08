import { useState, useEffect, useCallback, useRef } from 'react'

export interface OfflineQueueItem {
  id: string
  action: 'create' | 'update' | 'delete'
  table: string
  data: unknown
  baseSnapshot?: Record<string, unknown>
  timestamp: number
  retryCount?: number
  status?: 'pending' | 'failed'
  failureReason?: 'conflict' | 'permanent' | 'transient'
  lastError?: string
  nextRetryAt?: number
}

export type ReplayErrorKind = 'transient' | 'permanent'

export interface ReplayResult {
  remaining: OfflineQueueItem[]
  succeededIds: string[]
  transientFailedIds: string[]
  permanentFailedIds: string[]
  idRemap: Record<string, string>
}

export type OfflineQueueExecutor = (item: OfflineQueueItem) => Promise<void | { createdId?: string }>

const VALID_ACTIONS = new Set(['create', 'update', 'delete'])

export function getOfflineQueueStorageKey(userId?: string | null): string | null {
  if (!userId) return null
  return `wkly_offline_queue_${userId}`
}

export function isValidOfflineQueueItem(item: unknown): item is OfflineQueueItem {
  if (!item || typeof item !== 'object') return false
  const record = item as Record<string, unknown>
  return (
    typeof record.id === 'string' &&
    record.id.length > 0 &&
    typeof record.action === 'string' &&
    VALID_ACTIONS.has(record.action) &&
    typeof record.table === 'string' &&
    record.table.length > 0 &&
    'data' in record &&
    typeof record.timestamp === 'number' &&
    Number.isFinite(record.timestamp)
  )
}

export function parseOfflineQueue(raw: string | null): OfflineQueueItem[] {
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter(isValidOfflineQueueItem)
  } catch {
    return []
  }
}

export function enqueueOfflineItem(
  queue: OfflineQueueItem[],
  item: Omit<OfflineQueueItem, 'id' | 'timestamp'>
): OfflineQueueItem[] {
  const itemData = item.data && typeof item.data === 'object' ? (item.data as Record<string, unknown>) : null
  if (
    itemData &&
    itemData.rpc === 'toggle_task_complete' &&
    typeof itemData.p_id === 'string'
  ) {
    const existingIdx = queue.findIndex((existing) => {
      if (existing.status !== 'pending' || existing.action !== 'update' || existing.table !== 'tasks') {
        return false
      }
      const d = existing.data && typeof existing.data === 'object' ? (existing.data as Record<string, unknown>) : null
      return d?.rpc === 'toggle_task_complete' && d?.p_id === itemData.p_id
    })
    if (existingIdx !== -1) {
      const existing = queue[existingIdx]
      const existingData = existing.data as Record<string, unknown>
      const coalesced: OfflineQueueItem = {
        ...existing,
        timestamp: Date.now(),
        data: {
          ...existingData,
          p_completed: itemData.p_completed,
          p_next_task: itemData.p_next_task ?? null,
        },
      }
      return queue.map((entry, idx) => (idx === existingIdx ? coalesced : entry))
    }
  }

  const serializedData = JSON.stringify(item.data ?? null)
  const isDuplicate = queue.some(
    (existing) =>
      existing.status !== 'failed' &&
      existing.action === item.action &&
      existing.table === item.table &&
      JSON.stringify(existing.data ?? null) === serializedData
  )
  if (isDuplicate) return queue

  const newItem: OfflineQueueItem = {
    ...item,
    id:
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `${Date.now()}_${Math.random().toString(36).slice(2)}`,
    timestamp: Date.now(),
    retryCount: 0,
    status: 'pending',
  }
  return [...queue, newItem]
}

export function classifyReplayError(error: unknown): ReplayErrorKind {
  if (!error || typeof error !== 'object') return 'transient'
  const err = error as { status?: number; code?: string; message?: string }
  const status = typeof err.status === 'number' ? err.status : undefined
  const code = typeof err.code === 'string' ? err.code : ''

  if (
    code === 'PT409' ||
    code === 'PT404' ||
    code === '23505' ||
    code === '23503' ||
    code === '23514' ||
    code === '23502' ||
    code === '22023' ||
    code === '22007' ||
    code === '22003' ||
    code === '22P02' ||
    code === '42501' ||
    code.startsWith('PGRST')
  ) {
    return 'permanent'
  }
  if (status !== undefined) {
    if (status === 408 || status === 429 || status >= 500) return 'transient'
    if (status >= 400 && status < 500) return 'permanent'
  }
  return 'transient'
}

export function getOfflineItemEntityKey(item: OfflineQueueItem): string | null {
  if (!item.data || typeof item.data !== 'object') return null
  const data = item.data as Record<string, unknown>
  const pTask = data.p_task as { id?: unknown } | undefined
  const entityId = data.id ?? data.p_id ?? data.taskId ?? pTask?.id
  if (typeof entityId === 'string' && entityId.length > 0) {
    return `${item.table}:${entityId}`
  }
  return null
}

export async function replayOfflineQueue(
  items: OfflineQueueItem[],
  executor: OfflineQueueExecutor,
  shouldAbort?: () => boolean
): Promise<ReplayResult> {
  const remaining: OfflineQueueItem[] = []
  const succeededIds: string[] = []
  const transientFailedIds: string[] = []
  const permanentFailedIds: string[] = []
  const blockedEntities = new Set<string>()
  const idRemap = new Map<string, string>()
  const versionDelta = new Map<string, number>()

  for (const rawItem of items) {
    let item = rawItem
    if (idRemap.size > 0 && item.data && typeof item.data === 'object') {
      const d = item.data as Record<string, unknown>
      const oldId = typeof d.p_id === 'string' ? d.p_id : typeof d.id === 'string' ? d.id : typeof d.taskId === 'string' ? d.taskId : null
      if (oldId && idRemap.has(oldId)) {
        const newId = idRemap.get(oldId)!
        item = {
          ...item,
          data: {
            ...d,
            ...(typeof d.p_id === 'string' ? { p_id: newId } : {}),
            ...(typeof d.id === 'string' ? { id: newId } : {}),
            ...(typeof d.taskId === 'string' ? { taskId: newId } : {}),
          },
        }
      }
    }
    if (shouldAbort?.()) {
      remaining.push(item)
      continue
    }

    // Never auto-retry permanently failed items
    if (item.status === 'failed') {
      remaining.push(item)
      const entityKey = getOfflineItemEntityKey(item)
      if (entityKey) blockedEntities.add(entityKey)
      continue
    }

    // Respect per-item exponential backoff window
    if (typeof item.nextRetryAt === 'number' && item.nextRetryAt > Date.now()) {
      const entityKey = getOfflineItemEntityKey(item)
      if (entityKey) blockedEntities.add(entityKey)
      remaining.push(item)
      continue
    }

    const entityKey = getOfflineItemEntityKey(item)
    const delta = entityKey ? (versionDelta.get(entityKey) ?? 0) : 0
    if (
      delta > 0 &&
      item.data &&
      typeof item.data === 'object' &&
      typeof (item.data as Record<string, unknown>).p_expected_version === 'number'
    ) {
      item = {
        ...item,
        data: {
          ...(item.data as Record<string, unknown>),
          p_expected_version: ((item.data as Record<string, unknown>).p_expected_version as number) + delta,
        },
      }
    }
    if (entityKey && blockedEntities.has(entityKey)) {
      remaining.push(item)
      continue
    }

    try {
      const execResult = await executor(item)
      succeededIds.push(item.id)
      if (entityKey && item.action !== 'create') {
        versionDelta.set(entityKey, delta + 1)
      }
      if (item.action === 'create' && execResult && typeof execResult.createdId === 'string' && item.data && typeof item.data === 'object') {
        const d = item.data as { p_task?: { id?: unknown }; id?: unknown }
        const tempId = typeof d.p_task?.id === 'string' ? d.p_task.id : typeof d.id === 'string' ? d.id : null
        if (tempId && tempId !== execResult.createdId) {
          idRemap.set(tempId, execResult.createdId)
        }
      }
    } catch (err) {
      const kind = classifyReplayError(err)
      const message = err instanceof Error ? err.message : String(err)
      if (entityKey) blockedEntities.add(entityKey)

      if (kind === 'permanent') {
        const isConflict = Boolean(
          err &&
            typeof err === 'object' &&
            'code' in err &&
            String((err as { code?: unknown }).code || '') === 'PT409'
        )
        permanentFailedIds.push(item.id)
        remaining.push({
          ...item,
          status: 'failed',
          failureReason: isConflict ? 'conflict' : 'permanent',
          lastError: message,
        })
      } else {
        const nextRetryCount = (item.retryCount ?? 0) + 1
        if (nextRetryCount >= 3) {
          permanentFailedIds.push(item.id)
          remaining.push({
            ...item,
            retryCount: nextRetryCount,
            status: 'failed',
            failureReason: 'transient',
            lastError: message,
          })
        } else {
          transientFailedIds.push(item.id)
          const backoffMs = Math.min(30000, 1000 * Math.pow(2, nextRetryCount))
          remaining.push({
            ...item,
            retryCount: nextRetryCount,
            lastError: message,
            nextRetryAt: Date.now() + backoffMs,
          })
        }
      }
    }
  }

  return {
    remaining,
    succeededIds,
    transientFailedIds,
    permanentFailedIds,
    idRemap: Object.fromEntries(idRemap),
  }
}

const defaultExecutor: OfflineQueueExecutor = async () => {
  // Stub executor: no backend replay service wired yet
}

export function useOfflineQueue(
  userId?: string | null,
  executor: OfflineQueueExecutor = defaultExecutor
) {
  const storageKey = getOfflineQueueStorageKey(userId)
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  )
  const [queue, setQueue] = useState<OfflineQueueItem[]>([])
  const [isSyncing, setIsSyncing] = useState(false)

  const hasHydratedRef = useRef(false)
  const hydratedKeyRef = useRef<string | null>(null)
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const syncingRef = useRef(false)
  const isMountedRef = useRef(true)
  const epochRef = useRef(0)
  const storageKeyRef = useRef(storageKey)
  const queueRef = useRef(queue)

  storageKeyRef.current = storageKey
  queueRef.current = queue

  useEffect(() => {
    isMountedRef.current = true
    return () => {
      isMountedRef.current = false
      epochRef.current += 1
      if (retryTimerRef.current) {
        clearTimeout(retryTimerRef.current)
        retryTimerRef.current = null
      }
    }
  }, [])

  // Load queue from localStorage when user/storageKey changes (fail closed if no userId)
  useEffect(() => {
    epochRef.current += 1
    hasHydratedRef.current = false
    hydratedKeyRef.current = null
    if (retryTimerRef.current) {
      clearTimeout(retryTimerRef.current)
      retryTimerRef.current = null
    }
    if (!storageKey) {
      setQueue([])
      return
    }
    try {
      const savedQueue = localStorage.getItem(storageKey)
      setQueue(parseOfflineQueue(savedQueue))
    } catch {
      setQueue([])
    } finally {
      hasHydratedRef.current = true
      hydratedKeyRef.current = storageKey
    }
  }, [storageKey])

  // Save queue to localStorage only after hydration for the matching storageKey
  useEffect(() => {
    if (!hasHydratedRef.current || !storageKey || hydratedKeyRef.current !== storageKey) return
    try {
      localStorage.setItem(storageKey, JSON.stringify(queue))
    } catch {
      // Ignore quota / restricted storage errors
    }
  }, [queue, storageKey])

  // Monitor online/offline status
  useEffect(() => {
    const handleOnline = () => setIsOnline(true)
    const handleOffline = () => setIsOnline(false)

    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)

    return () => {
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
    }
  }, [])

  // Auto-sync when coming back online (with synchronous mutex & epoch/unmount fencing)
  const syncQueue = useCallback(async () => {
    const activeKey = storageKeyRef.current
    if (!activeKey || hydratedKeyRef.current !== activeKey || syncingRef.current) return
    const now = Date.now()
    const readyItems = queueRef.current.filter(
      (item) => item.status !== 'failed' && (typeof item.nextRetryAt !== 'number' || item.nextRetryAt <= now)
    )
    if (readyItems.length === 0) return

    const opEpoch = epochRef.current
    const snapshotIds = new Set(queueRef.current.map((i) => i.id))
    syncingRef.current = true
    setIsSyncing(true)

    try {
      const result = await replayOfflineQueue(
        queueRef.current,
        executor,
        () => !isMountedRef.current || epochRef.current !== opEpoch || storageKeyRef.current !== activeKey
      )

      if (!isMountedRef.current || epochRef.current !== opEpoch || storageKeyRef.current !== activeKey) {
        return
      }

      // Preserve any items concurrently enqueued while replay was in flight
      setQueue((prev) => {
        const concurrentlyAdded = prev.filter((item) => !snapshotIds.has(item.id))
        return [...result.remaining, ...concurrentlyAdded]
      })
    } catch (error) {
      console.error('Error syncing offline queue:', error)
    } finally {
      syncingRef.current = false
      if (isMountedRef.current) {
        setIsSyncing(false)
      }
    }
  }, [executor])

  useEffect(() => {
    if (retryTimerRef.current) {
      clearTimeout(retryTimerRef.current)
      retryTimerRef.current = null
    }
    if (!isOnline || !storageKey || hydratedKeyRef.current !== storageKey || syncingRef.current) {
      return
    }
    const pendingItems = queue.filter((item) => item.status !== 'failed')
    if (pendingItems.length === 0) return

    const now = Date.now()
    const hasReady = pendingItems.some(
      (item) => typeof item.nextRetryAt !== 'number' || item.nextRetryAt <= now
    )
    if (hasReady) {
      syncQueue()
      return
    }

    const earliestRetryAt = Math.min(
      ...pendingItems
        .map((item) => item.nextRetryAt)
        .filter((t): t is number => typeof t === 'number')
    )
    if (Number.isFinite(earliestRetryAt)) {
      const delay = Math.max(50, earliestRetryAt - now)
      retryTimerRef.current = setTimeout(() => {
        retryTimerRef.current = null
        syncQueue()
      }, delay)
    }
  }, [isOnline, storageKey, queue, syncQueue])

  const addToQueue = useCallback((item: Omit<OfflineQueueItem, 'id' | 'timestamp'>) => {
    if (!storageKeyRef.current) return
    setQueue((prev) => enqueueOfflineItem(prev, item))
  }, [])

  const clearQueue = useCallback(() => {
    setQueue([])
    const activeKey = storageKeyRef.current
    if (!activeKey) return
    try {
      localStorage.removeItem(activeKey)
    } catch {
      // Ignore storage errors
    }
  }, [])

  const retryFailedItems = useCallback(() => {
    if (!storageKeyRef.current || hydratedKeyRef.current !== storageKeyRef.current || syncingRef.current) return
    setQueue((prev) =>
      prev.map((item) =>
        item.status === 'failed' && item.failureReason !== 'conflict'
          ? {
              ...item,
              status: 'pending',
              failureReason: undefined,
              retryCount: 0,
              lastError: undefined,
              nextRetryAt: undefined,
            }
          : item
      )
    )
  }, [])

  const discardFailedItems = useCallback(() => {
    if (!storageKeyRef.current || hydratedKeyRef.current !== storageKeyRef.current) return
    setQueue((prev) => prev.filter((item) => item.status !== 'failed'))
  }, [])

  const discardQueueItem = useCallback((id: string) => {
    if (!storageKeyRef.current || hydratedKeyRef.current !== storageKeyRef.current) return
    setQueue((prev) => prev.filter((item) => item.id !== id))
  }, [])

  const rebaseQueueItem = useCallback(
    (id: string, newExpectedVersion: number, patchedData?: Record<string, unknown>) => {
      if (!storageKeyRef.current || hydratedKeyRef.current !== storageKeyRef.current || syncingRef.current) return
      setQueue((prev) =>
        prev.map((item) => {
          if (item.id !== id) return item
          const dataObj = item.data && typeof item.data === 'object' ? (item.data as Record<string, unknown>) : {}
          return {
            ...item,
            status: 'pending',
            failureReason: undefined,
            retryCount: 0,
            lastError: undefined,
            nextRetryAt: undefined,
            data: {
              ...dataObj,
              ...(patchedData ?? {}),
              p_expected_version: newExpectedVersion,
            },
          }
        })
      )
    },
    []
  )

  const pendingCount = queue.filter((item) => item.status !== 'failed').length
  const failedCount = queue.filter((item) => item.status === 'failed').length
  const conflictCount = queue.filter(
    (item) => item.status === 'failed' && item.failureReason === 'conflict'
  ).length

  return {
    isOnline,
    queue,
    isSyncing,
    addToQueue,
    syncQueue,
    clearQueue,
    retryFailedItems,
    discardFailedItems,
    discardQueueItem,
    rebaseQueueItem,
    queueCount: queue.length,
    pendingCount,
    failedCount,
    conflictCount,
  }
}
