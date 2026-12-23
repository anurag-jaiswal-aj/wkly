import type { OfflineQueueItem, OfflineQueueExecutor } from '@/hooks/useOfflineQueue'

interface RpcClient {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  rpc: (fn: any, params?: any) => PromiseLike<{ data?: unknown; error: unknown }>
  auth?: {
    refreshSession?: () => Promise<unknown>
  }
}

/**
 * Creates an OfflineQueueExecutor backed by Supabase RPCs.
 * Throws the raw Supabase error on failure so replayOfflineQueue can classify
 * transient vs permanent errors and preserve head-of-line entity ordering.
 */
export function createSupabaseOfflineExecutor(client: RpcClient): OfflineQueueExecutor {
  return async (item: OfflineQueueItem): Promise<void | { createdId?: string }> => {
    const payload = (item.data ?? {}) as Record<string, unknown>

    if (item.table !== 'tasks') {
      throw Object.assign(new Error(`Unsupported offline table: ${item.table}`), { status: 400 })
    }

    let rpcName: string
    let rpcParams: Record<string, unknown>

    const mutationId =
      typeof payload.p_mutation_id === 'string' && payload.p_mutation_id.trim().length > 0
        ? payload.p_mutation_id.trim()
        : undefined

    if (item.action === 'create') {
      rpcName = 'create_task'
      rpcParams = {
        p_task: payload.p_task ?? payload,
        p_subtasks: payload.p_subtasks ?? [],
        p_tag_ids: payload.p_tag_ids ?? [],
        ...(mutationId ? { p_mutation_id: mutationId } : {}),
      }
    } else if (item.action === 'delete') {
      rpcName = 'delete_task'
      rpcParams = {
        p_id: payload.p_id,
        p_expected_version: payload.p_expected_version ?? 1,
      }
    } else if (item.action === 'update' && payload.rpc === 'toggle_task_complete') {
      rpcName = 'toggle_task_complete'
      rpcParams = {
        p_id: payload.p_id,
        p_expected_version: payload.p_expected_version ?? 1,
        p_completed: payload.p_completed,
        p_next_task: payload.p_next_task ?? null,
        ...(mutationId ? { p_mutation_id: mutationId } : {}),
      }
    } else if (item.action === 'update' && payload.rpc === 'reorder_tasks_occ') {
      rpcName = 'reorder_tasks_occ'
      rpcParams = {
        p_updates: Array.isArray(payload.p_updates) ? payload.p_updates : [],
      }
    } else if (item.action === 'update') {
      rpcName = 'update_task'
      rpcParams = {
        p_id: payload.p_id,
        p_expected_version: payload.p_expected_version ?? 1,
        p_patch: payload.p_patch ?? {},
        p_subtasks: payload.p_subtasks ?? null,
        p_tag_ids: payload.p_tag_ids ?? null,
        ...(mutationId ? { p_mutation_id: mutationId } : {}),
      }
    } else {
      throw Object.assign(new Error(`Unsupported offline action: ${item.action}`), { status: 400 })
    }

    let { data, error } = await client.rpc(rpcName, rpcParams)
    if (error && client.auth?.refreshSession) {
      const errObj = error as { code?: unknown; status?: unknown }
      if (errObj.code === '28000' || errObj.status === 401) {
        try {
          await client.auth.refreshSession()
          const retryRes = await client.rpc(rpcName, rpcParams)
          data = retryRes.data
          error = retryRes.error
        } catch {
          // Keep original error if session refresh fails
        }
      }
    }
    if (error) {
      throw error
    }
    if (rpcName === 'create_task' && data && typeof (data as { id?: unknown }).id === 'string') {
      return { createdId: (data as { id: string }).id }
    }
  }
}
