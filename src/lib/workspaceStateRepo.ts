import { supabase, normalizeMutationError } from '@/lib/supabase'
import { mergeWorkspaceCategory, type WorkspaceConflict } from '@/lib/workspaceMerge'

export const WORKSPACE_CATEGORIES = [
  'work_preferences',
  'home_sections',
  'onboarding_state',
  'dismissed_calibrations',
  'inbox_triage',
  'task_templates',
  'task_estimates',
  'projects_goals',
  'habits_routines_defs',
  'saved_views',
  'daily_plans',
  'daily_capacities',
  'knowledge_hub',
] as const

export type WorkspaceCategory = (typeof WORKSPACE_CATEGORIES)[number]

export interface WorkspaceStateRow {
  category: WorkspaceCategory
  data: unknown
  schema_version: number
  version: number
  updated_at: string
  deleted_at: string | null
}

export interface WorkspaceVersionMeta {
  version: number
  schemaVersion: number
  deletedAt: string | null
}

export interface WorkspaceRpcClient {
  rpc: (fn: string, params?: Record<string, unknown>) => PromiseLike<{ data?: unknown; error: unknown }>
}

const versionCache = new Map<string, Map<WorkspaceCategory, WorkspaceVersionMeta>>()
const baseSnapshotCache = new Map<string, Map<WorkspaceCategory, unknown>>()

export function getWorkspaceBaseSnapshot(userId: string, category: WorkspaceCategory): unknown | undefined {
  return baseSnapshotCache.get(userId)?.get(category)
}

export function setWorkspaceBaseSnapshot(userId: string, category: WorkspaceCategory, data: unknown): void {
  let userMap = baseSnapshotCache.get(userId)
  if (!userMap) {
    userMap = new Map()
    baseSnapshotCache.set(userId, userMap)
  }
  userMap.set(category, data)
}

export function getWorkspaceVersionMeta(userId: string, category: WorkspaceCategory): WorkspaceVersionMeta | undefined {
  return versionCache.get(userId)?.get(category)
}

export function setWorkspaceVersionMeta(userId: string, category: WorkspaceCategory, meta: WorkspaceVersionMeta): void {
  let userMap = versionCache.get(userId)
  if (!userMap) {
    userMap = new Map()
    versionCache.set(userId, userMap)
  }
  userMap.set(category, meta)
}

export function clearWorkspaceVersionCache(userId?: string): void {
  if (userId) {
    versionCache.delete(userId)
    baseSnapshotCache.delete(userId)
  } else {
    versionCache.clear()
    baseSnapshotCache.clear()
  }
}

export function isWorkspaceCategory(value: unknown): value is WorkspaceCategory {
  return typeof value === 'string' && (WORKSPACE_CATEGORIES as readonly string[]).includes(value)
}

export async function listWorkspaceState(
  userId: string,
  categories?: WorkspaceCategory[],
  client: WorkspaceRpcClient = supabase as unknown as WorkspaceRpcClient
): Promise<{ rows: WorkspaceStateRow[]; error: ReturnType<typeof normalizeMutationError> | null }> {
  const { data, error } = await client.rpc('list_workspace_state', {
    p_categories: categories ?? null,
  })
  if (error) {
    return { rows: [], error: normalizeMutationError(error) }
  }
  if (!Array.isArray(data)) {
    return { rows: [], error: null }
  }
  const rows: WorkspaceStateRow[] = []
  for (const raw of data) {
    if (!raw || typeof raw !== 'object') continue
    const r = raw as Record<string, unknown>
    if (!isWorkspaceCategory(r.category)) continue
    const row: WorkspaceStateRow = {
      category: r.category,
      data: r.data,
      schema_version: typeof r.schema_version === 'number' ? r.schema_version : 1,
      version: typeof r.version === 'number' ? r.version : 1,
      updated_at: typeof r.updated_at === 'string' ? r.updated_at : new Date().toISOString(),
      deleted_at: typeof r.deleted_at === 'string' ? r.deleted_at : null,
    }
    setWorkspaceVersionMeta(userId, row.category, {
      version: row.version,
      schemaVersion: row.schema_version,
      deletedAt: row.deleted_at,
    })
    setWorkspaceBaseSnapshot(userId, row.category, row.data)
    rows.push(row)
  }
  return { rows, error: null }
}

