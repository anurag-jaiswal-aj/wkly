import {
  getWorkspaceBaseSnapshot,
  getWorkspaceVersionMeta,
  listWorkspaceState,
  upsertWorkspaceStateWithMerge,
  type WorkspaceCategory,
  type WorkspaceRpcClient,
} from '@/lib/workspaceStateRepo'
import { mergeWorkspaceCategory, type WorkspaceConflict } from '@/lib/workspaceMerge'
import { DEMO_USER_ID } from '@/lib/demoMode'

const pendingTimers = new Map<string, ReturnType<typeof setTimeout>>()
const inFlightChains = new Map<string, Promise<unknown>>()
const latestPendingData = new Map<string, unknown>()
const activeEpochs = new Map<string, number>()
const unresolvedConflicts = new Map<string, Map<WorkspaceCategory, WorkspaceConflict[]>>()

export interface DurableWorkspaceOutboxEntry {
  category: WorkspaceCategory
  mutationId: string
  queuedAt: string
  attempts: number
  lastError: string | null
}

export function getWorkspaceOutboxStorageKey(userId: string): string {
  return `wkly_workspace_outbox_v1_${userId}`
}

export function loadDurableWorkspaceOutbox(
  userId: string,
  storage: Pick<Storage, 'getItem'> | null | undefined = typeof window !== 'undefined' ? window.localStorage : null
): DurableWorkspaceOutboxEntry[] {
  if (!storage || !userId || userId === DEMO_USER_ID) return []
  try {
    const raw = storage.getItem(getWorkspaceOutboxStorageKey(userId))
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function saveDurableWorkspaceOutbox(
  userId: string,
  entries: DurableWorkspaceOutboxEntry[],
  storage: Pick<Storage, 'setItem'> | null | undefined = typeof window !== 'undefined' ? window.localStorage : null
): void {
  if (!storage || !userId || userId === DEMO_USER_ID) return
  try {
    storage.setItem(getWorkspaceOutboxStorageKey(userId), JSON.stringify(entries))
  } catch {
    // Ignore quota errors
  }
}

export function enqueueDurableWorkspaceMutation(
  userId: string,
  category: WorkspaceCategory,
  storage: Pick<Storage, 'getItem' | 'setItem'> | null | undefined = typeof window !== 'undefined' ? window.localStorage : null
): DurableWorkspaceOutboxEntry | null {
  if (!userId || userId === DEMO_USER_ID) return null
  const entries = loadDurableWorkspaceOutbox(userId, storage)
  const existing = entries.find((e) => e.category === category)
  if (existing) return existing
  const entry: DurableWorkspaceOutboxEntry = {
    category,
    mutationId:
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `ws-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    queuedAt: new Date().toISOString(),
    attempts: 0,
    lastError: null,
  }
  saveDurableWorkspaceOutbox(userId, [...entries, entry], storage)
  return entry
}

export function acknowledgeDurableWorkspaceMutation(
  userId: string,
  category: WorkspaceCategory,
  storage: Pick<Storage, 'getItem' | 'setItem'> | null | undefined = typeof window !== 'undefined' ? window.localStorage : null
): void {
  if (!userId || userId === DEMO_USER_ID) return
  const entries = loadDurableWorkspaceOutbox(userId, storage)
  const next = entries.filter((e) => e.category !== category)
  if (next.length !== entries.length) {
    saveDurableWorkspaceOutbox(userId, next, storage)
  }
}

export function recordDurableWorkspaceFailure(
  userId: string,
  category: WorkspaceCategory,
  errorMsg: string,
  storage: Pick<Storage, 'getItem' | 'setItem'> | null | undefined = typeof window !== 'undefined' ? window.localStorage : null
): void {
  if (!userId || userId === DEMO_USER_ID) return
  const entries = loadDurableWorkspaceOutbox(userId, storage)
  const next = entries.map((e) =>
    e.category === category ? { ...e, attempts: e.attempts + 1, lastError: errorMsg } : e
  )
  saveDurableWorkspaceOutbox(userId, next, storage)
}

export async function replayDurableWorkspaceOutbox(
  userId: string,
  readLocalData: (category: WorkspaceCategory) => unknown,
  options: {
    client?: WorkspaceRpcClient
    storage?: Pick<Storage, 'getItem' | 'setItem'> | null
  } = {}
): Promise<{ replayed: WorkspaceCategory[]; failed: WorkspaceCategory[] }> {
  const entries = loadDurableWorkspaceOutbox(userId, options.storage)
  const replayed: WorkspaceCategory[] = []
  const failed: WorkspaceCategory[] = []
  for (const entry of entries) {
    const data = readLocalData(entry.category)
    if (data === undefined || data === null) {
      acknowledgeDurableWorkspaceMutation(userId, entry.category, options.storage)
      continue
    }
    const res = await flushWorkspaceCategorySync(userId, entry.category, data, {
      client: options.client,
    })
    if (res.error || res.conflicts.length > 0) {
      if (options.storage) {
        recordDurableWorkspaceFailure(
          userId,
          entry.category,
          String(res.error ?? 'Unresolved sync conflict'),
          options.storage
        )
      }
      failed.push(entry.category)
    } else {
      if (options.storage) {
        acknowledgeDurableWorkspaceMutation(userId, entry.category, options.storage)
      }
      replayed.push(entry.category)
    }
  }
  return { replayed, failed }
}

function getKey(userId: string, category: WorkspaceCategory): string {
  return `${userId}:${category}`
}

export function getWorkspaceConflicts(userId: string): Map<WorkspaceCategory, WorkspaceConflict[]> {
  return unresolvedConflicts.get(userId) ?? new Map()
}

export function hasPendingWorkspaceSync(userId: string, category: WorkspaceCategory): boolean {
  const key = getKey(userId, category)
  return pendingTimers.has(key) || inFlightChains.has(key)
}

export function cancelWorkspaceSync(userId: string): void {
  activeEpochs.set(userId, (activeEpochs.get(userId) ?? 0) + 1)
  for (const [key, timer] of pendingTimers.entries()) {
    if (key.startsWith(`${userId}:`)) {
      clearTimeout(timer)
      pendingTimers.delete(key)
      latestPendingData.delete(key)
    }
  }
  for (const key of Array.from(inFlightChains.keys())) {
    if (key.startsWith(`${userId}:`)) {
      inFlightChains.delete(key)
    }
  }
  unresolvedConflicts.delete(userId)
}

export async function flushWorkspaceCategorySync(
  userId: string,
  category: WorkspaceCategory,
  localData: unknown,
  options: {
    schemaVersion?: number
    client?: WorkspaceRpcClient
  } = {}
): Promise<{ conflicts: WorkspaceConflict[]; error: unknown | null }> {
  const epochAtStart = activeEpochs.get(userId) ?? 0
  const mutationId =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `ws-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`

  const res = await upsertWorkspaceStateWithMerge(
    userId,
    category,
    localData,
    {
      schemaVersion: options.schemaVersion ?? 1,
      maxRetries: 2,
      mutationId,
      isCancelled: () => (activeEpochs.get(userId) ?? 0) !== epochAtStart,
    },
    options.client
  )

  if ((activeEpochs.get(userId) ?? 0) !== epochAtStart) {
    return { conflicts: [], error: null }
  }

  if (res.error) {
    recordDurableWorkspaceFailure(userId, category, String(res.error))
  } else if (res.conflicts.length > 0) {
    recordDurableWorkspaceFailure(userId, category, 'Unresolved workspace conflict')
  } else {
    acknowledgeDurableWorkspaceMutation(userId, category)
  }

  if (res.conflicts.length > 0) {
    let userMap = unresolvedConflicts.get(userId)
    if (!userMap) {
      userMap = new Map()
      unresolvedConflicts.set(userId, userMap)
    }
    userMap.set(category, res.conflicts)
  } else if (!res.error) {
    unresolvedConflicts.get(userId)?.delete(category)
  }

  return { conflicts: res.conflicts, error: res.error }
}

export function scheduleWorkspaceCategorySync(
  userId: string | null | undefined,
  category: WorkspaceCategory,
  localData: unknown,
  options: {
    debounceMs?: number
    schemaVersion?: number
    client?: WorkspaceRpcClient
  } = {}
): void {
  const uid = userId?.trim()
  if (!uid || uid === DEMO_USER_ID) return

  const key = getKey(uid, category)
  latestPendingData.set(key, localData)
  enqueueDurableWorkspaceMutation(uid, category)
  const existing = pendingTimers.get(key)
  if (existing) clearTimeout(existing)

  const delay = options.debounceMs ?? 1000
  const timer = setTimeout(() => {
    pendingTimers.delete(key)
    const snapshotToFlush = latestPendingData.get(key) ?? localData
    const prev = inFlightChains.get(key) ?? Promise.resolve()
    const next = prev.then(() => flushWorkspaceCategorySync(uid, category, snapshotToFlush, options))
    const settled = next.then(
      () => undefined,
      () => undefined
    )
    inFlightChains.set(key, settled)
    void settled.then(() => {
      if (inFlightChains.get(key) === settled) {
        inFlightChains.delete(key)
      }
    })
  }, delay)

  pendingTimers.set(key, timer)
}

export async function reconcileRemoteWorkspaceCategory(
  userId: string,
  category: WorkspaceCategory,
  remoteVersion: number | null,
  options: { client?: WorkspaceRpcClient } = {}
): Promise<{ status: 'skipped' | 'reconciled' | 'conflict' | 'error'; conflicts: WorkspaceConflict[] }> {
  const localMeta = getWorkspaceVersionMeta(userId, category)
  if (remoteVersion !== null && localMeta && remoteVersion <= localMeta.version) {
    return { status: 'skipped', conflicts: [] }
  }
  const baseSnapshot = getWorkspaceBaseSnapshot(userId, category) ?? {}
  const { rows, error } = await listWorkspaceState(userId, [category], options.client)
  if (error || !rows[0]) {
    return { status: 'error', conflicts: [] }
  }
  const remoteRow = rows[0]
  const key = getKey(userId, category)
  if (!hasPendingWorkspaceSync(userId, category)) {
    return { status: 'reconciled', conflicts: [] }
  }
  const localData = latestPendingData.get(key)
  const mergeRes = mergeWorkspaceCategory(category, baseSnapshot, localData, remoteRow.data, {
    remoteDeletedAt: remoteRow.deleted_at,
  })
  if (mergeRes.conflicts.length > 0) {
    let userMap = unresolvedConflicts.get(userId)
    if (!userMap) {
      userMap = new Map()
      unresolvedConflicts.set(userId, userMap)
    }
    userMap.set(category, mergeRes.conflicts)
    return { status: 'conflict', conflicts: mergeRes.conflicts }
  }
  if (mergeRes.needsWrite) {
    await flushWorkspaceCategorySync(userId, category, mergeRes.merged, options)
  }
  return { status: 'reconciled', conflicts: [] }
}
