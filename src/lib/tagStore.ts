import { Tag, Task } from '@/types'

export interface TagStoreState {
  tags: Tag[]
  deletedTagIds: ReadonlySet<string>
  loading: boolean
  hasLoaded: boolean
  error: string | null
}

export interface TagStoreAdapter {
  fetchTags: () => Promise<{ data: Tag[] | null; error: unknown }>
  createTag: (name: string, color: string) => Promise<{ data: Tag | null; error: unknown }>
  updateTag: (id: string, updates: Partial<Tag>) => Promise<{ data: Tag | null; error: unknown }>
  deleteTag: (id: string) => Promise<{ error: unknown }>
  addTagToTask: (taskId: string, tagId: string) => Promise<{ error: unknown }>
  removeTagFromTask: (taskId: string, tagId: string) => Promise<{ error: unknown }>
  getTaskTags: (taskId: string) => Promise<{ data: Tag[] | null; error: unknown }>
}

export type TagStoreListener = (state: TagStoreState) => void

function sortTags(tags: Tag[]): Tag[] {
  return [...tags].sort((a, b) => a.name.localeCompare(b.name))
}

/**
 * Pure helper to upsert a tag without creating duplicates (used by create & realtime).
 */
export function upsertTagSorted(tags: Tag[], incoming: Tag): Tag[] {
  const exists = tags.some((t) => t.id === incoming.id)
  const next = exists
    ? tags.map((t) => (t.id === incoming.id ? incoming : t))
    : [...tags, incoming]
  return sortTags(next)
}

/**
 * Pure helper to reconcile an active Planner tag filter when tags change.
 */
export function reconcileFilterTag(
  activeTagId: string | null,
  tags: Tag[],
  loading: boolean,
  options?: { error?: string | null; hasLoaded?: boolean }
): string | null {
  if (!activeTagId || loading || options?.error || options?.hasLoaded === false) {
    return activeTagId
  }
  return tags.some((t) => t.id === activeTagId) ? activeTagId : null
}

/**
 * Pure helper to propagate a tag rename/recolor to existing Task.tags arrays.
 */
export function syncTasksWithTagUpdate(tasks: Task[], updatedTag: Tag): Task[] {
  return tasks.map((task) => {
    if (!task.tags || !task.tags.some((t) => t.id === updatedTag.id)) {
      return task
    }
    return {
      ...task,
      tags: task.tags.map((t) => (t.id === updatedTag.id ? updatedTag : t)),
    }
  })
}

/**
 * Pure helper to remove a deleted tag from existing Task.tags arrays.
 */
export function syncTasksWithTagDelete(tasks: Task[], deletedTagId: string): Task[] {
  return tasks.map((task) => {
    if (!task.tags || !task.tags.some((t) => t.id === deletedTagId)) {
      return task
    }
    return {
      ...task,
      tags: task.tags.filter((t) => t.id !== deletedTagId),
    }
  })
}

/**
 * Pure helper to sync Task.tags against the tag store without stripping newly attached tags
 * whose tags INSERT realtime event has not arrived yet. Only tags confirmed deleted are removed.
 */
export function syncTasksWithTags(
  tasks: Task[],
  tagMap: ReadonlyMap<string, Tag>,
  deletedTagIds?: ReadonlySet<string>
): Task[] {
  return tasks.map((task) => {
    if (!task.tags || task.tags.length === 0) return task
    const syncedTags = task.tags
      .map((t) => {
        const fromStore = tagMap.get(t.id)
        if (fromStore) return fromStore
        return deletedTagIds?.has(t.id) ? null : t
      })
      .filter((t): t is Tag => Boolean(t))
    return { ...task, tags: syncedTags }
  })
}

