import {
  WORKSPACE_CATEGORIES,
  listWorkspaceState,
  setWorkspaceBaseSnapshot,
  setWorkspaceVersionMeta,
  upsertWorkspaceStateWithMerge,
  type WorkspaceCategory,
  type WorkspaceRpcClient,
} from '@/lib/workspaceStateRepo'
import type { WorkspaceConflict } from '@/lib/workspaceMerge'
import { DEMO_USER_ID } from '@/lib/demoMode'

export interface WorkspaceBackupReconcileResult {
  syncedCategories: WorkspaceCategory[]
  conflicts: Array<{ category: WorkspaceCategory; conflicts: WorkspaceConflict[] }>
  skippedTombstones: WorkspaceCategory[]
  failedCategories: Array<{ category: WorkspaceCategory; error: unknown }>
}

/**
 * Reconciles locally restored backup categories with authoritative server state.
 * Unlike first-device seeding, restore refreshes stale base snapshots/version metadata
 * from the server first, skips tombstoned categories, and merges via OCC.
 */
export async function reconcileBackupWithWorkspaceSync(
  userId: string,
  restoredData: Partial<Record<WorkspaceCategory, unknown>>,
  options: {
    client?: WorkspaceRpcClient
  } = {}
): Promise<WorkspaceBackupReconcileResult> {
  const result: WorkspaceBackupReconcileResult = {
    syncedCategories: [],
    conflicts: [],
    skippedTombstones: [],
    failedCategories: [],
  }

  if (!userId || userId === DEMO_USER_ID) {
    return result
  }

  const { rows: serverRows, error: listError } = await listWorkspaceState(userId, undefined, options.client)
  if (listError) {
    for (const category of WORKSPACE_CATEGORIES) {
      if (category in restoredData) {
        result.failedCategories.push({ category, error: listError })
      }
    }
    return result
  }

  const serverByCategory = new Map(serverRows.map((row) => [row.category, row]))

  for (const category of WORKSPACE_CATEGORIES) {
    if (!(category in restoredData)) continue
    const localData = restoredData[category]
    if (localData === undefined) continue

    const serverRow = serverByCategory.get(category)
    if (serverRow?.deleted_at) {
      setWorkspaceVersionMeta(userId, category, {
        version: serverRow.version,
        schemaVersion: serverRow.schema_version,
        deletedAt: serverRow.deleted_at,
      })
      result.skippedTombstones.push(category)
      continue
    }

    if (serverRow) {
      setWorkspaceVersionMeta(userId, category, {
        version: serverRow.version,
        schemaVersion: serverRow.schema_version,
        deletedAt: null,
      })
      setWorkspaceBaseSnapshot(userId, category, serverRow.data)
    }

    const upsertRes = await upsertWorkspaceStateWithMerge(userId, category, localData, {}, options.client)

    if (upsertRes.error) {
      result.failedCategories.push({ category, error: upsertRes.error })
      continue
    }

    if (upsertRes.conflicts.length > 0) {
      result.conflicts.push({ category, conflicts: upsertRes.conflicts })
    }
    result.syncedCategories.push(category)
  }

  return result
}
