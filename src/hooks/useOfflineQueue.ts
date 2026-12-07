import { useState, useEffect, useCallback, useRef } from 'react'

export interface OfflineQueueItem {
  id: string
  action: 'create' | 'update' | 'delete'
  table: string
  data: unknown
  timestamp: number
  retryCount?: number
  status?: 'pending' | 'failed'
  lastError?: string
}

export type ReplayErrorKind = 'transient' | 'permanent'

export interface ReplayResult {
  remaining: OfflineQueueItem[]
  succeededIds: string[]
  transientFailedIds: string[]
  permanentFailedIds: string[]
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

    const entityKey = getOfflineItemEntityKey(item)
    if (entityKey && blockedEntities.has(entityKey)) {
      remaining.push(item)
      continue
    }

    try {
      const execResult = await executor(item)
      succeededIds.push(item.id)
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
        permanentFailedIds.push(item.id)
        remaining.push({
          ...item,
          status: 'failed',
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
            lastError: message,
          })
        } else {
          transientFailedIds.push(item.id)
          remaining.push({
            ...item,
            retryCount: nextRetryCount,
            lastError: message,
          })
        }
      }
    }
  }

  return { remaining, succeededIds, transientFailedIds, permanentFailedIds }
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
    }
  }, [])

  // Load queue from localStorage when user/storageKey changes (fail closed if no userId)
  useEffect(() => {
    epochRef.current += 1
    hasHydratedRef.current = false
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
    }
  }, [storageKey])

  // Save queue to localStorage only after hydration and with valid userId
  useEffect(() => {
    if (!hasHydratedRef.current || !storageKey) return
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
    const pendingItems = queueRef.current.filter((item) => item.status !== 'failed')
    if (!activeKey || pendingItems.length === 0 || syncingRef.current) return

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
    const hasPending = queue.some((item) => item.status !== 'failed')
    if (isOnline && storageKey && hasPending && !syncingRef.current) {
      syncQueue()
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

  return {
    isOnline,
    queue,
    isSyncing,
    addToQueue,
    syncQueue,
    clearQueue,
    queueCount: queue.length,
  }
}