export function createTagStore(adapter: TagStoreAdapter) {
  let state: TagStoreState = {
    tags: [],
    deletedTagIds: new Set<string>(),
    loading: true,
    hasLoaded: false,
    error: null,
  }

  const listeners = new Set<TagStoreListener>()
  let fetchSeq = 0
  let storeEpoch = 0
  const inFlightCreates = new Set<string>()
  const inFlightUpdates = new Set<string>()
  const inFlightDeletes = new Set<string>()

  const notify = () => {
    for (const listener of listeners) {
      listener(state)
    }
  }

  const setState = (updater: (prev: TagStoreState) => TagStoreState) => {
    state = updater(state)
    notify()
  }

  const getState = (): TagStoreState => state

  const subscribe = (listener: TagStoreListener): (() => void) => {
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  }

  const reset = () => {
    fetchSeq += 1
    storeEpoch += 1
    inFlightCreates.clear()
    inFlightUpdates.clear()
    inFlightDeletes.clear()
    state = { tags: [], deletedTagIds: new Set<string>(), loading: false, hasLoaded: false, error: null }
    notify()
  }

  const fetchTags = async () => {
    const reqSeq = ++fetchSeq
    const opEpoch = storeEpoch
    const idsPresentAtFetchStart = new Set(state.tags.map((t) => t.id))
    setState((prev) => ({ ...prev, loading: true, error: null }))
    try {
      const { data, error } = await adapter.fetchTags()
      if (reqSeq !== fetchSeq || opEpoch !== storeEpoch) return
      if (error) throw error
      const nextTags = sortTags(data || [])
      const nextIds = new Set(nextTags.map((t) => t.id))
      setState((prev) => {
        const nextDeleted = new Set(prev.deletedTagIds)
        const preservedConcurrent: Tag[] = []
        for (const prevTag of prev.tags) {
          if (!nextIds.has(prevTag.id)) {
            if (idsPresentAtFetchStart.has(prevTag.id)) {
              nextDeleted.add(prevTag.id)
            } else if (!nextDeleted.has(prevTag.id)) {
              preservedConcurrent.push(prevTag)
            }
          }
        }
        for (const id of nextIds) {
          nextDeleted.delete(id)
        }
        return {
          tags: sortTags([...nextTags, ...preservedConcurrent]),
          deletedTagIds: nextDeleted,
          loading: false,
          hasLoaded: true,
          error: null,
        }
      })
    } catch (error: unknown) {
      if (reqSeq !== fetchSeq || opEpoch !== storeEpoch) return
      console.error('Error fetching tags:', error)
      setState((prev) => ({
        ...prev,
        loading: false,
        error: error instanceof Error ? error.message : 'Failed to load tags',
      }))
    }
  }

  const createTag = async (rawName: string, color: string) => {
    const name = rawName.trim()
    if (!name) {
      return { data: null, error: new Error('Tag name is required') }
    }
    const lockKey = name.toLowerCase()
    if (inFlightCreates.has(lockKey)) {
      return { data: null, error: new Error('Tag creation already in progress') }
    }
    inFlightCreates.add(lockKey)
    const opEpoch = storeEpoch

    try {
      const { data, error } = await adapter.createTag(name, color)
      if (error) throw error
      if (!data) throw new Error('Failed to create tag')
      if (opEpoch === storeEpoch) {
        setState((prev) => {
          const nextDeleted = new Set(prev.deletedTagIds)
          nextDeleted.delete(data.id)
          return {
            ...prev,
            tags: upsertTagSorted(prev.tags, data),
            deletedTagIds: nextDeleted,
            hasLoaded: true,
            error: null,
          }
        })
      }
      return { data, error: null }
    } catch (error: unknown) {
      console.error('Error creating tag:', error)
      return { data: null, error }
    } finally {
      inFlightCreates.delete(lockKey)
    }
  }

  const updateTag = async (id: string, updates: Partial<Tag>) => {
    if (updates.name !== undefined && !updates.name.trim()) {
      return { data: null, error: new Error('Tag name cannot be empty') }
    }
    if (inFlightUpdates.has(id)) {
      return { data: null, error: new Error('Tag update already in progress') }
    }
    inFlightUpdates.add(id)
    const opEpoch = storeEpoch

    const previousTag = state.tags.find((t) => t.id === id)
    if (previousTag) {
      const optimisticTag: Tag = {
        ...previousTag,
        ...(updates.name !== undefined ? { name: updates.name.trim() } : {}),
        ...(updates.color !== undefined ? { color: updates.color } : {}),
      }
      setState((prev) => ({
        ...prev,
        tags: upsertTagSorted(prev.tags, optimisticTag),
      }))
    }

    try {
      const { data, error } = await adapter.updateTag(id, {
        ...(updates.name !== undefined ? { name: updates.name.trim() } : {}),
        ...(updates.color !== undefined ? { color: updates.color } : {}),
      })
      if (error) throw error
      if (!data) throw new Error('Failed to update tag')
      if (opEpoch === storeEpoch) {
        setState((prev) => ({
          ...prev,
          tags: upsertTagSorted(prev.tags, data),
          error: null,
        }))
      }
      return { data, error: null }
    } catch (error: unknown) {
      console.error('Error updating tag:', error)
      if (previousTag && opEpoch === storeEpoch) {
        setState((prev) => {
          if (prev.deletedTagIds.has(id)) return prev
          return {
            ...prev,
            tags: upsertTagSorted(prev.tags, previousTag),
          }
        })
      }
      return { data: null, error }
    } finally {
      inFlightUpdates.delete(id)
    }
  }

  const deleteTag = async (id: string) => {
    if (inFlightDeletes.has(id)) {
      return { error: new Error('Tag deletion already in progress') }
    }
    inFlightDeletes.add(id)
    const opEpoch = storeEpoch

    const previousTag = state.tags.find((t) => t.id === id)
    setState((prev) => {
      const nextDeleted = new Set(prev.deletedTagIds)
      nextDeleted.add(id)
      return {
        ...prev,
        tags: prev.tags.filter((t) => t.id !== id),
        deletedTagIds: nextDeleted,
      }
    })

    try {
      const { error } = await adapter.deleteTag(id)
      if (error) throw error
      return { error: null }
    } catch (error: unknown) {
      console.error('Error deleting tag:', error)
      if (previousTag && opEpoch === storeEpoch) {
        setState((prev) => {
          const nextDeleted = new Set(prev.deletedTagIds)
          nextDeleted.delete(id)
          return {
            ...prev,
            tags: upsertTagSorted(prev.tags, previousTag),
            deletedTagIds: nextDeleted,
          }
        })
      }
      return { error }
    } finally {
      inFlightDeletes.delete(id)
    }
  }

  const addTagToTask = async (taskId: string, tagId: string) => {
    try {
      const { error } = await adapter.addTagToTask(taskId, tagId)
      if (error) throw error
      return { error: null }
    } catch (error: unknown) {
      console.error('Error adding tag to task:', error)
      return { error }
    }
  }

  const removeTagFromTask = async (taskId: string, tagId: string) => {
    try {
      const { error } = await adapter.removeTagFromTask(taskId, tagId)
      if (error) throw error
      return { error: null }
    } catch (error: unknown) {
      console.error('Error removing tag from task:', error)
      return { error }
    }
  }

  const getTaskTags = async (taskId: string): Promise<{ data: Tag[] | null; error: unknown }> => {
    try {
      const { data, error } = await adapter.getTaskTags(taskId)
      if (error) throw error
      return { data: data || [], error: null }
    } catch (error: unknown) {
      console.error('Error fetching task tags:', error)
      return { data: null, error }
    }
  }

  const applyRealtimeTag = (eventType: 'INSERT' | 'UPDATE' | 'DELETE', record: Partial<Tag>) => {
    if (eventType === 'DELETE' && record.id) {
      const deletedId = record.id
      setState((prev) => {
        const nextDeleted = new Set(prev.deletedTagIds)
        nextDeleted.add(deletedId)
        return {
          ...prev,
          tags: prev.tags.filter((t) => t.id !== deletedId),
          deletedTagIds: nextDeleted,
        }
      })
      return
    }
    if ((eventType === 'INSERT' || eventType === 'UPDATE') && record.id && record.name && record.color) {
      if (inFlightDeletes.has(record.id)) return
      setState((prev) => {
        const nextDeleted = new Set(prev.deletedTagIds)
        nextDeleted.delete(record.id!)
        return {
          ...prev,
          tags: upsertTagSorted(prev.tags, record as Tag),
          deletedTagIds: nextDeleted,
        }
      })
    }
  }

  return {
    getState,
    subscribe,
    reset,
    fetchTags,
    createTag,
    updateTag,
    deleteTag,
    addTagToTask,
    removeTagFromTask,
    getTaskTags,
    applyRealtimeTag,
  }
}
