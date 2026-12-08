import { useState, useEffect, useCallback, useRef } from 'react'
import { supabase } from '@/lib/supabase'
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
import { matchesSearchQuery } from '@/utils/taskSlices'
import { reorderColumnTasks } from '@/utils/dndUtils'
import type { OfflineQueueItem } from '@/hooks/useOfflineQueue'

export type { DateRange }

export function useTasks(
  dateOrRange: Date | DateRange,
  searchQuery?: string,
  onError?: (message: string) => void,
  onInfo?: (message: string) => void,
  onQueueOffline?: (item: Omit<OfflineQueueItem, 'id' | 'timestamp'>) => void
) {
  const { user } = useAuth()
  const userId = user?.id ?? null
  const [tasks, setTasksState] = useState<Task[]>([])
  const [loading, setLoading] = useState(true)
  const [fetchError, setFetchError] = useState<string | null>(null)
  const [realtimeTick, setRealtimeTick] = useState(0)

  const tasksRef = useRef<Task[]>([])

  const setTasks = useCallback((action: Task[] | ((prev: Task[]) => Task[])) => {
    setTasksState((prev) => {
      const next = typeof action === 'function' ? action(prev) : action;
      tasksRef.current = next;
      return next;
    });
  }, []);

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
  const viewScopeGeneration = useRef(0)
  const prevUserIdRef = useRef(userId)
  const lastOutboxSeqRef = useRef(loadOutboxCursor(userId))
  const outboxInFlightRef = useRef(false)

  useEffect(() => {
    viewScopeGeneration.current += 1
    if (prevUserIdRef.current !== userId) {
      prevUserIdRef.current = userId
      lastOutboxSeqRef.current = loadOutboxCursor(userId)
      outboxInFlightRef.current = false
      setFetchError(null)
      setTasks([])
      tasksRef.current = []
    }
  }, [userId, startDate, endDate, searchQuery, setTasks])

  const fetchTasks = useCallback(async (options?: { abortSignal?: AbortSignal; background?: boolean }): Promise<{ success: boolean; error?: unknown }> => {
    try {
      if (!options?.background) setLoading(true)

      if (userId === DEMO_USER_ID && isDemoModeAllowed()) {
        const allDemo = loadDemoTasks()
        const q = searchQueryRef.current?.trim()
        const filtered = q
          ? allDemo.filter((t) => matchesSearchQuery(t, q))
          : allDemo.filter(
              (t) => t.date >= startDateRef.current && t.date <= endDateRef.current
            )
        setTasks(filtered)
        setLoading(false)
        return { success: true }
      }
      const fetchOpId = reorderOpCount.current
      const fetchScopeGen = viewScopeGeneration.current
      let query = supabase
        .from('tasks')
        .select(`
          *,
          task_tags(tag_id, tags(*)),
          subtasks(*)
        `)
        .order('order_index', { ascending: true })
        .order('created_at', { ascending: true })
        .order('id', { ascending: true })

      const trimmedSearch = searchQuery?.trim()
      // If searching, filter by search term across title, description, tags, and subtasks
      if (trimmedSearch) {
        const [{ data: subtaskMatches }, { data: tagMatches }] = await Promise.all([
          supabase.from('subtasks').select('task_id').ilike('title', `%${trimmedSearch}%`),
          supabase.from('task_tags').select('task_id, tags!inner(name)').ilike('tags.name', `%${trimmedSearch}%`),
        ])

        if (options?.abortSignal?.aborted) return { success: false, error: new Error('Aborted') }
        if (viewScopeGeneration.current !== fetchScopeGen) {
          return { success: false, error: new Error('Stale fetch superseded by view/account change') }
        }

        const relatedTaskIds = Array.from(
          new Set([
            ...((subtaskMatches as Array<{ task_id?: string }> | null)?.map((r) => r.task_id).filter(Boolean) as string[] || []),
            ...((tagMatches as Array<{ task_id?: string }> | null)?.map((r) => r.task_id).filter(Boolean) as string[] || []),
          ])
        )

        // Safely escape quotes for the Supabase .or() syntax
        const safeQuery = trimmedSearch.replace(/"/g, '""')
        query = query.or(`title.ilike."%${safeQuery}%",description.ilike."%${safeQuery}%"`)
        if (relatedTaskIds.length > 0) {
          const { data: relatedData, error: relatedError } = await supabase
            .from('tasks')
            .select(`
              *,
              task_tags(
                tag_id,
                tags(*)
              ),
              subtasks(*)
            `)
            .eq('user_id', userId)
            .in('id', relatedTaskIds)
          if (!relatedError && relatedData) {
            const { data: textData, error: textError } = await query
            if (textError) throw textError
            const mergedById = new Map<string, Record<string, unknown>>()
            for (const row of (textData as Array<Record<string, unknown>>) || []) {
              mergedById.set(String(row.id), row)
            }
            for (const row of relatedData as Array<Record<string, unknown>>) {
              mergedById.set(String(row.id), row)
            }
            const merged = Array.from(mergedById.values())
            if (options?.abortSignal?.aborted) return { success: false, error: new Error('Aborted') }
            if (viewScopeGeneration.current !== fetchScopeGen) {
              return { success: false, error: new Error('Stale fetch superseded by view/account change') }
            }
            if (reorderOpCount.current !== fetchOpId) {
              return { success: false, error: new Error('Stale fetch superseded by reorder') }
            }
            const tasksWithRelations = merged.map((task: Record<string, unknown>) => ({
              ...task,
              tags: ((task.task_tags as Array<{ tags?: Tag }>) || []).map((tt) => tt.tags).filter(Boolean) as Tag[],
              subtasks: ((task.subtasks as Subtask[]) || []).sort((a, b) => (a.order_index || 0) - (b.order_index || 0)),
              task_tags: undefined,
            })) as unknown as Task[]
            setTasks(tasksWithRelations)
            setLoading(false)
            return { success: true }
          }
        }
      } else {
        query = query.gte('date', startDate).lte('date', endDate)
      }

      const { data, error } = await query

      if (options?.abortSignal?.aborted) return { success: false, error: new Error('Aborted') }
      if (viewScopeGeneration.current !== fetchScopeGen) {
        return { success: false, error: new Error('Stale fetch superseded by view/account change') }
      }

      if (error) {
        console.error('Supabase query error:', { message: error.message, code: (error as { code?: string }).code })
        throw error
      }

      // Guard: If a reorder started while this fetch was in flight, do not overwrite optimistic state
      if (reorderOpCount.current !== fetchOpId) {
        return { success: false, error: new Error('Stale fetch superseded by reorder') }
      }

      // Transform the data to include tags and subtasks directly on the task
      const rows = (data as unknown as Array<Task & {
        task_tags?: Array<{ tags?: Tag }>
        subtasks?: Subtask[]
      }>) || []
      const tasksWithRelations = rows.map((task) => ({
        ...task,
        tags: (task.task_tags || []).map(tt => tt.tags as Tag).filter(Boolean),
        subtasks: ((task.subtasks || []) as Subtask[]).sort((a, b) => (a.order_index ?? 0) - (b.order_index ?? 0))
      }))

      setTasks(tasksWithRelations || [])
      setFetchError(null)
      return { success: true }
    } catch (error) {
      if (options?.abortSignal?.aborted) return { success: false, error }
      console.error('Error fetching tasks:', error instanceof Error ? error.message : 'Unknown error')
      setFetchError('Failed to load tasks. Please try again.')
      onErrorRef.current?.('Failed to load tasks. Please refresh the page.')
      return { success: false, error }
    } finally {
      if (!options?.abortSignal?.aborted && !options?.background) {
        setLoading(false)
      }
    }
  }, [userId, startDate, endDate, searchQuery, setTasks])

  const inFlightTags = useRef<Set<string>>(new Set())
  const inFlightToggles = useRef<Set<string>>(new Set())
  const inFlightDeletes = useRef<Set<string>>(new Set())

  const fetchTaskTags = useCallback(async (taskId: string) => {
    if (inFlightTags.current.has(taskId)) return;
    inFlightTags.current.add(taskId);

    try {
      const { data, error } = await supabase
        .from('task_tags')
        .select('tag_id, tags(*)')
        .eq('task_id', taskId)

      if (!error && data) {
        const tags = data.map(tt => tt.tags as unknown as Tag).filter(Boolean)
        setTasks(prev => prev.map(t => t.id === taskId ? { ...t, tags } : t))
      }
    } catch (e) {
      console.error('Failed to fetch tags for task', taskId, e)
    } finally {
      inFlightTags.current.delete(taskId);
    }
  }, [setTasks]);

  const inFlightSubtasks = useRef<Map<string, boolean>>(new Map())

  const fetchTaskSubtasks = useCallback(async (taskId: string) => {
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

      if (!error && data) {
        const subtasks = ((data || []) as unknown as Subtask[]).sort(
          (a, b) => (a.order_index ?? 0) - (b.order_index ?? 0)
        )
        setTasks(prev => prev.map(t => t.id === taskId ? { ...t, subtasks } : t))
      }
    } catch (e) {
      console.error('Failed to fetch subtasks for task', taskId, e)
    } finally {
      const shouldRerun = inFlightSubtasks.current.get(taskId)
      inFlightSubtasks.current.delete(taskId)
      if (shouldRerun) {
        fetchTaskSubtasks(taskId)
      }
    }
  }, [setTasks]);

  const onErrorRef = useRef(onError)
  onErrorRef.current = onError

  const onInfoRef = useRef(onInfo)
  onInfoRef.current = onInfo

  // Effect 1: Fetch tasks when week or search parameters change
  useEffect(() => {
    const abortController = new AbortController()
    fetchTasks({ abortSignal: abortController.signal })

    return () => {
      abortController.abort()
    }
  }, [fetchTasks])

  // Effect 2: Persistent Realtime subscription decoupled from week/search changes
  useEffect(() => {
    if (!userId || (userId === DEMO_USER_ID && isDemoModeAllowed())) {
      return
    }

    let channel: ReturnType<typeof supabase.channel> | undefined;
    let isMounted = true;

    const setupSubscription = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user || !isMounted) return;

      const handlePayload = (payload: unknown) => {
        const result = applyRealtimeEvent(
          tasksRef.current,
          payload as import('@/lib/realtimeTasks').RealtimePayload,
          searchQueryRef.current,
          startDateRef.current,
          endDateRef.current
        );

        setTasks(result.tasks);
        setRealtimeTick((t) => t + 1);

        for (const taskId of result.requireTagsForIds) {
          fetchTaskTags(taskId);
          fetchTaskSubtasks(taskId);
        }
      };

      const handleSubtaskPayload = (payload: {
        eventType: 'INSERT' | 'UPDATE' | 'DELETE'
        new: Record<string, unknown>
        old: Record<string, unknown>
      }) => {
        const newTaskId = (payload.new as { task_id?: string })?.task_id
        const oldTaskId = (payload.old as { task_id?: string })?.task_id
        let targetTaskId = newTaskId || oldTaskId

        // Fallback for DELETE when old row only contains primary key under DEFAULT replica identity
        if (!targetTaskId && payload.eventType === 'DELETE' && payload.old?.id) {
          const deletedId = payload.old.id
          const foundTask = tasksRef.current.find(t =>
            t.subtasks?.some(st => st.id === deletedId)
          )
          if (foundTask) {
            targetTaskId = foundTask.id
          }
        }

        if (targetTaskId && tasksRef.current.some(t => t.id === targetTaskId)) {
          fetchTaskSubtasks(targetTaskId)
        }
        setRealtimeTick((t) => t + 1)
      };

      channel = supabase
        .channel(`tasks-changes-${user.id}`)
        .on(
          'postgres_changes',
          {
            event: 'INSERT',
            schema: 'public',
            table: 'tasks',
            filter: `user_id=eq.${user.id}`
          },
          handlePayload
        )
        .on(
          'postgres_changes',
          {
            event: 'UPDATE',
            schema: 'public',
            table: 'tasks',
            filter: `user_id=eq.${user.id}`
          },
          handlePayload
        )
        .on(
          'postgres_changes',
          {
            event: 'DELETE',
            schema: 'public',
            table: 'tasks'
          },
          handlePayload
        )
        .on(
          'postgres_changes',
          {
            event: 'INSERT',
            schema: 'public',
            table: 'subtasks',
            filter: `user_id=eq.${user.id}`
          },
          handleSubtaskPayload
        )
        .on(
          'postgres_changes',
          {
            event: 'UPDATE',
            schema: 'public',
            table: 'subtasks',
            filter: `user_id=eq.${user.id}`
          },
          handleSubtaskPayload
        )
        .on(
          'postgres_changes',
          {
            event: 'DELETE',
            schema: 'public',
            table: 'subtasks'
          },
          handleSubtaskPayload
        )
        .subscribe((status, err) => {
          if (status === 'SUBSCRIBED') {
            if (hasSubscribedOnce) {
              void runOutboxCatchUp()
            }
            hasSubscribedOnce = true
          } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
            console.error('Realtime tasks subscription error:', status, err)
            onErrorRef.current?.('Realtime connection error. Please refresh the page.')
          }
        })
    };

    const runOutboxCatchUp = async () => {
      if (!userId || (userId === DEMO_USER_ID && isDemoModeAllowed()) || outboxInFlightRef.current) {
        return
      }
      const scopeGen = viewScopeGeneration.current
      outboxInFlightRef.current = true
      try {
        let cursor = lastOutboxSeqRef.current
        const maxPages = 10
        for (let page = 0; page < maxPages; page++) {
          const { data, error } = await supabase.rpc('get_outbox_sync_state', {
            p_after_seq: cursor,
            p_limit: 200,
          })
          if (error || !isMounted || viewScopeGeneration.current !== scopeGen) {
            // RPC unavailable or error: fall back to snapshot refetch without advancing cursor
            if (isMounted && viewScopeGeneration.current === scopeGen) {
              await fetchTasks({ background: true })
            }
            return
          }
          const parsed = parseOutboxSyncState(data)
          if (!parsed) {
            await fetchTasks({ background: true })
            return
          }
          const nextSeq = await processOutboxSyncState({
            state: parsed,
            lastSeq: cursor,
            onApplyEvents: async () => {
              const res = await fetchTasks({ background: true })
              if (!res.success) throw res.error ?? new Error('Snapshot sync failed')
            },
            onSnapshotResync: async () => {
              const res = await fetchTasks({ background: true })
              if (!res.success) throw res.error ?? new Error('Snapshot resync failed')
            },
          })
          if (!isMounted || viewScopeGeneration.current !== scopeGen) return
          cursor = nextSeq
          lastOutboxSeqRef.current = cursor
          saveOutboxCursor(userId, cursor)
          if (parsed.needs_snapshot_resync || parsed.events.length === 0 || cursor >= parsed.current_last_seq) {
            break
          }
        }
      } catch {
        if (isMounted && viewScopeGeneration.current === scopeGen) {
          await fetchTasks({ background: true })
        }
      } finally {
        outboxInFlightRef.current = false
      }
    }

    let hasSubscribedOnce = false
    setupSubscription();

    const handleReconnectSync = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
      if (typeof navigator !== 'undefined' && !navigator.onLine) return
      void runOutboxCatchUp()
    }

    window.addEventListener('online', handleReconnectSync)
    document.addEventListener('visibilitychange', handleReconnectSync)

    return () => {
      isMounted = false;
      window.removeEventListener('online', handleReconnectSync)
      document.removeEventListener('visibilitychange', handleReconnectSync)
      if (channel) supabase.removeChannel(channel)
    }
  }, [userId, setTasks, fetchTaskTags, fetchTaskSubtasks, fetchTasks])

  const createTask = async (
    task: Omit<Task, 'id' | 'user_id' | 'created_at'>,
    subtasks?: Array<{ title: string; completed: boolean; order_index: number }>,
    _tagIds?: string[],
    optimisticTags?: import('@/types').Tag[]
  ) => {
    if (userId === DEMO_USER_ID && isDemoModeAllowed()) {
      const nowIso = new Date().toISOString()
      const newId = `demo-task-${Date.now()}`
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
      setTasks((prev) => [...prev, newTask])
      return { data: newTask, error: null }
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine && onQueueOffline && userId) {
      const cleanTask = Object.fromEntries(
        Object.entries({ ...task, user_id: userId }).filter(([, v]) => v !== undefined)
      )
      const tempId = typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `offline-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
      const nowIso = new Date().toISOString()
      const optimisticTask: Task = {
        id: tempId,
        user_id: userId,
        title: (task.title ?? '').toString(),
        description: task.description,
        date: task.date ?? format(new Date(), 'yyyy-MM-dd'),
        completed: task.completed ?? false,
        order_index: task.order_index ?? 0,
        priority: task.priority ?? null,
        recurrence: task.recurrence ?? null,
        reminder_time: task.reminder_time ?? null,
        version: 1,
        created_at: nowIso,
        subtasks: (subtasks || []).map((st, idx) => ({
          id: `temp-subtask-${tempId}-${idx}`,
          task_id: tempId,
          user_id: userId,
          title: st.title || '',
          completed: st.completed ?? false,
          order_index: st.order_index ?? idx,
          created_at: nowIso,
          updated_at: nowIso,
        })),
        tags: optimisticTags || [],
      }
      setTasks((prev) => [...prev, optimisticTask])
      onQueueOffline({
        action: 'create',
        table: 'tasks',
        data: {
          p_task: { ...cleanTask, id: tempId },
          p_subtasks: subtasks || [],
          p_tag_ids: _tagIds || [],
        },
      })
      return { data: optimisticTask, error: null }
    }
    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return { error: 'Not authenticated' }

      // Clean task object - remove undefined values
      const cleanTask = Object.fromEntries(
        Object.entries({ ...task, user_id: user.id }).filter(([, v]) => v !== undefined)
      )

      const { data, error } = await supabase.rpc('create_task', {
        p_task: cleanTask,
        p_subtasks: subtasks || [],
        p_tag_ids: _tagIds || [],
      })

      if (error) {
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
        setTasks(prevTasks =>
          prevTasks.some(t => t.id === enrichedTask.id) ? prevTasks : [...prevTasks, enrichedTask]
        )
      }

      return { data, error }
    } catch (err) {
      return { data: null, error: err }
    }
  }

  const updateTask = async (
    id: string,
    updates: Partial<Task>,
    subtasks?: Array<{ title: string; completed: boolean; order_index: number }>,
    _tagIds?: string[],
    optimisticTags?: import('@/types').Tag[]
  ) => {
    if (userId === DEMO_USER_ID && isDemoModeAllowed()) {
      const nextAll = loadDemoTasks().map((t) =>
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
      saveDemoTasks(nextAll)
      const updated = nextAll.find((t) => t.id === id) || null
      setTasks((prev) => prev.map((t) => (t.id === id && updated ? updated : t)))
      return { data: updated, error: null }
    }
    // Capture state for potential rollback
    const previousTasks = tasksRef.current
    const targetTask = tasksRef.current.find(t => t.id === id)
    const { version: requestedVersion, ...patchWithoutVersion } = updates
    const expectedVersion = requestedVersion ?? targetTask?.version ?? 1

    const optimisticPatch: Partial<Task> = {
      ...patchWithoutVersion,
      ...(optimisticTags !== undefined ? { tags: optimisticTags } : {}),
      ...(subtasks !== undefined
        ? {
            subtasks: subtasks.map((st, idx) => ({
              id: `optimistic-sub-${id}-${idx}`,
              task_id: id,
              title: st.title,
              completed: st.completed,
              order_index: st.order_index,
              created_at: new Date().toISOString(),
            })),
          }
        : {}),
    }

    // Optimistic update
    setTasks(prevTasks =>
      prevTasks.map(task =>
        task.id === id ? { ...task, ...optimisticPatch } : task
      )
    )

    if (typeof navigator !== 'undefined' && !navigator.onLine && onQueueOffline) {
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
      onQueueOffline({
        action: 'update',
        table: 'tasks',
        baseSnapshot,
        data: {
          p_id: id,
          p_expected_version: expectedVersion,
          p_patch: patchWithoutVersion,
          p_subtasks: subtasks ?? null,
          p_tag_ids: _tagIds ?? null,
        },
      })
      return { data: targetTask ? { ...targetTask, ...optimisticPatch } : null, error: null }
    }

    try {
      const { data, error } = await supabase.rpc('update_task', {
        p_id: id,
        p_expected_version: expectedVersion,
        p_patch: patchWithoutVersion,
        p_subtasks: subtasks ?? null,
        p_tag_ids: _tagIds ?? null,
      })

      // Revert on error (targeted per-task rollback so concurrent edits are preserved)
      if (error) {
        if (targetTask) {
          setTasks(prevTasks => prevTasks.map(t => (t.id === id ? targetTask : t)))
        } else {
          setTasks(previousTasks)
        }
        return { data: null, error }
      }

      if (data) {
        const updated = data as Task
        tasksRef.current = tasksRef.current.map(t => (t.id === id ? { ...t, ...updated } : t))
        setTasks(prevTasks =>
          prevTasks.map(t => (t.id === id ? { ...t, ...updated } : t))
        )
      }

      return { data, error: null }
    } catch (err) {
      if (targetTask) {
        setTasks(prevTasks => prevTasks.map(t => (t.id === id ? targetTask : t)))
      } else {
        setTasks(previousTasks)
      }
      return { data: null, error: err }
    }
  }

  const deleteTask = async (id: string) => {
    if (userId === DEMO_USER_ID && isDemoModeAllowed()) {
      saveDemoTasks(loadDemoTasks().filter((t) => t.id !== id))
      setTasks((prev) => prev.filter((t) => t.id !== id))
      return { error: null }
    }
    if (inFlightDeletes.current.has(id)) {
      return { error: 'Delete already in progress' }
    }
    inFlightDeletes.current.add(id)

    // Optimistically remove from local state
    const opScopeGen = viewScopeGeneration.current
    const previousTask = tasksRef.current.find(t => t.id === id)
    setTasks(prevTasks => prevTasks.filter(task => task.id !== id))

    if (typeof navigator !== 'undefined' && !navigator.onLine && onQueueOffline) {
      inFlightDeletes.current.delete(id)
      onQueueOffline({
        action: 'delete',
        table: 'tasks',
        data: {
          p_id: id,
          p_expected_version: previousTask?.version ?? 1,
        },
      })
      return { error: null }
    }

    try {
      const { error } = await supabase.rpc('delete_task', {
        p_id: id,
        p_expected_version: previousTask?.version ?? 1,
      })

      // Targeted rollback on error: re-insert only if still in the same view scope
      if (error) {
        if (previousTask && viewScopeGeneration.current === opScopeGen) {
          setTasks(prevTasks => {
            if (prevTasks.some(t => t.id === id)) return prevTasks
            return [...prevTasks, previousTask]
          })
        }
        onErrorRef.current?.(
          (error as { code?: string }).code === 'PT409'
            ? 'Task was modified elsewhere. Please refresh.'
            : 'Failed to delete task.'
        )
      }

      return { error }
    } catch (err) {
      if (previousTask && viewScopeGeneration.current === opScopeGen) {
        setTasks(prevTasks => {
          if (prevTasks.some(t => t.id === id)) return prevTasks
          return [...prevTasks, previousTask]
        })
      }
      onErrorRef.current?.('Failed to delete task.')
      return { error: err }
    } finally {
      inFlightDeletes.current.delete(id)
    }
  }

  const toggleTaskComplete = async (id: string, completed: boolean) => {
    if (userId === DEMO_USER_ID && isDemoModeAllowed()) {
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
          const nextTask: Task = {
            ...updated,
            id: `demo-task-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            date: nextDate,
            completed: false,
            recurrence_parent_id: parentId,
            reminder_time: nextReminderTime,
            reminder_enabled: updated.reminder_enabled ?? Boolean(nextReminderTime),
            created_at: new Date().toISOString(),
            subtasks: updated.subtasks?.map((st) => ({ ...st, completed: false })),
          }
          nextAll = [...nextAll, nextTask]
          setTasks((prev) => [...prev.map((t) => (t.id === id ? updated : t)), nextTask])
        } else {
          setTasks((prev) => prev.map((t) => (t.id === id ? updated : t)))
        }
      } else {
        setTasks((prev) => prev.map((t) => (t.id === id && updated ? updated : t)))
      }

      saveDemoTasks(nextAll)
      return { data: updated, error: null }
    }
    // Component-level memory mutex preventing concurrent toggles within the same session/tab
    if (inFlightToggles.current.has(id)) {
      return { error: 'Action already in progress' }
    }
    inFlightToggles.current.add(id)

    try {
      // Find the task to check if it's recurring
      const task = tasksRef.current.find(t => t.id === id)
      const previousTask = task ? { ...task } : null

      // Optimistic update
      setTasks(prev => prev.map(t => (t.id === id ? { ...t, completed } : t)))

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

      if (typeof navigator !== 'undefined' && !navigator.onLine && onQueueOffline) {
        if (completed && nextTaskPayload && task && parentId) {
          const nextDate = String(nextTaskPayload.date)
          const provisionalId = `offline-next-${parentId}-${nextDate}`
          setTasks((prev) => {
            const alreadyPresent = prev.some(
              (t) =>
                t.id === provisionalId ||
                (t.recurrence_parent_id === parentId && t.date === nextDate)
            )
            if (alreadyPresent) return prev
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
            const next = [...prev, provisionalTask]
            tasksRef.current = next
            return next
          })
        } else if (!completed && parentId) {
          const provisionalPrefix = `offline-next-${parentId}-`
          setTasks((prev) => {
            const next = prev.filter((t) => !t.id.startsWith(provisionalPrefix))
            tasksRef.current = next
            return next
          })
        }

        onQueueOffline({
          action: 'update',
          table: 'tasks',
          data: {
            rpc: 'toggle_task_complete',
            p_id: id,
            p_expected_version: task?.version ?? 1,
            p_completed: completed,
            p_next_task: nextTaskPayload,
          },
        })
        return { error: null }
      }

      const { data, error } = await supabase.rpc('toggle_task_complete', {
        p_id: id,
        p_expected_version: task?.version ?? 1,
        p_completed: completed,
        p_next_task: nextTaskPayload,
      })

      if (error) {
        if (previousTask) {
          setTasks(prev => prev.map(t => (t.id === id ? previousTask : t)))
        }
        if ((error as { code?: string }).code === 'PT409') {
          onErrorRef.current?.('Task was modified elsewhere. Please refresh.')
        } else {
          onErrorRef.current?.('Failed to update task completion.')
        }
        return { error }
      }

      if (data) {
        setTasks(prev =>
          prev.map(t =>
            t.id === id ? { ...(data as Task), subtasks: t.subtasks, tags: t.tags } : t
          )
        )
      }

      if (!completed && task?.recurrence && task.recurrence !== 'none' && parentId) {
        // Safe uncheck: preserve future occurrence and user customizations to prevent data loss.
        onInfoRef.current?.('Task reopened. Upcoming scheduled occurrence remains on your calendar.')
      }

      return { data: data as Task | null, error: null }
    } catch (err) {
      const task = tasksRef.current.find(t => t.id === id)
      if (task) {
        setTasks(prev => prev.map(t => (t.id === id ? { ...t, completed: !completed } : t)))
      }
      onErrorRef.current?.('Failed to update task completion.')
      return { error: err }
    } finally {
      inFlightToggles.current.delete(id)
    }
  }

  const reorderTasks = async (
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

    // Capture operation sequence id to guard against stale rollbacks from out-of-order responses
    const opId = ++reorderOpCount.current
    const opScopeGen = viewScopeGeneration.current

    // 1. Optimistic update
    setTasks(reorderResult.nextTasks)

    if (userId === DEMO_USER_ID && isDemoModeAllowed()) {
      const reorderedById = new Map(reorderResult.nextTasks.map((t) => [t.id, t]))
      saveDemoTasks(loadDemoTasks().map((t) => reorderedById.get(t.id) ?? t))
      return { error: null }
    }

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setTasks(previousTasks)
      onErrorRef.current?.('Reordering tasks requires an internet connection.')
      return { error: new Error('Offline') }
    }

    // 2. Persist changed tasks via atomic OCC RPC
    try {
      const occUpdates = reorderResult.updatedTasks.map(u => {
        const current = tasksRef.current.find(t => t.id === u.id)
        return {
          ...u,
          expected_version: current?.version ?? 1,
        }
      })
      const { error: rpcError } = await supabase.rpc('reorder_tasks_occ', {
        p_updates: occUpdates,
      })
      if (rpcError) throw rpcError

      const expectedById = new Map(occUpdates.map(u => [u.id, u.expected_version]))
      setTasks(prevTasks =>
        prevTasks.map(t => {
          const expected = expectedById.get(t.id)
          if (expected !== undefined && (t.version ?? 1) === expected) {
            return { ...t, version: expected + 1 }
          }
          return t
        })
      )
      return { error: null }
    } catch (err) {
      console.error('Failed to persist task reorder, reconciling with server:', err)

      // Crucial Safety Constraint: If a newer reorder operation has already started,
      // never reconcile or rollback from this older in-flight failure, as doing so would
      // overwrite newer valid user state.
      if (opId !== reorderOpCount.current) {
        return { error: err }
      }

      const syncResult = await fetchTasks({ background: true })

      // If server reconciliation failed (e.g. offline) and no newer reorder started,
      // safely rollback to previousTasks only if still in the same view scope.
      if (opId === reorderOpCount.current && viewScopeGeneration.current === opScopeGen) {
        if (!syncResult?.success) {
          setTasks(previousTasks)
        }
      }

      onErrorRef.current?.('Failed to reorder tasks. Re-syncing with server.')
      return { error: err }
    }
  }

  return {
    tasks,
    loading,
    fetchError,
    realtimeTick,
    createTask,
    updateTask,
    deleteTask,
    toggleTaskComplete,
    reorderTasks,
    refetch: fetchTasks,
    fetchTaskSubtasks,
  }
}
