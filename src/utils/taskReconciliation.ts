import type { Task, Subtask, Tag } from '@/types'
import type { OfflineQueueItem } from '@/hooks/useOfflineQueue'
import { detachSubtreeFromList } from '@/utils/taskSlices'

export interface InFlightTaskOps {
  deletes?: ReadonlySet<string>
  toggles?: ReadonlyMap<string, { completed: boolean }>
  updates?: ReadonlyMap<string, Partial<Task>>
}

/**
 * Purely projects pending (non-failed) offline queue mutations and in-flight
 * online mutations onto an authoritative server snapshot without maintaining
 * a duplicate task store.
 */
export function reconcileTasksWithPending(
  snapshotTasks: readonly Task[],
  pendingQueue: readonly OfflineQueueItem[],
  inFlightOps: InFlightTaskOps,
  existingTasks: readonly Task[],
  isInScope: (task: Task) => boolean
): Task[] {
  const activeQueue = pendingQueue.filter((item) => item.status !== 'failed')
  const hasInFlight =
    (inFlightOps.deletes?.size ?? 0) > 0 ||
    (inFlightOps.toggles?.size ?? 0) > 0 ||
    (inFlightOps.updates?.size ?? 0) > 0

  if (activeQueue.length === 0 && !hasInFlight) {
    return snapshotTasks as Task[]
  }

  const byId = new Map<string, Task>()
  for (const t of snapshotTasks) {
    byId.set(t.id, t)
  }
  const existingById = new Map<string, Task>()
  for (const t of existingTasks) {
    existingById.set(t.id, t)
  }

  for (const item of activeQueue) {
    const d = (item.data ?? {}) as Record<string, unknown>

    if (item.action === 'create') {
      const pTask = (d.p_task ?? d) as Record<string, unknown>
      const id = typeof pTask.id === 'string' ? pTask.id : null
      if (!id) continue
      const existing = byId.get(id) ?? existingById.get(id)
      const pSubtasks = Array.isArray(d.p_subtasks)
        ? (d.p_subtasks as Array<{ title: string; completed: boolean; order_index: number }>)
        : []
      const nowIso = new Date(item.timestamp || Date.now()).toISOString()
      const subtasks: Subtask[] =
        existing?.subtasks ??
        pSubtasks.map((st, idx) => ({
          id: `temp-subtask-${id}-${idx}`,
          task_id: id,
          title: st.title,
          completed: st.completed,
          order_index: st.order_index,
          created_at: nowIso,
        }))
      const tagIds = Array.isArray(d.p_tag_ids) ? (d.p_tag_ids as string[]) : []
      const tags: Tag[] =
        existing?.tags ??
        tagIds.map((tid) => ({ id: tid, user_id: String(pTask.user_id ?? ''), name: '', color: '#64748b', created_at: nowIso }))

      const createdTask: Task = {
        ...(pTask as unknown as Task),
        id,
        version: typeof pTask.version === 'number' ? pTask.version : 1,
        created_at: typeof pTask.created_at === 'string' ? pTask.created_at : nowIso,
        subtasks,
        tags,
      }
      if (isInScope(createdTask)) {
        byId.set(id, createdTask)
      }
      continue
    }

    if (item.action === 'delete') {
      const id = typeof d.p_id === 'string' ? d.p_id : null
      if (!id) continue
      byId.delete(id)
      const detached = detachSubtreeFromList(Array.from(byId.values()), id)
      byId.clear()
      for (const t of detached) byId.set(t.id, t)
      continue
    }

    if (item.action === 'update' && d.rpc === 'toggle_task_complete') {
      const id = typeof d.p_id === 'string' ? d.p_id : null
      if (!id) continue
      const target = byId.get(id) ?? existingById.get(id)
      if (target) {
        const updated: Task = { ...target, completed: Boolean(d.p_completed) }
        if (isInScope(updated)) byId.set(id, updated)
        else byId.delete(id)
      }
      const nextTask = d.p_next_task as Record<string, unknown> | null | undefined
      if (d.p_completed && nextTask && typeof nextTask.date === 'string') {
        const provId = `offline-next-${id}-${nextTask.date}`
        const alreadySpawned = Array.from(byId.values()).some(
          (t) =>
            (t.recurrence_parent_id === id || (target?.recurrence_parent_id && t.recurrence_parent_id === target.recurrence_parent_id)) &&
            t.date === nextTask.date
        )
        if (!alreadySpawned) {
          const provTask: Task = {
            ...(nextTask as unknown as Task),
            id: provId,
            user_id: target?.user_id ?? '',
            completed: false,
            created_at: new Date(item.timestamp || Date.now()).toISOString(),
            version: 1,
          }
          if (isInScope(provTask)) byId.set(provId, provTask)
        }
      } else if (!d.p_completed) {
        for (const key of Array.from(byId.keys())) {
          if (key.startsWith(`offline-next-${id}-`)) byId.delete(key)
        }
      }
      continue
    }

    if (item.action === 'update' && d.rpc === 'reorder_tasks_occ') {
      const updates = Array.isArray(d.p_updates) ? (d.p_updates as Array<Record<string, unknown>>) : []
      for (const u of updates) {
        const id = typeof u.id === 'string' ? u.id : null
        if (!id) continue
        const target = byId.get(id) ?? existingById.get(id)
        if (!target) continue
        const updated: Task = {
          ...target,
          ...(typeof u.order_index === 'number' ? { order_index: u.order_index } : {}),
          ...(typeof u.date === 'string' ? { date: u.date } : {}),
          ...('reminder_time' in u ? { reminder_time: u.reminder_time as string | null } : {}),
        }
        if (isInScope(updated)) byId.set(id, updated)
        else byId.delete(id)
      }
      continue
    }

    if (item.action === 'update') {
      const id = typeof d.p_id === 'string' ? d.p_id : null
      if (!id) continue
      const target = byId.get(id) ?? existingById.get(id)
      if (!target) continue
      const patch = (d.p_patch ?? {}) as Partial<Task>
      const updated: Task = { ...target, ...patch }
      if (isInScope(updated)) byId.set(id, updated)
      else byId.delete(id)
      if (patch.recurrence === null || patch.recurrence === 'none') {
        const detached = detachSubtreeFromList(Array.from(byId.values()), id)
        byId.clear()
        for (const t of detached) byId.set(t.id, t)
      }
    }
  }

  if (inFlightOps.deletes && inFlightOps.deletes.size > 0) {
    for (const delId of inFlightOps.deletes) {
      byId.delete(delId)
    }
  }
  if (inFlightOps.updates && inFlightOps.updates.size > 0) {
    for (const [id, patch] of inFlightOps.updates.entries()) {
      const target = byId.get(id)
      if (target) {
        const updated = { ...target, ...patch }
        if (isInScope(updated)) byId.set(id, updated)
        else byId.delete(id)
      }
    }
  }
  if (inFlightOps.toggles && inFlightOps.toggles.size > 0) {
    for (const [id, toggle] of inFlightOps.toggles.entries()) {
      const target = byId.get(id)
      if (target) {
        byId.set(id, { ...target, completed: toggle.completed })
      }
    }
  }

  return Array.from(byId.values())
}