export async function upsertWorkspaceState(
  userId: string,
  category: WorkspaceCategory,
  data: unknown,
  options: {
    schemaVersion?: number
    expectedVersion?: number
    mutationId?: string
  } = {},
  client: WorkspaceRpcClient = supabase as unknown as WorkspaceRpcClient
): Promise<{ row: WorkspaceStateRow | null; error: ReturnType<typeof normalizeMutationError> | null }> {
  const { data: resData, error } = await client.rpc('upsert_workspace_state', {
    p_category: category,
    p_data: data,
    p_schema_version: options.schemaVersion ?? 1,
    p_expected_version: options.expectedVersion ?? 0,
    p_mutation_id: options.mutationId ?? null,
  })
  if (error) {
    return { row: null, error: normalizeMutationError(error) }
  }
  if (!resData || typeof resData !== 'object') {
    return { row: null, error: null }
  }
  const r = resData as Record<string, unknown>
  if (!isWorkspaceCategory(r.category)) {
    return { row: null, error: null }
  }
  const row: WorkspaceStateRow = {
    category: r.category,
    data: r.data,
    schema_version: typeof r.schema_version === 'number' ? r.schema_version : 1,
    version: typeof r.version === 'number' ? r.version : 1,
    updated_at: typeof r.updated_at === 'string' ? r.updated_at : new Date().toISOString(),
    deleted_at: typeof r.deleted_at === 'string' ? r.deleted_at : null,
  }
  setWorkspaceVersionMeta(userId, row.category, {
    version: row.version,
    schemaVersion: row.schema_version,
    deletedAt: row.deleted_at,
  })
  setWorkspaceBaseSnapshot(userId, row.category, row.data)
  return { row, error: null }
}

export async function upsertWorkspaceStateWithMerge(
  userId: string,
  category: WorkspaceCategory,
  localData: unknown,
  options: {
    schemaVersion?: number
    maxRetries?: number
    mutationId?: string
    isCancelled?: () => boolean
  } = {},
  client: WorkspaceRpcClient = supabase as unknown as WorkspaceRpcClient
): Promise<{
  row: WorkspaceStateRow | null
  conflicts: WorkspaceConflict[]
  error: ReturnType<typeof normalizeMutationError> | null
}> {
  const maxRetries = options.maxRetries ?? 2
  let attempt = 0
  let expectedVersion = getWorkspaceVersionMeta(userId, category)?.version ?? 0
  let payloadToWrite = localData

  while (attempt <= maxRetries) {
    if (options.isCancelled?.()) {
      return { row: null, conflicts: [], error: null }
    }
    const { row, error } = await upsertWorkspaceState(
      userId,
      category,
      payloadToWrite,
      {
        schemaVersion: options.schemaVersion ?? 1,
        expectedVersion,
        mutationId: options.mutationId ? `${options.mutationId}:a${attempt}` : undefined,
      },
      client
    )
    if (!error && row) {
      return { row, conflicts: [], error: null }
    }
    if (error?.kind !== 'conflict' || attempt >= maxRetries) {
      return { row: null, conflicts: [], error }
    }

    const baseSnapshot = getWorkspaceBaseSnapshot(userId, category) ?? {}
    const { rows, error: listErr } = await listWorkspaceState(userId, [category], client)
    if (listErr || !rows[0]) {
      return { row: null, conflicts: [], error: listErr ?? error }
    }
    const remoteRow = rows[0]
    const mergeRes = mergeWorkspaceCategory(category, baseSnapshot, localData, remoteRow.data, {
      remoteDeletedAt: remoteRow.deleted_at,
    })
    if (mergeRes.conflicts.length > 0) {
      return { row: remoteRow, conflicts: mergeRes.conflicts, error: null }
    }
    if (!mergeRes.needsWrite) {
      return { row: remoteRow, conflicts: [], error: null }
    }
    payloadToWrite = mergeRes.merged
    expectedVersion = remoteRow.version
    attempt += 1
  }

  return { row: null, conflicts: [], error: null }
}
