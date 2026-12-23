import {
  upsertWorkspaceStateWithMerge,
  type WorkspaceCategory,
  type WorkspaceRpcClient,
} from '@/lib/workspaceStateRepo'
import type { WorkspaceConflict } from '@/lib/workspaceMerge'
import { DEMO_USER_ID } from '@/lib/demoMode'

const pendingTimers = new Map<string, ReturnType<typeof setTimeout>>()
const activeEpochs = new Map<string, number>()
const unresolvedConflicts = new Map<string, Map<WorkspaceCategory, WorkspaceConflict[]>>()

function getKey(userId: string, category: WorkspaceCategory): string {
  return `${userId}:${category}`
}

export function getWorkspaceConflicts(userId: string): Map<WorkspaceCategory, WorkspaceConflict[]> {
  return unresolvedConflicts.get(userId) ?? new Map()
}

export function cancelWorkspaceSync(userId: string): void {
  activeEpochs.set(userId, (activeEpochs.get(userId) ?? 0) + 1)
  for (const [key, timer] of pendingTimers.entries()) {
    if (key.startsWith(`${userId}:`)) {
      clearTimeout(timer)
      pendingTimers.delete(key)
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
  const existing = pendingTimers.get(key)
  if (existing) clearTimeout(existing)

  const delay = options.debounceMs ?? 1000
  const timer = setTimeout(() => {
    pendingTimers.delete(key)
    void flushWorkspaceCategorySync(uid, category, localData, options)
  }, delay)

  pendingTimers.set(key, timer)
}
