import { supabase, normalizeMutationError } from '@/lib/supabase'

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
  } else {
    versionCache.clear()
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
  return { row, error: null }
}
