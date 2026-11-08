import { useState, useEffect, useCallback, useRef } from 'react'
import { supabase } from '@/lib/supabase'
import { Task, Tag, Subtask } from '@/types'
import { startOfWeek, endOfWeek, format } from 'date-fns'
import { applyRealtimeEvent } from '@/lib/realtimeTasks'
import { calculateNextDate, calculateNextReminderTime } from '@/utils/recurrence'
import { reorderColumnTasks } from '@/utils/dndUtils'

export function useTasks(
  weekStart: Date,
  searchQuery?: string,
  onError?: (message: string) => void,
  onInfo?: (message: string) => void
) {
  const [tasks, setTasksState] = useState<Task[]>([])
  const [loading, setLoading] = useState(true)

  const tasksRef = useRef<Task[]>([])

  const setTasks = useCallback((action: Task[] | ((prev: Task[]) => Task[])) => {
    setTasksState((prev) => {
      const next = typeof action === 'function' ? action(prev) : action;
      tasksRef.current = next;
      return next;
    });
  }, []);

  const weekEnd = endOfWeek(weekStart, { weekStartsOn: 1 })
  const startDate = format(startOfWeek(weekStart, { weekStartsOn: 1 }), 'yyyy-MM-dd')
  const endDate = format(weekEnd, 'yyyy-MM-dd')

  const startDateRef = useRef(startDate)
  startDateRef.current = startDate

  const endDateRef = useRef(endDate)
  endDateRef.current = endDate

  const searchQueryRef = useRef(searchQuery)
  searchQueryRef.current = searchQuery

  const reorderOpCount = useRef(0)

  const fetchTasks = useCallback(async (options?: { abortSignal?: AbortSignal; background?: boolean }): Promise<{ success: boolean; error?: unknown }> => {
    try {
      if (!options?.background) setLoading(true)
      const fetchOpId = reorderOpCount.current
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

      // If searching, filter by search term, otherwise filter by week
      if (searchQuery) {
        // Safely escape quotes for the Supabase .or() syntax
        const safeQuery = searchQuery.replace(/"/g, '""')
        query = query.or(`title.ilike."%${safeQuery}%",description.ilike."%${safeQuery}%"`)
      } else {
        query = query.gte('date', startDate).lte('date', endDate)
      }

      const { data, error } = await query

      if (options?.abortSignal?.aborted) return { success: false, error: new Error('Aborted') }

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
      return { success: true }
    } catch (error) {
      if (options?.abortSignal?.aborted) return { success: false, error }
      console.error('Error fetching tasks:', error instanceof Error ? error.message : 'Unknown error')
      onError?.('Failed to load tasks. Please refresh the page.')
      return { success: false, error }
    } finally {
      if (!options?.abortSignal?.aborted && !options?.background) {
        setLoading(false)
      }
    }
  }, [startDate, endDate, searchQuery, onError, setTasks])

  const inFlightTags = useRef<Set<string>>(new Set())
  const inFlightToggles = useRef<Set<string>>(new Set())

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
            event: '*',
            schema: 'public',
            table: 'subtasks'
          },
          handleSubtaskPayload
        )
        .subscribe((status, err) => {
          if (status === 'CHANNEL_ERROR') {
            console.error('Realtime tasks subscription error:', err)
            onErrorRef.current?.('Realtime connection error. Please refresh the page.')
          }
        })
    };

    setupSubscription();

    return () => {
      isMounted = false;
      if (channel) supabase.removeChannel(channel)
    }
  }, [setTasks, fetchTaskTags, fetchTaskSubtasks])

  const createTask = async (task: Omit<Task, 'id' | 'user_id' | 'created_at'>) => {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { error: 'Not authenticated' }

    // Clean task object - remove undefined values
    const cleanTask = Object.fromEntries(
      Object.entries({ ...task, user_id: user.id }).filter(([, v]) => v !== undefined)
    )

    const { data, error } = await supabase
      .from('tasks')
      .insert(cleanTask)
      .select()
      .single()

    if (error) {
      console.error('Error creating task:', {
        message: error.message,
        code: (error as { code?: string }).code,
      })
    }

    if (!error && data) {
      // Optimistically add to local state
      setTasks(prevTasks => [...prevTasks, data])
    }

    return { data, error }
  }

  const updateTask = async (id: string, updates: Partial<Task>) => {
    // Capture state for potential rollback
    const previousTasks = tasksRef.current;

    // Optimistic update
    setTasks(prevTasks =>
      prevTasks.map(task =>
        task.id === id ? { ...task, ...updates } : task
      )
    )
    
    const { data, error } = await supabase
      .from('tasks')
      .update(updates)
      .eq('id', id)
      .select()
      .single()

    // Revert on error
    if (error) {
      setTasks(previousTasks)
    }

    return { data, error }
  }

  const deleteTask = async (id: string) => {
    // Optimistically remove from local state
    const previousTasks = tasksRef.current
    setTasks(prevTasks => prevTasks.filter(task => task.id !== id))
    
    const { error } = await supabase
      .from('tasks')
      .delete()
      .eq('id', id)

    // Revert on error
    if (error) {
      setTasks(previousTasks)
    }

    return { error }
  }

  const toggleTaskComplete = async (id: string, completed: boolean) => {
    // Component-level memory mutex preventing concurrent toggles within the same session/tab
    if (inFlightToggles.current.has(id)) {
      return { error: 'Action already in progress' }
    }
    inFlightToggles.current.add(id)

    try {
      // Find the task to check if it's recurring
      const task = tasksRef.current.find(t => t.id === id)

      // Call updateTask which handles the optimistic update and rollback securely
      const result = await updateTask(id, { completed })

      if (result.error) return result

      const parentId = task?.recurrence_parent_id || task?.id

      // If task is being completed AND has recurrence, create next instance
      if (completed && task?.recurrence && task.recurrence !== 'none') {
        const nextDate = calculateNextDate(task.date, task.recurrence)
        const nextReminderTime = calculateNextReminderTime(nextDate, task.reminder_time)

        const { data: { user } } = await supabase.auth.getUser()
        if (user && parentId) {
          // Idempotency check: don't spawn if uncompleted child already exists on nextDate
          const { data: existingChildren, error: queryError } = await supabase
            .from('tasks')
            .select('id, completed')
            .eq('recurrence_parent_id', parentId)
            .eq('date', nextDate)
            .limit(1)

          if (queryError) {
            console.error('Failed to verify existing recurrence instances:', queryError)
            onErrorRef.current?.('Failed to verify recurring task schedule. Please check your connection.')
            return { error: queryError }
          }

          if (!existingChildren || existingChildren.length === 0) {
            // Create the next recurring task
            const { data: insertedTask, error: insertError } = await supabase
              .from('tasks')
              .insert([{
                user_id: user.id,
                title: task.title,
                description: task.description,
                date: nextDate,
                completed: false,
                order_index: task.order_index,
                recurrence: task.recurrence,
                recurrence_parent_id: parentId,
                priority: task.priority,
                reminder_time: nextReminderTime,
                reminder_enabled: task.reminder_enabled ?? (nextReminderTime ? true : false),
              }])
              .select('id')
              .single()

            if (insertError) {
              console.error('Failed to spawn next recurring task, reverting completion:', insertError)
              // Roll back original task completion to preserve series integrity
              const { error: rollbackError } = await supabase
                .from('tasks')
                .update({ completed: false })
                .eq('id', id)

              if (rollbackError) {
                console.error('CRITICAL: Rollback failed after recurrence insert failure. Database may be inconsistent:', {
                  insertError,
                  rollbackError,
                })
                onErrorRef.current?.('Critical: Failed to schedule next recurrence, and could not revert task completion. The database may be inconsistent. Please refresh.')
                return { error: rollbackError }
              }

              setTasks(prev => prev.map(t => t.id === id ? { ...t, completed: false } : t))
              onErrorRef.current?.('Failed to schedule next recurrence. Task completion was reverted.')
              return { error: insertError }
            }

            if (insertedTask) {
              // Copy subtasks if present (schema has task_id, title, completed, order_index; NO user_id column)
              if (task.subtasks && task.subtasks.length > 0) {
                const { error: stErr } = await supabase.from('subtasks').insert(
                  task.subtasks.map((st, idx) => ({
                    task_id: insertedTask.id,
                    title: st.title,
                    completed: false,
                    order_index: st.order_index ?? idx,
                  }))
                )

                if (stErr) {
                  console.error('Failed to copy subtasks to recurring task:', stErr)
                  onErrorRef.current?.('Recurring task scheduled, but subtasks could not be copied.')
                }
              }

              // Copy tags if present
              if (task.tags && task.tags.length > 0) {
                const { error: tagErr } = await supabase.from('task_tags').insert(
                  task.tags.map(tag => ({
                    task_id: insertedTask.id,
                    tag_id: tag.id,
                  }))
                )

                if (tagErr) {
                  console.error('Failed to copy tags to recurring task:', tagErr)
                  onErrorRef.current?.('Recurring task scheduled, but tags could not be copied.')
                }
              }
            }
          }
        }
      } else if (!completed && task?.recurrence && task.recurrence !== 'none' && parentId) {
        // Safe uncheck: preserve future occurrence and user customizations to prevent data loss.
        // Idempotency check prevents duplicate creation on subsequent completions.
        onInfoRef.current?.('Task reopened. Upcoming scheduled occurrence remains on your calendar.')
      }

      return result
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

    // 1. Optimistic update
    setTasks(reorderResult.nextTasks)

    // 2. Persist changed tasks in parallel
    try {
      const updatePromises = reorderResult.updatedTasks.map(u =>
        supabase
          .from('tasks')
          .update({
            order_index: u.order_index,
            date: u.date,
            reminder_time: u.reminder_time,
          })
          .eq('id', u.id)
      )
      const results = await Promise.all(updatePromises)
      const firstError = results.find(r => r.error)?.error
      if (firstError) throw firstError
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
      // safely rollback to previousTasks to prevent staying stuck in optimistic state.
      if (opId === reorderOpCount.current) {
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
    createTask,
    updateTask,
    deleteTask,
    toggleTaskComplete,
    reorderTasks,
    refetch: fetchTasks,
    fetchTaskSubtasks,
  }
}
