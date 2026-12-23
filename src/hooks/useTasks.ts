import { useState, useEffect, useCallback, useRef, type MutableRefObject } from 'react'
import { supabase, normalizeMutationError } from '@/lib/supabase'
import { reconcileTasksWithPending } from '@/utils/taskReconciliation'

function generateMutationId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `mut-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}
import { useAuth } from '@/hooks/useAuth'
import { DEMO_USER_ID, isDemoModeAllowed, loadDemoTasks, saveDemoTasks } from '@/lib/demoMode'
import { DateRange } from '@/utils/calendarGrid'
import { Task, Tag, Subtask } from '@/types'
import { startOfWeek, endOfWeek, format } from 'date-fns'
import { applyRealtimeEvent } from '@/lib/realtimeTasks'
import {
  parseOutboxSyncState,
  processOutboxSyncState,
  loadOutboxCursor,
  saveOutboxCursor,
} from '@/lib/outboxRecovery'
import { calculateNextDate, calculateNextReminderTime } from '@/utils/recurrence'
import {
  attachAbortSignal,
  buildSearchIlikePattern,
  buildTaskTextSearchOrFilter,
  chunkArray,
  detachSubtreeFromList,
  matchesSearchQuery,
  sortSubtasks,
  upsertTaskInList,
} from '@/utils/taskSlices'
import {
  applyReorderRollback,
  createRollbackMap,
  reorderColumnTasks,
  sortTasks,
} from '@/utils/dndUtils'
import type { OfflineQueueItem } from '@/hooks/useOfflineQueue'

export type { DateRange }

export interface TaskSliceSyncOptions {
  extraTasksRef?: MutableRefObject<Task[]>
  onSliceTaskPatch?: (id: string, patch: Partial<Task>) => void
  onSliceTaskUpsert?: (task: Task, options?: { allowLowerVersion?: boolean }) => void
  onSliceTaskIdReplace?: (oldId: string, newTask: Task) => void
  onSliceTaskRemove?: (id: string) => void
  onSliceTombstoneClear?: (ids?: string[]) => void
  onSliceRefetch?: () => void
  onSliceSubtreeDetach?: (rootId: string) => void
  pendingQueueRef?: React.MutableRefObject<OfflineQueueItem[]>
}

const TASKS_PAGE_SIZE = 500
const MAX_SEARCH_PAGES = 10
const RELATED_ID_CHUNK_SIZE = 50
const MAX_REORDER_BATCH = 100

type RawTaskRow = Task & {
  task_tags?: Array<{ tags?: Tag | null }>
}

function hydrateTaskRow(row: RawTaskRow): Task {
  const { task_tags, ...rest } = row
  const tags = Array.isArray(task_tags)
    ? task_tags.map((tt) => tt.tags).filter((tag): tag is Tag => Boolean(tag))
    : row.tags
  return {
    ...rest,
    tags,
    subtasks: sortSubtasks(row.subtasks),
  }
}

export function useTasks(
  dateOrRange: Date | DateRange,
  searchQuery?: string,
  onError?: (message: string) => void,
  onInfo?: (message: string) => void,
  onQueueOffline?: (item: Omit<OfflineQueueItem, 'id' | 'timestamp'>) => void,
  sliceOptions?: TaskSliceSyncOptions
) {
  const { user } = useAuth()
  const userId = user?.id ?? null
  const [tasks, setTasksState] = useState<Task[]>([])
  const [loading, setLoading] = useState(true)
  const [hasInitialized, setHasInitialized] = useState(false)
  const [fetchError, setFetchError] = useState<string | null>(null)
  const [searchTruncated, setSearchTruncated] = useState(false)
  const [rangeTruncated, setRangeTruncated] = useState(false)
  const updateTaskSeqRef = useRef<Map<string, number>>(new Map())
  const [realtimeTick, setRealtimeTick] = useState(0)

  const tasksRef = useRef<Task[]>([])
  const sliceOptionsRef = useRef<TaskSliceSyncOptions | undefined>(sliceOptions)
  sliceOptionsRef.current = sliceOptions

  const setTasks = useCallback((action: Task[] | ((prev: Task[]) => Task[])) => {
    const next = typeof action === 'function' ? action(tasksRef.current) : action
    tasksRef.current = next
    setTasksState(next)
  }, [])

  const findKnownTask = useCallback((id: string): { task: Task | undefined; inPrimary: boolean } => {
    const primary = tasksRef.current.find((t) => t.id === id)
    if (primary) return { task: primary, inPrimary: true }
    const extra = sliceOptionsRef.current?.extraTasksRef?.current.find((t) => t.id === id)
    return { task: extra, inPrimary: false }
  }, [])

  const isTaskInPrimaryScope = useCallback((task: Task): boolean => {
    const q = searchQueryRef.current?.trim()
    if (q) return matchesSearchQuery(task, q)
    return task.date >= startDateRef.current && task.date <= endDateRef.current
  }, [])

  const startDate = dateOrRange instanceof Date
    ? format(startOfWeek(dateOrRange, { weekStartsOn: 1 }), 'yyyy-MM-dd')
    : dateOrRange.startDate
  const endDate = dateOrRange instanceof Date
    ? format(endOfWeek(dateOrRange, { weekStartsOn: 1 }), 'yyyy-MM-dd')
    : dateOrRange.endDate

  const startDateRef = useRef(startDate)
  startDateRef.current = startDate

  const endDateRef = useRef(endDate)
  endDateRef.current = endDate

  const searchQueryRef = useRef(searchQuery)
  searchQueryRef.current = searchQuery

  const reorderOpCount = useRef(0)
  const inFlightReordersRef = useRef(0)
  const needsReorderSyncRef = useRef(false)
  const fetchSeqRef = useRef(0)
  const foregroundFetchSeqRef = useRef(0)
  const viewScopeGeneration = useRef(0)
  const prevUserIdRef = useRef(userId)
  const userIdRef = useRef(userId)
  userIdRef.current = userId
  const lastOutboxSeqRef = useRef(loadOutboxCursor(userId))
  const outboxInFlightRef = useRef(false)
  const outboxPendingRef = useRef(false)
  const outboxOpIdRef = useRef(0)
  const channelInstanceRef = useRef(0)
  const hasLoadedSnapshotRef = useRef(false)
  const hasFetchErrorRef = useRef(false)
  const onErrorRef = useRef(onError)
  onErrorRef.current = onError
  const onInfoRef = useRef(onInfo)
  onInfoRef.current = onInfo
  const onQueueOfflineRef = useRef(onQueueOffline)
  onQueueOfflineRef.current = onQueueOffline

  useEffect(() => {
    viewScopeGeneration.current += 1
    if (prevUserIdRef.current !== userId) {
      prevUserIdRef.current = userId
      foregroundFetchSeqRef.current += 1
      outboxOpIdRef.current += 1
      lastOutboxSeqRef.current = loadOutboxCursor(userId)
      outboxInFlightRef.current = false
      outboxPendingRef.current = false
      hasLoadedSnapshotRef.current = false
      hasFetchErrorRef.current = false
      inFlightReordersRef.current = 0
      needsReorderSyncRef.current = false
      updateTaskSeqRef.current.clear()
      inFlightToggles.current.clear()
      inFlightDeletes.current.clear()
      inFlightTags.current.clear()
      inFlightSubtasks.current.clear()
      taskMutationQueueRef.current.clear()
      inFlightUpdatesRef.current.clear()
      inFlightTogglePatchesRef.current.clear()
      setHasInitialized(!userId)
      setLoading(Boolean(userId))
      setFetchError(null)
      setSearchTruncated(false)
      setRangeTruncated(false)
      setTasks([])
    }
  }, [userId, startDate, endDate, searchQuery, setTasks, isTaskInPrimaryScope])

  const fetchTasks = useCallback(async (options?: { abortSignal?: AbortSignal; background?: boolean }): Promise<{ success: boolean; truncated?: boolean; error?: unknown }> => {
    const fetchOpId = reorderOpCount.current
    const fetchScopeGen = viewScopeGeneration.current
    const opUserId = userId
    const seq = ++fetchSeqRef.current
    const fgSeq = options?.background ? null : ++foregroundFetchSeqRef.current
    const isStale = () =>
      Boolean(options?.abortSignal?.aborted) ||
      prevUserIdRef.current !== opUserId ||
      viewScopeGeneration.current !== fetchScopeGen ||
      fetchSeqRef.current !== seq

    try {
      if (!options?.background) setLoading(true)

      if (!userId) {
        setTasks([])
        setFetchError(null)
        setSearchTruncated(false)
        setRangeTruncated(false)
        hasLoadedSnapshotRef.current = true
        hasFetchErrorRef.current = false
        setHasInitialized(true)
        return { success: true }
      }

      if (userId === DEMO_USER_ID && isDemoModeAllowed()) {
        const allDemo = loadDemoTasks()
        const q = searchQuery?.trim()
        const filtered = q
          ? allDemo.filter((t) => matchesSearchQuery(t, q))
          : allDemo.filter(
              (t) => t.date >= startDate && t.date <= endDate
            )
        setTasks(sortTasks(filtered))
        setFetchError(null)
        setSearchTruncated(false)
        setRangeTruncated(false)
        hasLoadedSnapshotRef.current = true
        hasFetchErrorRef.current = false
        setHasInitialized(true)
        return { success: true }
      }

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setHasInitialized(true)
        return { success: false, error: new Error('Offline') }
      }

      const trimmedSearch = searchQuery?.trim()

      if (trimmedSearch) {
        const ilikePattern = buildSearchIlikePattern(trimmedSearch)
        const textFilter = buildTaskTextSearchOrFilter(trimmedSearch)
        let truncated = false

        const fetchMatchingSubtaskTaskIds = async (): Promise<Set<string>> => {
          const ids = new Set<string>()
          for (let page = 0; page < MAX_SEARCH_PAGES; page++) {
            const from = page * TASKS_PAGE_SIZE
            const to = from + TASKS_PAGE_SIZE - 1
            const q = attachAbortSignal(
              supabase
                .from('subtasks')
                .select('task_id')
                .eq('user_id', userId)
                .ilike('title', ilikePattern)
                .order('task_id', { ascending: true })
                .order('id', { ascending: true })
                .range(from, to),
              options?.abortSignal
            )
            const { data, error } = await q
            if (error) throw error
            if (isStale()) return ids
            const rows = (data as Array<{ task_id?: string | null }> | null) || []
            for (const row of rows) {
              if (row.task_id) ids.add(row.task_id)
            }
            if (rows.length < TASKS_PAGE_SIZE) break
            if (page === MAX_SEARCH_PAGES - 1) truncated = true
          }
          return ids
        }

        const fetchMatchingTagTaskIds = async (): Promise<Set<string>> => {
          const tagIds: string[] = []
          for (let page = 0; page < MAX_SEARCH_PAGES; page++) {
            const from = page * TASKS_PAGE_SIZE
            const to = from + TASKS_PAGE_SIZE - 1
            const tagQuery = attachAbortSignal(
              supabase
                .from('tags')
                .select('id')
                .eq('user_id', userId)
                .ilike('name', ilikePattern)
                .order('id', { ascending: true })
                .range(from, to),
              options?.abortSignal
            )
            const { data, error } = await tagQuery
            if (error) throw error
            if (isStale()) return new Set()
            const tagRows = (data as Array<{ id?: string | null }> | null) || []
            for (const row of tagRows) {
              if (row.id) tagIds.push(row.id)
            }
            if (tagRows.length < TASKS_PAGE_SIZE) break
            if (page === MAX_SEARCH_PAGES - 1) truncated = true
          }

          const taskIds = new Set<string>()
          if (tagIds.length === 0) return taskIds

          const tagChunks = chunkArray(tagIds, RELATED_ID_CHUNK_SIZE)
          for (const tagChunk of tagChunks) {
            for (let page = 0; page < MAX_SEARCH_PAGES; page++) {
              const from = page * TASKS_PAGE_SIZE
              const to = from + TASKS_PAGE_SIZE - 1
              const taskTagsQuery = attachAbortSignal(
                supabase
                  .from('task_tags')
                  .select('task_id')
                  .in('tag_id', tagChunk)
                  .order('task_id', { ascending: true })
                  .order('tag_id', { ascending: true })
                  .range(from, to),
                options?.abortSignal
              )
              const { data, error } = await taskTagsQuery
              if (error) throw error
              if (isStale()) return taskIds
              const ttRows = (data as Array<{ task_id?: string | null }> | null) || []
              for (const row of ttRows) {
                if (row.task_id) taskIds.add(row.task_id)
              }
              if (ttRows.length < TASKS_PAGE_SIZE) break
              if (page === MAX_SEARCH_PAGES - 1) truncated = true
            }
          }
          return taskIds
        }

        const fetchTextMatchedTasks = async (): Promise<Map<string, RawTaskRow>> => {
          const rowsById = new Map<string, RawTaskRow>()
          for (let page = 0; page < MAX_SEARCH_PAGES; page++) {
            const from = page * TASKS_PAGE_SIZE
            const to = from + TASKS_PAGE_SIZE - 1
            const q = attachAbortSignal(
              supabase
                .from('tasks')
                .select(`
                  *,
                  task_tags(tag_id, tags(*)),
                  subtasks(*)
                `)
                .eq('user_id', userId)
                .or(textFilter)
                .order('order_index', { ascending: true })
                .order('created_at', { ascending: true })
                .order('id', { ascending: true })
                .range(from, to),
              options?.abortSignal
            )
            const { data, error } = await q
            if (error) throw error
            if (isStale()) return rowsById
            const batch = (data as RawTaskRow[] | null) || []
            for (const row of batch) {
              rowsById.set(row.id, row)
            }
            if (batch.length < TASKS_PAGE_SIZE) break
            if (page === MAX_SEARCH_PAGES - 1) truncated = true
          }
          return rowsById
        }

        const [subtaskTaskIds, tagTaskIds, mergedById] = await Promise.all([
          fetchMatchingSubtaskTaskIds(),
          fetchMatchingTagTaskIds(),
          fetchTextMatchedTasks(),
        ])

        if (isStale()) {
          return { success: false, error: new Error('Aborted or superseded search') }
        }

        const missingRelatedIds = Array.from(new Set([...subtaskTaskIds, ...tagTaskIds])).filter(
          (id) => !mergedById.has(id)
        )

        if (missingRelatedIds.length > 0) {
          const idChunks = chunkArray(missingRelatedIds, RELATED_ID_CHUNK_SIZE)
          for (let i = 0; i < idChunks.length; i += 4) {
            const batchChunks = idChunks.slice(i, i + 4)
            const batchResults = await Promise.all(
              batchChunks.map(async (chunk) => {
                const chunkQuery = attachAbortSignal(
                  supabase
                    .from('tasks')
                    .select(`
                      *,
                      task_tags(tag_id, tags(*)),
                      subtasks(*)
                    `)
                    .eq('user_id', userId)
                    .in('id', chunk),
                  options?.abortSignal
                )
                const { data, error } = await chunkQuery
                if (error) throw error
                return (data as RawTaskRow[] | null) || []
              })
            )
            if (isStale()) {
              return { success: false, error: new Error('Aborted or superseded search') }
            }
            for (const chunkRows of batchResults) {
              for (const row of chunkRows) {
                mergedById.set(row.id, row)
              }
            }
          }
        }

        if (reorderOpCount.current !== fetchOpId) {
          return { success: false, error: new Error('Stale fetch superseded by reorder') }
        }

        const hydrated = sortTasks(Array.from(mergedById.values()).map(hydrateTaskRow))
        const reconciledSearch = sortTasks(
          reconcileTasksWithPending(
            hydrated,
            sliceOptionsRef.current?.pendingQueueRef?.current ?? [],
            {
              deletes: inFlightDeletes.current,
              toggles: inFlightTogglePatchesRef.current,
              updates: inFlightUpdatesRef.current,
            },
            tasksRef.current,
            isTaskInPrimaryScope
          )
        )
        setTasks(reconciledSearch)
        setFetchError(null)
        setSearchTruncated(truncated)
        setRangeTruncated(false)
        hasLoadedSnapshotRef.current = true
        hasFetchErrorRef.current = false
        setHasInitialized(true)
        return { success: true }
      }

      const rangeRows: RawTaskRow[] = []
      let rangeTruncatedFlag = false
      for (let page = 0; page < MAX_SEARCH_PAGES; page++) {
        const from = page * TASKS_PAGE_SIZE
        const to = from + TASKS_PAGE_SIZE - 1
        const rangeQuery = attachAbortSignal(
          supabase
            .from('tasks')
            .select(`
              *,
              task_tags(tag_id, tags(*)),
              subtasks(*)
            `)
            .eq('user_id', userId)
            .gte('date', startDate)
            .lte('date', endDate)
            .order('order_index', { ascending: true })
            .order('created_at', { ascending: true })
            .order('id', { ascending: true })
            .range(from, to),
          options?.abortSignal
        )
        const { data, error } = await rangeQuery
        if (isStale()) {
          return { success: false, error: new Error('Aborted or superseded range fetch') }
        }
        if (error) {
          console.error('Supabase query error:', { message: error.message, code: (error as { code?: string }).code })
          throw error
        }
        const batch = (data as RawTaskRow[] | null) || []
        rangeRows.push(...batch)
        if (batch.length < TASKS_PAGE_SIZE) break
        if (page === MAX_SEARCH_PAGES - 1) {
          rangeTruncatedFlag = true
        }
      }

      // Guard: If a reorder started while this fetch was in flight, do not overwrite optimistic state
      if (reorderOpCount.current !== fetchOpId) {
        return { success: false, error: new Error('Stale fetch superseded by reorder') }
      }

      const tasksWithRelations = sortTasks(rangeRows.map(hydrateTaskRow))
      const reconciledRange = sortTasks(
        reconcileTasksWithPending(
          tasksWithRelations,
          sliceOptionsRef.current?.pendingQueueRef?.current ?? [],
          {
            deletes: inFlightDeletes.current,
            toggles: inFlightTogglePatchesRef.current,
            updates: inFlightUpdatesRef.current,
          },
          tasksRef.current,
          isTaskInPrimaryScope
        )
      )
      setTasks(reconciledRange)
      setFetchError(null)
      setSearchTruncated(false)
      setRangeTruncated(rangeTruncatedFlag)
      hasLoadedSnapshotRef.current = true
      hasFetchErrorRef.current = false
      setHasInitialized(true)
      return { success: true, truncated: rangeTruncatedFlag }
    } catch (error) {
      if (isStale()) {
        return { success: false, error }
      }
      console.error('Error fetching tasks:', error instanceof Error ? error.message : 'Unknown error')
      hasFetchErrorRef.current = true
      setHasInitialized(true)
      setFetchError('Failed to load tasks. Please try again.')
      onErrorRef.current?.('Failed to load tasks. Please refresh the page.')
      return { success: false, error }
    } finally {
      if (fgSeq !== null && foregroundFetchSeqRef.current === fgSeq && !options?.abortSignal?.aborted && prevUserIdRef.current === opUserId) {
        setLoading(false)
      }
    }
  }, [userId, startDate, endDate, searchQuery, setTasks, isTaskInPrimaryScope])

  const fetchTasksRef = useRef(fetchTasks)
  fetchTasksRef.current = fetchTasks

  const inFlightTags = useRef<Map<string, boolean>>(new Map())
  const inFlightToggles = useRef<Set<string>>(new Set())
  const inFlightDeletes = useRef<Set<string>>(new Set())
  const taskMutationQueueRef = useRef<Map<string, Promise<unknown>>>(new Map())
  const inFlightUpdatesRef = useRef<Map<string, Partial<Task>>>(new Map())
  const inFlightTogglePatchesRef = useRef<Map<string, { completed: boolean }>>(new Map())

  const enqueueTaskMutation = useCallback(<T,>(taskId: string, fn: () => Promise<T>): Promise<T> => {
    const prev = taskMutationQueueRef.current.get(taskId) ?? Promise.resolve()
    const next = prev.then(fn, fn)
    const settled = next.then(
      () => undefined,
      () => undefined
    )
    taskMutationQueueRef.current.set(taskId, settled)
    void settled.then(() => {
      if (taskMutationQueueRef.current.get(taskId) === settled) {
        taskMutationQueueRef.current.delete(taskId)
      }
    })
    return next
  }, [])

  const fetchTaskTags = useCallback(async (taskId: string) => {
    const opUserId = prevUserIdRef.current
    if (!opUserId || inFlightDeletes.current.has(taskId)) return
    if (inFlightTags.current.has(taskId)) {
      inFlightTags.current.set(taskId, true)
      return
    }
    inFlightTags.current.set(taskId, false)

    try {
      const { data, error } = await supabase
        .from('task_tags')
        .select('tag_id, tags(*)')
        .eq('task_id', taskId)

      if (prevUserIdRef.current !== opUserId || inFlightDeletes.current.has(taskId)) return
      if (!error && data) {
        const tags = data.map(tt => tt.tags as unknown as Tag).filter(Boolean)
        setTasks(prev => prev.map(t => t.id === taskId ? { ...t, tags } : t))
        sliceOptionsRef.current?.onSliceTaskPatch?.(taskId, { tags })
      }
    } catch (e) {
      console.error('Failed to fetch tags for task', taskId, e)
    } finally {
      const shouldRerun = inFlightTags.current.get(taskId)
      inFlightTags.current.delete(taskId)
      if (shouldRerun && prevUserIdRef.current === opUserId) {
        void fetchTaskTags(taskId)
      }
    }
  }, [setTasks])

  const inFlightSubtasks = useRef<Map<string, boolean>>(new Map())

  const fetchTaskSubtasks = useCallback(async (taskId: string) => {
    const opUserId = prevUserIdRef.current
    if (!opUserId || inFlightDeletes.current.has(taskId)) return
    if (inFlightSubtasks.current.has(taskId)) {
      // Mark that another fetch is needed once the active fetch completes
      inFlightSubtasks.current.set(taskId, true)
      return
    }
    inFlightSubtasks.current.set(taskId, false)

    try {
      const { data, error } = await supabase
        .from('subtasks')
        .select('*')
        .eq('task_id', taskId)
        .order('order_index', { ascending: true })

      if (prevUserIdRef.current !== opUserId || inFlightDeletes.current.has(taskId)) return
      if (!error && data) {
        const subtasks = sortSubtasks(data as unknown as Subtask[]) || []
        setTasks(prev => prev.map(t => t.id === taskId ? { ...t, subtasks } : t))
        sliceOptionsRef.current?.onSliceTaskPatch?.(taskId, { subtasks })
      }
    } catch (e) {
      console.error('Failed to fetch subtasks for task', taskId, e)
    } finally {
      const shouldRerun = inFlightSubtasks.current.get(taskId)
      inFlightSubtasks.current.delete(taskId)
      if (shouldRerun && prevUserIdRef.current === opUserId) {
        void fetchTaskSubtasks(taskId)
      }
    }
  }, [setTasks])

  // Effect 1: Fetch tasks when week or search parameters change
  useEffect(() => {
    const abortController = new AbortController()
    void fetchTasks({ abortSignal: abortController.signal })

    return () => {
      abortController.abort()
    }
  }, [fetchTasks])

  // Effect 2: Persistent Realtime subscription decoupled from week/search changes
  useEffect(() => {
    if (!userId || (userId === DEMO_USER_ID && isDemoModeAllowed())) {
      return
    }

    let channel: ReturnType<typeof supabase.channel> | undefined
    let isMounted = true
    let isSubscribing = false
    let hasSubscribedOnce = false
    const activeUserId = userId

    const isKnownTask = (taskId: string) =>
      tasksRef.current.some((t) => t.id === taskId) ||
      Boolean(sliceOptionsRef.current?.extraTasksRef?.current.some((t) => t.id === taskId))

    const runOutboxCatchUp = async (options?: { onlyOnSyncedOutbox?: boolean }) => {
      if (!activeUserId || !isMounted || prevUserIdRef.current !== activeUserId) {
        return
      }
      if (outboxInFlightRef.current) {
        outboxPendingRef.current = true
        return
      }
      outboxInFlightRef.current = true
      outboxPendingRef.current = false
      const opId = ++outboxOpIdRef.current

      const triggerSnapshotSync = async () => {
        const res = await fetchTasksRef.current({ background: true })
        if (!isMounted || prevUserIdRef.current !== activeUserId) return
        setRealtimeTick((t) => t + 1)
        return res
      }

      try {
        let cursor = lastOutboxSeqRef.current
        const maxPages = 10
        for (let page = 0; page < maxPages; page++) {
          const { data, error } = await supabase.rpc('get_outbox_sync_state', {
            p_after_seq: cursor,
            p_limit: 200,
          })
          if (error || !isMounted || prevUserIdRef.current !== activeUserId) {
            if (isMounted && prevUserIdRef.current === activeUserId && !options?.onlyOnSyncedOutbox) {
              await triggerSnapshotSync()
            }
            return
          }
          const parsed = parseOutboxSyncState(data)
          if (!parsed) {
            if (!options?.onlyOnSyncedOutbox) {
              await triggerSnapshotSync()
            }
            return
          }
          let syncedViaCallback = false
          const nextSeq = await processOutboxSyncState({
            state: parsed,
            lastSeq: cursor,
            onApplyEvents: async (events) => {
              const deletedIds = new Set<string>()
              const dirtyTaskVersions = new Map<string, number>()
              let hasSubtaskEvent = false

              for (const ev of events) {
                if (ev.entity_type === 'task') {
                  if (ev.event_type === 'task.deleted') {
                    deletedIds.add(ev.entity_id)
                    dirtyTaskVersions.delete(ev.entity_id)
                  } else {
                    const evVer = typeof ev.metadata?.version === 'number' ? ev.metadata.version : Infinity
                    const prevVer = dirtyTaskVersions.get(ev.entity_id) ?? 0
                    if (evVer > prevVer) dirtyTaskVersions.set(ev.entity_id, evVer)
                  }
                } else if (ev.entity_type === 'subtask') {
                  hasSubtaskEvent = true
                  const parentId = typeof ev.metadata?.task_id === 'string' ? ev.metadata.task_id : null
                  if (parentId && !deletedIds.has(parentId)) {
                    dirtyTaskVersions.set(parentId, Infinity)
                  }
                }
              }

              if (deletedIds.size > 0) {
                setTasks((prev) => {
                  const next = prev.filter((t) => !deletedIds.has(t.id))
                  return next.length === prev.length ? prev : next
                })
                for (const delId of deletedIds) {
                  sliceOptionsRef.current?.onSliceTaskRemove?.(delId)
                }
              }

              const idsToFetch: string[] = []
              for (const [taskId, evVer] of dirtyTaskVersions.entries()) {
                if (inFlightDeletes.current.has(taskId)) continue
                const { task: known } = findKnownTask(taskId)
                if (!hasSubtaskEvent && known && typeof known.version === 'number' && known.version >= evVer) {
                  continue
                }
                idsToFetch.push(taskId)
              }

              if (idsToFetch.length > 50) {
                const res = await fetchTasksRef.current({ background: true })
                if (!res.success) throw res.error ?? new Error('Snapshot sync failed')
                sliceOptionsRef.current?.onSliceRefetch?.()
                syncedViaCallback = true
                return
              }

              if (idsToFetch.length > 0) {
                const { data: fetchedRows, error: fetchErr } = await supabase
                  .from('tasks')
                  .select('*, task_tags(tag_id, tags(*)), subtasks(*)')
                  .eq('user_id', activeUserId)
                  .in('id', idsToFetch)
                if (fetchErr) throw fetchErr
                if (!isMounted || prevUserIdRef.current !== activeUserId) return

                const normalizedRows = (fetchedRows || []).map((row) => {
                  const r = row as RawTaskRow
                  return {
                    ...r,
                    tags: r.task_tags?.map((tt) => tt.tags).filter((tag): tag is NonNullable<typeof tag> => Boolean(tag)) || [],
                    subtasks: (r.subtasks || []).slice().sort((a, b) => a.order_index - b.order_index),
                  } as Task
                })
                if (normalizedRows.length > 0) {
                  setTasks((prev) => {
                    let next = prev
                    for (const row of normalizedRows) {
                      if (isTaskInPrimaryScope(row)) {
                        next = upsertTaskInList(next, row)
                      } else if (next.some((t) => t.id === row.id)) {
                        next = next.filter((t) => t.id !== row.id)
                      }
                    }
                    return next === prev ? prev : sortTasks(next)
                  })
                  for (const row of normalizedRows) {
                    sliceOptionsRef.current?.onSliceTaskUpsert?.(row)
                  }
                }
              }
            },
            onSnapshotResync: async () => {
              const res = await fetchTasksRef.current({ background: true })
              if (!res.success) throw res.error ?? new Error('Snapshot resync failed')
              sliceOptionsRef.current?.onSliceRefetch?.()
              syncedViaCallback = true
            },
          })
          if (!isMounted || prevUserIdRef.current !== activeUserId) return
          cursor = nextSeq
          lastOutboxSeqRef.current = cursor
          saveOutboxCursor(activeUserId, cursor)
          if (syncedViaCallback && !sliceOptionsRef.current?.onSliceRefetch) {
            setRealtimeTick((t) => t + 1)
          }
          if (parsed.needs_snapshot_resync || parsed.events.length === 0 || cursor >= parsed.current_last_seq) {
            break
          }
        }
      } catch {
        if (isMounted && prevUserIdRef.current === activeUserId && !options?.onlyOnSyncedOutbox) {
          await fetchTasksRef.current({ background: true })
          sliceOptionsRef.current?.onSliceRefetch?.()
          if (isMounted && prevUserIdRef.current === activeUserId) {
            setRealtimeTick((t) => t + 1)
          }
        }
      } finally {
        if (outboxOpIdRef.current === opId) {
          outboxInFlightRef.current = false
          if (outboxPendingRef.current && isMounted && prevUserIdRef.current === activeUserId) {
            outboxPendingRef.current = false
            void runOutboxCatchUp()
          }
        }
      }
    }

    const setupSubscription = async () => {
      if (isSubscribing || channel || !isMounted) return
      isSubscribing = true
      try {
        const { data: { user } } = await supabase.auth.getUser()
        if (!user || user.id !== activeUserId || !isMounted || channel || prevUserIdRef.current !== activeUserId) {
          return
        }

        const handlePayload = (payload: unknown) => {
          if (!isMounted || prevUserIdRef.current !== activeUserId) return
          const typedPayload = payload as import('@/lib/realtimeTasks').RealtimePayload
          const eventRecordId =
            (typedPayload.eventType === 'DELETE'
              ? typedPayload.old?.id
              : typedPayload.new?.id) as string | undefined
          if (eventRecordId && inFlightDeletes.current.has(eventRecordId)) {
            return
          }

          const result = applyRealtimeEvent(
            tasksRef.current,
            typedPayload,
            searchQueryRef.current,
            startDateRef.current,
            endDateRef.current
          )

          const didTasksChange = result.tasks !== tasksRef.current
          if (didTasksChange) {
            setTasks(sortTasks(result.tasks))
          }
          if (didTasksChange || result.requireTagsForIds.length > 0) {
            setRealtimeTick((t) => t + 1)
          }

          for (const taskId of result.requireTagsForIds) {
            void fetchTaskTags(taskId)
            void fetchTaskSubtasks(taskId)
          }
        }

        const handleSubtaskPayload = (payload: {
          eventType: 'INSERT' | 'UPDATE' | 'DELETE'
          new: Record<string, unknown>
          old: Record<string, unknown>
        }) => {
          if (!isMounted || prevUserIdRef.current !== activeUserId) return
          const newTaskId = (payload.new as { task_id?: string })?.task_id
          const oldTaskId = (payload.old as { task_id?: string })?.task_id
          let targetTaskId = newTaskId || oldTaskId

          // Fallback for DELETE when old row only contains primary key under DEFAULT replica identity
          if (!targetTaskId && payload.eventType === 'DELETE' && payload.old?.id) {
            const deletedId = String(payload.old.id)
            const foundTask =
              tasksRef.current.find(t => t.subtasks?.some(st => st.id === deletedId)) ||
              sliceOptionsRef.current?.extraTasksRef?.current.find(t =>
                t.subtasks?.some(st => st.id === deletedId)
              )
            if (foundTask) {
              targetTaskId = foundTask.id
            } else {
              void (async () => {
                try {
                  const { data: evRows } = await supabase
                    .from('user_events')
                    .select('metadata')
                    .eq('user_id', activeUserId)
                    .eq('entity_type', 'subtask')
                    .eq('event_type', 'subtask.deleted')
                    .eq('entity_id', deletedId)
                    .order('seq', { ascending: false })
                    .limit(1)
                  if (!isMounted || prevUserIdRef.current !== activeUserId) return
                  const resolvedTaskId = (evRows?.[0]?.metadata as { task_id?: unknown } | undefined)?.task_id
                  if (typeof resolvedTaskId === 'string' && isKnownTask(resolvedTaskId)) {
                    void fetchTaskSubtasks(resolvedTaskId)
                  }
                } catch {
                  // Ignore lookup errors on unfiltered DELETE
                }
              })()
              return
            }
          }

          if (targetTaskId && isKnownTask(targetTaskId)) {
            void fetchTaskSubtasks(targetTaskId)
            setRealtimeTick((t) => t + 1)
          }
        }

        const createdChannel = supabase
          .channel(`tasks-changes-${user.id}-${++channelInstanceRef.current}`)
          .on(
            'postgres_changes',
            {
              event: 'INSERT',
              schema: 'public',
              table: 'tasks',
              filter: `user_id=eq.${user.id}`,
            },
            handlePayload
          )
          .on(
            'postgres_changes',
            {
              event: 'UPDATE',
              schema: 'public',
              table: 'tasks',
              filter: `user_id=eq.${user.id}`,
            },
            handlePayload
          )
          .on(
            'postgres_changes',
            {
              event: 'DELETE',
              schema: 'public',
              table: 'tasks',
            },
            handlePayload
          )
          .on(
            'postgres_changes',
            {
              event: 'INSERT',
              schema: 'public',
              table: 'subtasks',
              filter: `user_id=eq.${user.id}`,
            },
            handleSubtaskPayload
          )
          .on(
            'postgres_changes',
            {
              event: 'UPDATE',
              schema: 'public',
              table: 'subtasks',
              filter: `user_id=eq.${user.id}`,
            },
            handleSubtaskPayload
          )
          .on(
            'postgres_changes',
            {
              event: 'DELETE',
              schema: 'public',
              table: 'subtasks',
            },
            handleSubtaskPayload
          )

        if (!isMounted || prevUserIdRef.current !== activeUserId) {
          void supabase.removeChannel(createdChannel)
          return
        }

        channel = createdChannel
        channel.subscribe((status, err) => {
          if (!isMounted || prevUserIdRef.current !== activeUserId) return
          if (status === 'SUBSCRIBED') {
            const shouldRecover = hasSubscribedOnce || hasFetchErrorRef.current || !hasLoadedSnapshotRef.current
            void runOutboxCatchUp({ onlyOnSyncedOutbox: !shouldRecover })
            hasSubscribedOnce = true
          } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
            if (channel === createdChannel) {
              channel = undefined
              void supabase.removeChannel(createdChannel)
            }
            if (
              status !== 'CLOSED' &&
              (typeof navigator === 'undefined' || navigator.onLine)
            ) {
              console.error('Realtime tasks subscription error:', status, err)
              onErrorRef.current?.('Realtime connection error. Please refresh the page.')
            }
          }
        })
      } catch (err) {
        console.error('Failed to setup realtime subscription:', err)
      } finally {
        isSubscribing = false
      }
    }

    void setupSubscription()

    const handleReconnectSync = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
      if (typeof navigator !== 'undefined' && !navigator.onLine) return
      if (!channel) {
        void setupSubscription()
      }
      void runOutboxCatchUp()
    }

    window.addEventListener('online', handleReconnectSync)
    document.addEventListener('visibilitychange', handleReconnectSync)

    return () => {
      isMounted = false
      window.removeEventListener('online', handleReconnectSync)
      document.removeEventListener('visibilitychange', handleReconnectSync)
      if (channel) {
        const channelToRemove = channel
        channel = undefined
        void supabase.removeChannel(channelToRemove)
      }
    }
  }, [userId, setTasks, fetchTaskTags, fetchTaskSubtasks, findKnownTask, isTaskInPrimaryScope])

  const remapTaskId = useCallback((oldId: string, newTask: Task) => {
    setTasks((prev) => {
      const hasOld = prev.some((t) => t.id === oldId)
      const filtered = prev.filter((t) => t.id !== oldId && t.id !== newTask.id)
      if (!hasOld && !isTaskInPrimaryScope(newTask)) {
        return prev
      }
      return isTaskInPrimaryScope(newTask) ? sortTasks([...filtered, newTask]) : filtered
    })
    sliceOptionsRef.current?.onSliceTaskIdReplace?.(oldId, newTask)
  }, [isTaskInPrimaryScope, setTasks])

  const createTask = useCallback(async (
    task: Omit<Task, 'id' | 'user_id' | 'created_at'>,
    subtasks?: Array<{ title: string; completed: boolean; order_index: number }>,
    _tagIds?: string[],
    optimisticTags?: import('@/types').Tag[]
  ) => {
    const activeUserId = userIdRef.current
    if (activeUserId === DEMO_USER_ID && isDemoModeAllowed()) {
      const nowIso = new Date().toISOString()
      const newId = `demo-task-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
      const newTask: Task = {
        ...task,
        id: newId,
        user_id: DEMO_USER_ID,
        version: 1,
        created_at: nowIso,
        tags: optimisticTags || [],
        subtasks: (subtasks || []).map((st, idx) => ({
          id: `demo-sub-${newId}-${idx}`,
          task_id: newId,
          title: st.title,
          completed: st.completed,
          order_index: st.order_index,
          created_at: nowIso,
        })),
      }
      saveDemoTasks([...loadDemoTasks(), newTask])
      if (isTaskInPrimaryScope(newTask)) {
        setTasks((prev) => sortTasks([...prev, newTask]))
      }
      sliceOptionsRef.current?.onSliceTaskUpsert?.(newTask)
      return { data: newTask, error: null }
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine && onQueueOfflineRef.current && activeUserId) {
      const cleanTask = Object.fromEntries(
        Object.entries({ ...task, user_id: activeUserId }).filter(([, v]) => v !== undefined)
      )
      const tempId = typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `offline-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
      const nowIso = new Date().toISOString()
      const optimisticTask: Task = {
        id: tempId,
        user_id: activeUserId,
        title: (task.title ?? '').toString(),
        description: task.description,
        date: task.date ?? format(new Date(), 'yyyy-MM-dd'),
        completed: task.completed ?? false,
        order_index: task.order_index ?? 0,
        priority: task.priority ?? null,
        recurrence: task.recurrence ?? null,
        reminder_time: task.reminder_time ?? null,
        reminder_enabled: task.reminder_enabled ?? false,
        version: 1,
        created_at: nowIso,
        subtasks: (subtasks || []).map((st, idx) => ({
          id: `temp-subtask-${tempId}-${idx}`,
          task_id: tempId,
          user_id: activeUserId,
          title: st.title || '',
          completed: st.completed ?? false,
          order_index: st.order_index ?? idx,
          created_at: nowIso,
          updated_at: nowIso,
        })),
        tags: optimisticTags || [],
      }
      if (isTaskInPrimaryScope(optimisticTask)) {
        setTasks((prev) => sortTasks([...prev, optimisticTask]))
      }
      sliceOptionsRef.current?.onSliceTaskUpsert?.(optimisticTask)
      const mutationId = generateMutationId()
      onQueueOfflineRef.current({
        action: 'create',
        table: 'tasks',
        data: {
          p_task: { ...cleanTask, id: tempId },
          p_subtasks: subtasks || [],
          p_tag_ids: _tagIds || [],
          p_mutation_id: mutationId,
        },
      })
      return { data: optimisticTask, error: null }
    }

    const opUserId = prevUserIdRef.current
    const mutationId = generateMutationId()
    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user || prevUserIdRef.current !== opUserId || user.id !== opUserId) {
        return { error: 'Not authenticated' }
      }

      // Clean task object - remove undefined values
      const cleanTask = Object.fromEntries(
        Object.entries({ ...task, user_id: user.id }).filter(([, v]) => v !== undefined)
      )

      const { data, error } = await supabase.rpc('create_task', {
        p_task: cleanTask,
        p_subtasks: subtasks || [],
        p_tag_ids: _tagIds || [],
        p_mutation_id: mutationId,
      })

      if (prevUserIdRef.current !== opUserId) {
        return { data: null, error: new Error('Account switched') }
      }

      if (error) {
        if (normalizeMutationError(error).kind === 'network' && onQueueOfflineRef.current) {
          const tempId = `temp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
          const nowIso = new Date().toISOString()
          const optimisticTask: Task = {
            ...(cleanTask as unknown as Task),
            id: tempId,
            user_id: user.id,
            created_at: nowIso,
            version: 1,
            subtasks: (subtasks || []).map((st, idx) => ({
              id: `temp-subtask-${tempId}-${idx}`,
              task_id: tempId,
              title: st.title,
              completed: st.completed,
              order_index: st.order_index,
              created_at: nowIso,
            })),
            tags: optimisticTags ?? [],
          }
          if (isTaskInPrimaryScope(optimisticTask)) {
            setTasks((prev) => sortTasks([...prev, optimisticTask]))
          }
          sliceOptionsRef.current?.onSliceTaskUpsert?.(optimisticTask)
          onQueueOfflineRef.current({
            action: 'create',
            table: 'tasks',
            data: {
              p_task: { ...cleanTask, id: tempId },
              p_subtasks: subtasks || [],
              p_tag_ids: _tagIds || [],
              p_mutation_id: mutationId,
            },
          })
          return { data: optimisticTask, error: null }
        }
        console.error('Error creating task:', {
          message: error.message,
          code: (error as { code?: string }).code,
        })
      }

      if (!error && data) {
        const created = data as Task
        const enrichedTask: Task = {
          ...created,
          subtasks: (subtasks || []).map((st, idx) => ({
            id: `temp-subtask-${created.id}-${idx}`,
            task_id: created.id,
            title: st.title,
            completed: st.completed,
            order_index: st.order_index,
            created_at: created.created_at,
          })),
          ...(optimisticTags ? { tags: optimisticTags } : {}),
        }
        if (isTaskInPrimaryScope(enrichedTask)) {
          setTasks(prevTasks =>
            prevTasks.some(t => t.id === enrichedTask.id)
              ? prevTasks
              : sortTasks([...prevTasks, enrichedTask])
          )
        }
        sliceOptionsRef.current?.onSliceTaskUpsert?.(enrichedTask)
      }

      return { data, error }
    } catch (err) {
      return { data: null, error: err }
    }
  }, [isTaskInPrimaryScope, setTasks])

  const updateTask = useCallback((
    id: string,
    updates: Partial<Task>,
    subtasks?: Array<{ title: string; completed: boolean; order_index: number }>,
    _tagIds?: string[],
    optimisticTags?: import('@/types').Tag[]
  ) => enqueueTaskMutation(id, async () => {
    if (id.startsWith('offline-next-')) {
      onInfoRef.current?.('This upcoming recurring task will sync once you reconnect.')
      return { data: null, error: new Error('Unsynced recurring occurrence') }
    }
    if (inFlightDeletes.current.has(id)) {
      return { data: null, error: new Error('Task deletion in progress') }
    }

    const activeUserId = userIdRef.current
    if (activeUserId === DEMO_USER_ID && isDemoModeAllowed()) {
      const disablesRecurrence = updates.recurrence === null || updates.recurrence === 'none'
      const mapped = loadDemoTasks().map((t) =>
        t.id === id
          ? {
              ...t,
              ...updates,
              ...(optimisticTags !== undefined ? { tags: optimisticTags } : {}),
              ...(subtasks !== undefined
                ? {
                    subtasks: subtasks.map((st, idx) => ({
                      id: `demo-sub-${id}-${idx}`,
                      task_id: id,
                      title: st.title,
                      completed: st.completed,
                      order_index: st.order_index,
                      created_at: new Date().toISOString(),
                    })),
                  }
                : {}),
            }
          : t
      )
      const nextAll = disablesRecurrence ? detachSubtreeFromList(mapped, id) : mapped
      saveDemoTasks(nextAll)
      const updated = nextAll.find((t) => t.id === id) || null
      if (updated) {
        setTasks((prev) => {
          const base =
            prev.some((t) => t.id === id) || isTaskInPrimaryScope(updated)
              ? sortTasks(upsertTaskInList(prev, updated, { allowLowerVersion: true }))
              : prev
          return disablesRecurrence ? detachSubtreeFromList(base, id) : base
        })
        sliceOptionsRef.current?.onSliceTaskUpsert?.(updated)
        if (disablesRecurrence) {
          sliceOptionsRef.current?.onSliceSubtreeDetach?.(id)
        }
      }
      return { data: updated, error: null }
    }
    // Capture state from either primary view or auxiliary slices (e.g. overdue / today)
    const opUserId = prevUserIdRef.current
    const updateSeq = (updateTaskSeqRef.current.get(id) ?? 0) + 1
    updateTaskSeqRef.current.set(id, updateSeq)
    const { task: targetTask } = findKnownTask(id)
    const { version: requestedVersion, ...patchWithoutVersion } = updates
    const expectedVersion = requestedVersion ?? targetTask?.version ?? 1

    const optimisticPatch: Partial<Task> = {
      ...patchWithoutVersion,
      ...(optimisticTags !== undefined ? { tags: optimisticTags } : {}),
      ...(subtasks !== undefined
        ? {
            subtasks: subtasks.map((st, idx) => ({
              id: targetTask?.subtasks?.[idx]?.id || `optimistic-sub-${id}-${idx}`,
              task_id: id,
              title: st.title,
              completed: st.completed,
              order_index: st.order_index,
              created_at: targetTask?.subtasks?.[idx]?.created_at || new Date().toISOString(),
            })),
          }
        : {}),
    }

    // Optimistic update across primary and auxiliary slices
    setTasks(prevTasks => {
      if (prevTasks.some(task => task.id === id)) {
        return prevTasks.map(task => (task.id === id ? { ...task, ...optimisticPatch } : task))
      }
      if (targetTask) {
        const optimisticTask = { ...targetTask, ...optimisticPatch }
        if (isTaskInPrimaryScope(optimisticTask)) {
          return sortTasks(upsertTaskInList(prevTasks, optimisticTask))
        }
      }
      return prevTasks
    })
    sliceOptionsRef.current?.onSliceTaskPatch?.(id, optimisticPatch)

    if (typeof navigator !== 'undefined' && !navigator.onLine && onQueueOfflineRef.current) {
      let baseSnapshot: Record<string, unknown> | undefined
      if (targetTask) {
        baseSnapshot = {}
        const targetRecord = targetTask as unknown as Record<string, unknown>
        for (const key of Object.keys(patchWithoutVersion)) {
          baseSnapshot[key] = targetRecord[key] ?? null
        }
        if (_tagIds !== undefined) {
          baseSnapshot.tag_ids = targetTask.tags?.map((t) => t.id) ?? []
        }
      }
      const mutationId = generateMutationId()
      onQueueOfflineRef.current({
        action: 'update',
        table: 'tasks',
        baseSnapshot,
        data: {
          p_id: id,
          p_expected_version: expectedVersion,
          p_patch: patchWithoutVersion,
          p_subtasks: subtasks ?? null,
          p_tag_ids: _tagIds ?? null,
          p_mutation_id: mutationId,
        },
      })
      if (updates.recurrence === null || updates.recurrence === 'none') {
        setTasks((prev) => detachSubtreeFromList(prev, id))
        sliceOptionsRef.current?.onSliceSubtreeDetach?.(id)
      }
      return {
        data: targetTask
          ? { ...targetTask, ...optimisticPatch, version: expectedVersion + 1 }
          : null,
        error: null,
      }
    }

    const mutationId = generateMutationId()
    const rollbackTask = () => {
      if (
        !targetTask ||
        prevUserIdRef.current !== opUserId ||
        inFlightDeletes.current.has(id) ||
        updateTaskSeqRef.current.get(id) !== updateSeq
      ) {
        return
      }
      setTasks(prevTasks => {
        const existing = prevTasks.find(t => t.id === id)
        if (
          existing &&
          typeof existing.version === 'number' &&
          typeof targetTask.version === 'number' &&
          existing.version > targetTask.version
        ) {
          return prevTasks
        }
        return isTaskInPrimaryScope(targetTask)
          ? sortTasks(upsertTaskInList(prevTasks, targetTask, { allowLowerVersion: true }))
          : prevTasks.filter(t => t.id !== id)
      })
      const existingSliceTask = sliceOptionsRef.current?.extraTasksRef?.current.find(t => t.id === id)
      if (
        !existingSliceTask ||
        typeof existingSliceTask.version !== 'number' ||
        typeof targetTask.version !== 'number' ||
        existingSliceTask.version <= targetTask.version
      ) {
        sliceOptionsRef.current?.onSliceTaskUpsert?.(targetTask, { allowLowerVersion: true })
      }
    }

    try {
      const { data, error } = await supabase.rpc('update_task', {
        p_id: id,
        p_expected_version: expectedVersion,
        p_patch: patchWithoutVersion,
        p_subtasks: subtasks ?? null,
        p_tag_ids: _tagIds ?? null,
        p_mutation_id: mutationId,
      })

      if (prevUserIdRef.current !== opUserId) {
        return { data: null, error: error ?? new Error('Account switched') }
      }

      // Revert only the failed task so unrelated concurrent edits/fetches remain intact
      if (error) {
        if (normalizeMutationError(error).kind === 'network' && onQueueOfflineRef.current) {
          onQueueOfflineRef.current({
            action: 'update',
            table: 'tasks',
            data: {
              p_id: id,
              p_expected_version: expectedVersion,
              p_patch: patchWithoutVersion,
              p_subtasks: subtasks ?? null,
              p_tag_ids: _tagIds ?? null,
              p_mutation_id: mutationId,
            },
          })
          return {
            data: targetTask
              ? { ...targetTask, ...optimisticPatch, version: expectedVersion + 1 }
              : null,
            error: null,
          }
        }
        rollbackTask()
        return { data: null, error }
      }

      if (data && !inFlightDeletes.current.has(id) && updateTaskSeqRef.current.get(id) === updateSeq) {
        const updated = data as Task
        const mergedUpdated: Task = {
          ...(targetTask || {}),
          ...updated,
          ...(optimisticPatch.tags !== undefined ? { tags: optimisticPatch.tags } : {}),
          ...(optimisticPatch.subtasks !== undefined ? { subtasks: optimisticPatch.subtasks } : {}),
        }
        setTasks(prevTasks => {
          const base =
            prevTasks.some(t => t.id === id) || isTaskInPrimaryScope(mergedUpdated)
              ? sortTasks(upsertTaskInList(prevTasks, mergedUpdated))
              : prevTasks
          return updates.recurrence === null || updates.recurrence === 'none'
            ? detachSubtreeFromList(base, id)
            : base
        })
        sliceOptionsRef.current?.onSliceTaskUpsert?.(mergedUpdated)
        if (updates.recurrence === null || updates.recurrence === 'none') {
          sliceOptionsRef.current?.onSliceSubtreeDetach?.(id)
        }
      }

      return { data, error: null }
    } catch (err) {
      rollbackTask()
      return { data: null, error: err }
    }
  }), [enqueueTaskMutation, findKnownTask, isTaskInPrimaryScope, setTasks])

  const deleteTask = useCallback(async (id: string) => {
    if (id.startsWith('offline-next-')) {
      onInfoRef.current?.('This upcoming recurring task will sync once you reconnect.')
      return { error: new Error('Unsynced recurring occurrence') }
    }

    const activeUserId = userIdRef.current
    if (activeUserId === DEMO_USER_ID && isDemoModeAllowed()) {
      const nextDemo = detachSubtreeFromList(
        loadDemoTasks().filter((t) => t.id !== id),
        id
      )
      saveDemoTasks(nextDemo)
      setTasks((prev) => detachSubtreeFromList(prev.filter((t) => t.id !== id), id))
      sliceOptionsRef.current?.onSliceTaskRemove?.(id)
      sliceOptionsRef.current?.onSliceSubtreeDetach?.(id)
      sliceOptionsRef.current?.onSliceRefetch?.()
      return { error: null }
    }
    if (inFlightDeletes.current.has(id)) {
      return { error: 'Delete already in progress' }
    }
    inFlightDeletes.current.add(id)

    // Optimistically remove from primary and auxiliary slices
    const opUserId = prevUserIdRef.current
    const { task: previousTask } = findKnownTask(id)
    setTasks(prevTasks => prevTasks.filter(task => task.id !== id))
    sliceOptionsRef.current?.onSliceTaskRemove?.(id)

    if (typeof navigator !== 'undefined' && !navigator.onLine && onQueueOfflineRef.current) {
      inFlightDeletes.current.delete(id)
      setTasks(prev => detachSubtreeFromList(prev, id))
      sliceOptionsRef.current?.onSliceSubtreeDetach?.(id)
      onQueueOfflineRef.current({
        action: 'delete',
        table: 'tasks',
        data: {
          p_id: id,
          p_expected_version: previousTask?.version ?? 1,
        },
      })
      return { error: null }
    }

    const rollbackDelete = () => {
      if (!previousTask || prevUserIdRef.current !== opUserId) return
      sliceOptionsRef.current?.onSliceTombstoneClear?.([id])
      if (isTaskInPrimaryScope(previousTask)) {
        setTasks(prevTasks => {
          if (prevTasks.some(t => t.id === id)) return prevTasks
          return sortTasks([...prevTasks, previousTask])
        })
      }
      const existingSliceTask = sliceOptionsRef.current?.extraTasksRef?.current.find(t => t.id === id)
      if (
        !existingSliceTask ||
        typeof existingSliceTask.version !== 'number' ||
        typeof previousTask.version !== 'number' ||
        existingSliceTask.version <= previousTask.version
      ) {
        sliceOptionsRef.current?.onSliceTaskUpsert?.(previousTask, { allowLowerVersion: true })
      }
    }

    try {
      const { error } = await supabase.rpc('delete_task', {
        p_id: id,
        p_expected_version: previousTask?.version ?? 1,
      })

      if (prevUserIdRef.current !== opUserId) {
        return { error: error ?? new Error('Account switched') }
      }

      // Targeted rollback on error (unless PT404 already deleted elsewhere)
      if (error) {
        const normalized = normalizeMutationError(error)
        if (normalized.kind === 'network' && onQueueOfflineRef.current) {
          inFlightDeletes.current.delete(id)
          setTasks(prev => detachSubtreeFromList(prev, id))
          sliceOptionsRef.current?.onSliceSubtreeDetach?.(id)
          onQueueOfflineRef.current({
            action: 'delete',
            table: 'tasks',
            data: {
              p_id: id,
              p_expected_version: previousTask?.version ?? 1,
            },
          })
          return { error: null }
        }
        if (normalized.kind === 'not_found') {
          if (previousTask) {
            setTasks((prev) => detachSubtreeFromList(prev, id))
            sliceOptionsRef.current?.onSliceSubtreeDetach?.(id)
          }
          return { error: null }
        }
        rollbackDelete()
        if (normalized.kind === 'conflict') {
          void fetchTasksRef.current({ background: true })
          sliceOptionsRef.current?.onSliceRefetch?.()
        }
        onErrorRef.current?.(
          normalized.kind === 'conflict'
            ? 'Task was modified elsewhere. Please refresh.'
            : 'Failed to delete task.'
        )
      } else if (previousTask) {
        setTasks((prev) => detachSubtreeFromList(prev, id))
        sliceOptionsRef.current?.onSliceSubtreeDetach?.(id)
        if (!previousTask.recurrence_parent_id || (previousTask.recurrence && previousTask.recurrence !== 'none')) {
          void fetchTasksRef.current({ background: true })
          sliceOptionsRef.current?.onSliceRefetch?.()
        }
      }

      return { error }
    } catch (err) {
      rollbackDelete()
      onErrorRef.current?.('Failed to delete task.')
      return { error: err }
    } finally {
      if (prevUserIdRef.current === opUserId) {
        inFlightDeletes.current.delete(id)
      }
    }
  }, [findKnownTask, isTaskInPrimaryScope, setTasks])

  const toggleTaskComplete = useCallback(async (
    id: string,
    completed: boolean,
    options?: { expectedVersion?: number }
  ) => {
    if (id.startsWith('offline-next-')) {
      onInfoRef.current?.('This upcoming recurring task will sync once you reconnect.')
      return { error: new Error('Unsynced recurring occurrence') }
    }
    if (inFlightDeletes.current.has(id)) {
      return { error: 'Task deletion in progress' }
    }

    const activeUserId = userIdRef.current
    if (activeUserId === DEMO_USER_ID && isDemoModeAllowed()) {
      const existingAll = loadDemoTasks()
      let nextAll = existingAll.map((t) => (t.id === id ? { ...t, completed } : t))
      const updated = nextAll.find((t) => t.id === id) || null

      if (completed && updated?.recurrence && updated.recurrence !== 'none') {
        const parentId = updated.recurrence_parent_id || updated.id
        const nextDate = calculateNextDate(updated.date, updated.recurrence)
        const alreadyExists = nextAll.some(
          (t) => t.recurrence_parent_id === parentId && t.date === nextDate
        )
        if (!alreadyExists) {
          const nextReminderTime = calculateNextReminderTime(nextDate, updated.reminder_time)
          const nextTaskId = `demo-task-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
          const nextTask: Task = {
            ...updated,
            id: nextTaskId,
            date: nextDate,
            completed: false,
            recurrence_parent_id: parentId,
            reminder_time: nextReminderTime,
            reminder_enabled: updated.reminder_enabled ?? Boolean(nextReminderTime),
            created_at: new Date().toISOString(),
            subtasks: updated.subtasks?.map((st, idx) => ({
              ...st,
              id: `demo-sub-${nextTaskId}-${idx}`,
              task_id: nextTaskId,
              completed: false,
            })),
          }
          nextAll = [...nextAll, nextTask]
          setTasks((prev) => {
            const withUpdated = updated && isTaskInPrimaryScope(updated)
              ? upsertTaskInList(prev, updated, { allowLowerVersion: true })
              : prev.filter((t) => t.id !== id)
            return isTaskInPrimaryScope(nextTask)
              ? sortTasks(upsertTaskInList(withUpdated, nextTask))
              : sortTasks(withUpdated)
          })
          sliceOptionsRef.current?.onSliceTaskUpsert?.(updated)
          sliceOptionsRef.current?.onSliceTaskUpsert?.(nextTask)
        } else {
          setTasks((prev) => prev.map((t) => (t.id === id ? updated : t)))
          sliceOptionsRef.current?.onSliceTaskUpsert?.(updated)
        }
      } else {
        setTasks((prev) => prev.map((t) => (t.id === id && updated ? updated : t)))
        if (updated) {
          sliceOptionsRef.current?.onSliceTaskUpsert?.(updated)
        }
      }

      saveDemoTasks(nextAll)
      return { data: updated, error: null }
    }
    // Component-level memory mutex preventing concurrent toggles within the same session/tab
    if (inFlightToggles.current.has(id)) {
      return { error: 'Action already in progress' }
    }
    inFlightToggles.current.add(id)

    const opUserId = prevUserIdRef.current
    const { task } = findKnownTask(id)
    const previousTask = task ? { ...task } : null
    const expectedVersion = options?.expectedVersion ?? task?.version ?? 1

    const rollbackToggle = () => {
      if (prevUserIdRef.current !== opUserId || inFlightDeletes.current.has(id)) return
      if (previousTask) {
        setTasks(prev => {
          const existing = prev.find(t => t.id === id)
          if (
            existing &&
            typeof existing.version === 'number' &&
            typeof previousTask.version === 'number' &&
            existing.version > previousTask.version
          ) {
            return prev
          }
          return isTaskInPrimaryScope(previousTask)
            ? sortTasks(upsertTaskInList(prev, previousTask, { allowLowerVersion: true }))
            : prev.filter(t => t.id !== id)
        })
        const existingSliceTask = sliceOptionsRef.current?.extraTasksRef?.current.find(t => t.id === id)
        if (
          !existingSliceTask ||
          typeof existingSliceTask.version !== 'number' ||
          typeof previousTask.version !== 'number' ||
          existingSliceTask.version <= previousTask.version
        ) {
          sliceOptionsRef.current?.onSliceTaskUpsert?.(previousTask, { allowLowerVersion: true })
        }
      } else {
        setTasks(prev => prev.map(t => (t.id === id ? { ...t, completed: !completed } : t)))
        sliceOptionsRef.current?.onSliceTaskPatch?.(id, { completed: !completed })
      }
    }

    try {
      // Optimistic update across primary and auxiliary slices
      setTasks(prev => prev.map(t => (t.id === id ? { ...t, completed } : t)))
      sliceOptionsRef.current?.onSliceTaskPatch?.(id, { completed })

      let nextTaskPayload: Record<string, unknown> | null = null
      const parentId = task?.recurrence_parent_id || task?.id

      if (completed && task?.recurrence && task.recurrence !== 'none' && parentId) {
        const nextDate = calculateNextDate(task.date, task.recurrence)
        const nextReminderTime = calculateNextReminderTime(nextDate, task.reminder_time)
        nextTaskPayload = {
          title: task.title,
          description: task.description,
          date: nextDate,
          order_index: task.order_index,
          recurrence: task.recurrence,
          recurrence_parent_id: parentId,
          priority: task.priority,
          reminder_time: nextReminderTime,
          reminder_enabled: task.reminder_enabled ?? (nextReminderTime ? true : false),
        }
      }

      if (typeof navigator !== 'undefined' && !navigator.onLine && onQueueOfflineRef.current) {
        if (completed && nextTaskPayload && task && parentId) {
          const nextDate = String(nextTaskPayload.date)
          const provisionalId = `offline-next-${parentId}-${nextDate}`
          const provisionalTask: Task = {
            ...task,
            id: provisionalId,
            date: nextDate,
            completed: false,
            recurrence_parent_id: parentId,
            reminder_time: (nextTaskPayload.reminder_time as string | null) ?? null,
            reminder_enabled: Boolean(nextTaskPayload.reminder_enabled),
            created_at: new Date().toISOString(),
            subtasks: task.subtasks?.map((st) => ({ ...st, completed: false })),
          }
          setTasks((prev) => {
            if (!isTaskInPrimaryScope(provisionalTask)) return prev
            const alreadyPresent = prev.some(
              (t) =>
                t.id === provisionalId ||
                (t.recurrence_parent_id === parentId && t.date === nextDate)
            )
            if (alreadyPresent) return prev
            return sortTasks([...prev, provisionalTask])
          })
          sliceOptionsRef.current?.onSliceTaskUpsert?.(provisionalTask)
        } else if (!completed && parentId) {
          const provisionalPrefix = `offline-next-${parentId}-`
          const matchingProvisionalIds = [
            ...tasksRef.current.filter((t) => t.id.startsWith(provisionalPrefix)).map((t) => t.id),
            ...(sliceOptionsRef.current?.extraTasksRef?.current
              .filter((t) => t.id.startsWith(provisionalPrefix))
              .map((t) => t.id) ?? []),
          ]
          setTasks((prev) => prev.filter((t) => !t.id.startsWith(provisionalPrefix)))
          for (const provId of matchingProvisionalIds) {
            sliceOptionsRef.current?.onSliceTaskRemove?.(provId)
          }
        }

        const mutationId = generateMutationId()
        onQueueOfflineRef.current({
          action: 'update',
          table: 'tasks',
          data: {
            rpc: 'toggle_task_complete',
            p_id: id,
            p_expected_version: expectedVersion,
            p_completed: completed,
            p_next_task: nextTaskPayload,
            p_mutation_id: mutationId,
          },
        })
        return { error: null }
      }

      const mutationId = generateMutationId()
      const { data, error } = await supabase.rpc('toggle_task_complete', {
        p_id: id,
        p_expected_version: expectedVersion,
        p_completed: completed,
        p_next_task: nextTaskPayload,
        p_mutation_id: mutationId,
      })

      if (prevUserIdRef.current !== opUserId) {
        return { error: error ?? new Error('Account switched') }
      }

      if (error) {
        const normalized = normalizeMutationError(error)
        if (normalized.kind === 'network' && onQueueOfflineRef.current) {
          onQueueOfflineRef.current({
            action: 'update',
            table: 'tasks',
            data: {
              rpc: 'toggle_task_complete',
              p_id: id,
              p_expected_version: expectedVersion,
              p_completed: completed,
              p_next_task: nextTaskPayload,
              p_mutation_id: mutationId,
            },
          })
          return { error: null }
        }
        rollbackToggle()
        if (normalized.kind === 'conflict') {
          void fetchTasksRef.current({ background: true })
          sliceOptionsRef.current?.onSliceRefetch?.()
        }
        onErrorRef.current?.(
          normalized.kind === 'conflict'
            ? 'Task was modified elsewhere. Please refresh.'
            : 'Failed to update task completion.'
        )
        return { error }
      }

      if (data && !inFlightDeletes.current.has(id)) {
        const updatedRow = data as Task
        const mergedUpdated: Task = {
          ...(task || {}),
          ...updatedRow,
          subtasks: task?.subtasks,
          tags: task?.tags,
        }
        setTasks(prev => {
          if (prev.some(t => t.id === id)) {
            return prev.map(t => {
              if (t.id !== id) return t
              if (
                typeof updatedRow.version === 'number' &&
                typeof t.version === 'number' &&
                updatedRow.version < t.version
              ) {
                return t
              }
              return { ...updatedRow, subtasks: t.subtasks, tags: t.tags }
            })
          }
          if (isTaskInPrimaryScope(mergedUpdated)) {
            return sortTasks(upsertTaskInList(prev, mergedUpdated))
          }
          return prev
        })
        sliceOptionsRef.current?.onSliceTaskUpsert?.(mergedUpdated)
        if (nextTaskPayload) {
          void fetchTasksRef.current({ background: true })
          sliceOptionsRef.current?.onSliceRefetch?.()
        }
      }

      if (!completed && task?.recurrence && task.recurrence !== 'none' && parentId) {
        // Safe uncheck: preserve future occurrence and user customizations to prevent data loss.
        onInfoRef.current?.('Task reopened. Upcoming scheduled occurrence remains on your calendar.')
      }

      return { data: data as Task | null, error: null }
    } catch (err) {
      rollbackToggle()
      onErrorRef.current?.('Failed to update task completion.')
      return { error: err }
    } finally {
      if (prevUserIdRef.current === opUserId) {
        inFlightToggles.current.delete(id)
      }
    }
  }, [findKnownTask, isTaskInPrimaryScope, setTasks])

  const reorderTasks = useCallback(async (
    taskId: string,
    newDate: string,
    newOrderIndex: number,
    newTime?: string | null,
    overTaskId?: string
  ) => {
    // Guard: Direct self-drop check when target matches current placement
    if (overTaskId && taskId === overTaskId && newTime === undefined) {
      const currentTask = tasksRef.current.find(t => t.id === taskId)
      if (currentTask && currentTask.date === newDate) {
        return { error: null }
      }
    }

    const previousTasks = tasksRef.current
    const targetOverId = overTaskId || (newOrderIndex >= 0 ? overTaskId : newDate) || newDate

    // Use deterministic column re-indexing
    const reorderResult = reorderColumnTasks(
      previousTasks,
      taskId,
      targetOverId,
      newDate,
      newTime
    )

    if (!reorderResult || reorderResult.updatedTasks.length === 0) {
      // Deterministic NO-OP: Nothing changed or invalid target
      return { error: null }
    }

    if (reorderResult.updatedTasks.length > MAX_REORDER_BATCH) {
      onErrorRef.current?.(`Cannot reorder more than ${MAX_REORDER_BATCH} tasks at once.`)
      return { error: new Error('Reorder batch exceeds server limit') }
    }

    const rollbackMap = createRollbackMap(previousTasks, reorderResult.updatedTasks)
    const opUserId = prevUserIdRef.current

    // Capture operation sequence id to guard against stale rollbacks from out-of-order responses
    const opId = ++reorderOpCount.current

    // 1. Optimistic update
    setTasks(reorderResult.nextTasks)

    const activeUserId = userIdRef.current
    if (activeUserId === DEMO_USER_ID && isDemoModeAllowed()) {
      const reorderedById = new Map(reorderResult.nextTasks.map((t) => [t.id, t]))
      saveDemoTasks(loadDemoTasks().map((t) => reorderedById.get(t.id) ?? t))
      for (const updated of reorderResult.updatedTasks) {
        const t = reorderedById.get(updated.id)
        if (t) sliceOptionsRef.current?.onSliceTaskUpsert?.(t, { allowLowerVersion: true })
      }
      return { error: null }
    }

    const occUpdates = reorderResult.updatedTasks.map(u => {
      const current = previousTasks.find(t => t.id === u.id)
      return {
        ...u,
        expected_version: current?.version ?? 1,
      }
    })

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      if (onQueueOfflineRef.current) {
        onQueueOfflineRef.current({
          action: 'update',
          table: 'tasks',
          data: {
            rpc: 'reorder_tasks_occ',
            p_updates: occUpdates,
          },
        })
        return { error: null }
      }
      setTasks(prev =>
        sortTasks(
          applyReorderRollback(prev, rollbackMap, {
            startDate: startDateRef.current,
            endDate: endDateRef.current,
            isSearching: Boolean(searchQueryRef.current?.trim()),
          })
        )
      )
      onErrorRef.current?.('Reordering tasks requires an internet connection.')
      return { error: new Error('Offline') }
    }

    // 2. Persist changed tasks via atomic OCC RPC
    inFlightReordersRef.current += 1
    try {
      const { error: rpcError } = await supabase.rpc('reorder_tasks_occ', {
        p_updates: occUpdates,
      })
      if (rpcError) {
        if (normalizeMutationError(rpcError).kind === 'network' && onQueueOfflineRef.current) {
          onQueueOfflineRef.current({
            action: 'update',
            table: 'tasks',
            data: {
              rpc: 'reorder_tasks_occ',
              p_updates: occUpdates,
            },
          })
          return { error: null }
        }
        throw rpcError
      }
      if (prevUserIdRef.current !== opUserId) {
        return { error: new Error('Account switched') }
      }

      const expectedById = new Map(occUpdates.map(u => [u.id, u.expected_version]))
      const bumpedTasks: Task[] = []
      setTasks(prevTasks =>
        prevTasks.map(t => {
          const expected = expectedById.get(t.id)
          if (expected !== undefined && (t.version ?? 1) === expected) {
            const nextTask = { ...t, version: expected + 1 }
            bumpedTasks.push(nextTask)
            return nextTask
          }
          if (expected !== undefined) {
            bumpedTasks.push(t)
          }
          return t
        })
      )
      for (const bumped of bumpedTasks) {
        sliceOptionsRef.current?.onSliceTaskUpsert?.(bumped)
      }
      return { error: null }
    } catch (err) {
      console.error('Failed to persist task reorder, reconciling with server:', err)
      if (prevUserIdRef.current !== opUserId) {
        return { error: err }
      }

      if (opId !== reorderOpCount.current || inFlightReordersRef.current > 1) {
        // Defer snapshot sync until active newer reorders settle
        needsReorderSyncRef.current = true
        return { error: err }
      }

      const syncResult = await fetchTasksRef.current({ background: true })
      if (!syncResult?.success && opId === reorderOpCount.current && prevUserIdRef.current === opUserId) {
        setTasks(prev =>
          sortTasks(
            applyReorderRollback(prev, rollbackMap, {
              startDate: startDateRef.current,
              endDate: endDateRef.current,
              isSearching: Boolean(searchQueryRef.current?.trim()),
            })
          )
        )
      }

      onErrorRef.current?.('Failed to reorder tasks. Re-syncing with server.')
      return { error: err }
    } finally {
      inFlightReordersRef.current = Math.max(0, inFlightReordersRef.current - 1)
      if (
        needsReorderSyncRef.current &&
        inFlightReordersRef.current === 0 &&
        prevUserIdRef.current === opUserId
      ) {
        needsReorderSyncRef.current = false
        void fetchTasksRef.current({ background: true })
        sliceOptionsRef.current?.onSliceRefetch?.()
      }
    }
  }, [setTasks])

  return {
    tasks,
    loading,
    hasInitialized,
    fetchError,
    searchTruncated,
    rangeTruncated,
    realtimeTick,
    createTask,
    updateTask,
    deleteTask,
    toggleTaskComplete,
    reorderTasks,
    remapTaskId,
    refetch: fetchTasks,
    fetchTaskSubtasks,
  }
}
