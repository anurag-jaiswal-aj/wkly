import {
  WORKSPACE_CATEGORIES,
  clearWorkspaceVersionCache,
  listWorkspaceState,
  upsertWorkspaceState,
  type WorkspaceCategory,
  type WorkspaceRpcClient,
  type WorkspaceStateRow,
} from '@/lib/workspaceStateRepo'
import { DEMO_USER_ID } from '@/lib/demoMode'

export interface HydrationResult {
  status: 'hydrated' | 'skipped' | 'error'
  hydratedCategories: WorkspaceCategory[]
  seededCategories: WorkspaceCategory[]
  tombstonedCategories: WorkspaceCategory[]
  error?: string
}

function getCategoryLocalStorageKey(category: WorkspaceCategory, userId: string): string | null {
  switch (category) {
    case 'work_preferences':
      return `wkly_work_prefs_${userId}`
    case 'home_sections':
      return `wkly_home_sections_v1_${userId}`
    case 'onboarding_state':
      return `wkly_onboarding_seen_${userId}`
    case 'dismissed_calibrations':
      return `wkly_dismissed_calibrations_${userId}`
    case 'inbox_triage':
      return `wkly_inbox_triage_v1:${userId}`
    case 'task_templates':
      return `wkly_task_templates_${userId}`
    case 'task_estimates':
      return `wkly_task_estimates_${userId}`
    case 'projects_goals':
      return `wkly_projects_goals_${userId}`
    case 'habits_routines_defs':
      return `wkly_habits_routines_${userId}`
    case 'saved_views':
      return `wkly_saved_views_v1_${userId}`
    case 'knowledge_hub':
      return `wkly_knowledge_hub_v1_${userId}`
    case 'daily_plans':
    case 'daily_capacities':
      return null // Date-sharded keys handled separately
  }
}

function hasMeaningfulLocalData(raw: string | null): boolean {
  if (!raw) return false
  const trimmed = raw.trim()
  if (!trimmed || trimmed === '{}' || trimmed === '[]' || trimmed === 'null' || trimmed === 'false') {
    return false
  }
  return true
}

function readLocalCategory(
  category: WorkspaceCategory,
  userId: string,
  storage: Pick<Storage, 'getItem'>
): unknown | null {
  const key = getCategoryLocalStorageKey(category, userId)
  if (!key) return null
  const raw = storage.getItem(key)
  if (!hasMeaningfulLocalData(raw)) return null
  if (category === 'onboarding_state') {
    return { seen: raw === 'true' }
  }
  try {
    return JSON.parse(raw!)
  } catch {
    return null
  }
}

function writeLocalCategory(
  category: WorkspaceCategory,
  userId: string,
  data: unknown,
  storage: Pick<Storage, 'setItem' | 'removeItem'>
): void {
  const key = getCategoryLocalStorageKey(category, userId)
  if (!key) return
  if (category === 'onboarding_state') {
    const seen = Boolean((data as { seen?: unknown } | null)?.seen)
    if (seen) storage.setItem(key, 'true')
    return
  }
  storage.setItem(key, JSON.stringify(data))
}

function removeLocalCategory(
  category: WorkspaceCategory,
  userId: string,
  storage: Pick<Storage, 'removeItem'>
): void {
  const key = getCategoryLocalStorageKey(category, userId)
  if (key) storage.removeItem(key)
}

export async function hydrateUserWorkspace(
  userId: string | null | undefined,
  storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null | undefined,
  options: {
    isCancelled?: () => boolean
    client?: WorkspaceRpcClient
  } = {}
): Promise<HydrationResult> {
  const uid = userId?.trim()
  if (!uid || uid === DEMO_USER_ID || !storage) {
    return {
      status: 'skipped',
      hydratedCategories: [],
      seededCategories: [],
      tombstonedCategories: [],
    }
  }

  const { rows, error } = await listWorkspaceState(uid, undefined, options.client)
  if (options.isCancelled?.()) {
    return { status: 'skipped', hydratedCategories: [], seededCategories: [], tombstonedCategories: [] }
  }
  if (error) {
    // Case D: Network/auth failure preserves local state and never seeds over unknown server state
    return {
      status: 'error',
      hydratedCategories: [],
      seededCategories: [],
      tombstonedCategories: [],
      error: error.message,
    }
  }

  const serverByCategory = new Map<WorkspaceCategory, WorkspaceStateRow>()
  for (const row of rows) {
    serverByCategory.set(row.category, row)
  }

  const hydratedCategories: WorkspaceCategory[] = []
  const seededCategories: WorkspaceCategory[] = []
  const tombstonedCategories: WorkspaceCategory[] = []

  for (const category of WORKSPACE_CATEGORIES) {
    if (options.isCancelled?.()) {
      clearWorkspaceVersionCache(uid)
      return { status: 'skipped', hydratedCategories: [], seededCategories: [], tombstonedCategories: [] }
    }

    const serverRow = serverByCategory.get(category)
    if (serverRow) {
      // Case A: Server record exists (or is tombstoned)
      if (serverRow.deleted_at) {
        removeLocalCategory(category, uid, storage)
        tombstonedCategories.push(category)
      } else {
        writeLocalCategory(category, uid, serverRow.data, storage)
        hydratedCategories.push(category)
      }
      continue
    }

    // Case B: Server record does not exist -> seed if meaningful local data exists
    const localData = readLocalCategory(category, uid, storage)
    if (localData === null) {
      continue
    }

    const mutationId = `seed:${uid}:${category}`
    const { row: seededRow, error: seedErr } = await upsertWorkspaceState(
      uid,
      category,
      localData,
      { schemaVersion: 1, expectedVersion: 0, mutationId },
      options.client
    )

    if (options.isCancelled?.()) {
      clearWorkspaceVersionCache(uid)
      return { status: 'skipped', hydratedCategories: [], seededCategories: [], tombstonedCategories: [] }
    }

    if (!seedErr && seededRow) {
      seededCategories.push(category)
    } else if (seedErr?.kind === 'conflict') {
      // Case C: Simultaneous first-device seeding -> refetch latest server snapshot and hydrate from it
      const { rows: latestRows } = await listWorkspaceState(uid, [category], options.client)
      if (options.isCancelled?.()) {
        clearWorkspaceVersionCache(uid)
        return { status: 'skipped', hydratedCategories: [], seededCategories: [], tombstonedCategories: [] }
      }
      const winner = latestRows[0]
      if (winner) {
        if (winner.deleted_at) {
          removeLocalCategory(category, uid, storage)
          tombstonedCategories.push(category)
        } else {
          writeLocalCategory(category, uid, winner.data, storage)
          hydratedCategories.push(category)
        }
      }
    }
  }

  return {
    status: 'hydrated',
    hydratedCategories,
    seededCategories,
    tombstonedCategories,
  }
}
