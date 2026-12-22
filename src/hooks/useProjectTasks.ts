import { useEffect, useMemo, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { DEMO_USER_ID, isDemoModeAllowed, loadDemoTasks } from '@/lib/demoMode'
import { chunkArray, sortSubtasks } from '@/utils/taskSlices'
import { deduplicateTasks } from '@/utils/projectsAndGoals'
import type { Tag, Task } from '@/types'

const PROJECT_TASK_CHUNK_SIZE = 50
export const MAX_PROJECT_TASK_IDS = 500

type RawTaskRow = Task & {
  task_tags?: Array<{ tags?: Tag | null }>
}

function hydrateRow(row: RawTaskRow): Task {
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

export interface UseProjectTasksResult {
  /** Complete deduplicated task list covering all mapped project task IDs + live slices. */
  projectTasks: Task[]
  loading: boolean
  error: string | null
  /** True when `taskProjectMap` exceeds MAX_PROJECT_TASK_IDS so counts may be incomplete. */
  isTruncated: boolean
  /** Total number of task IDs mapped in `taskProjectMap`. */
  totalMappedCount: number
  /** Optimistically patch a fetched out-of-slice task (e.g., completion toggle from ProjectsView). */
  patchProjectTask: (taskId: string, patch: Partial<Task>) => void
}

const EMPTY_TASKS: Task[] = []

/**
 * Fetches tasks referenced by `taskProjectMap` across ALL dates (including future
 * weeks created from Project Templates and past/unscheduled tasks) without loading
 * the user's entire task history. Live slice tasks take precedence over fetched
 * snapshots so optimistic updates and synced tags stay immediately visible.
 *
 * Uses stable string dependency keys and referential no-op state setters to avoid
 * unnecessary re-renders or React update loops.
 */
export function useProjectTasks(
  userId: string | null | undefined,
  taskProjectMap: Record<string, string>,
  liveSliceTasks: Task[]
): UseProjectTasksResult {
  const [fetchedTasks, setFetchedTasks] = useState<Task[]>(EMPTY_TASKS)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [isTruncated, setIsTruncated] = useState(false)

  const mappedIds = useMemo(
    () => Object.keys(taskProjectMap).sort(),
    [taskProjectMap]
  )
  const mappedIdsKey = mappedIds.join(',')
  const totalMappedCount = mappedIds.length

  const missingIdsKey = useMemo(() => {
    if (!mappedIdsKey) return ''
    const liveIds = new Set(liveSliceTasks.map((t) => t.id))
    const capped =
      mappedIds.length > MAX_PROJECT_TASK_IDS
        ? mappedIds.slice(0, MAX_PROJECT_TASK_IDS)
        : mappedIds
    return capped.filter((id) => !liveIds.has(id)).join(',')
  }, [mappedIds, mappedIdsKey, liveSliceTasks])

  useEffect(() => {
    if (!userId || !mappedIdsKey) {
      setFetchedTasks((prev) => (prev.length === 0 ? prev : EMPTY_TASKS))
      setLoading((prev) => (prev ? false : prev))
      setError((prev) => (prev === null ? prev : null))
      setIsTruncated((prev) => (prev ? false : prev))
      return
    }

    const truncated = totalMappedCount > MAX_PROJECT_TASK_IDS
    setIsTruncated((prev) => (prev === truncated ? prev : truncated))

    // Local Demo Mode: read directly from demo task store (always authoritative for demo user)
    if (isDemoModeAllowed() && userId === DEMO_USER_ID) {
      const targetIds = truncated ? mappedIds.slice(0, MAX_PROJECT_TASK_IDS) : mappedIds
      const targetSet = new Set(targetIds)
      const demoTasks = loadDemoTasks().filter((t) => targetSet.has(t.id))
      setFetchedTasks(demoTasks)
      setLoading((prev) => (prev ? false : prev))
      setError((prev) => (prev === null ? prev : null))
      return
    }

    const missingIds = missingIdsKey ? missingIdsKey.split(',').filter(Boolean) : []
    if (missingIds.length === 0) {
      setLoading((prev) => (prev ? false : prev))
      setError((prev) => (prev === null ? prev : null))
      return
    }

    const controller = new AbortController()
    let active = true
    setLoading(true)
    setError(null)

    const fetchChunks = async () => {
      try {
        const chunks = chunkArray(missingIds, PROJECT_TASK_CHUNK_SIZE)
        const collected: Task[] = []

        for (const chunk of chunks) {
          if (!active || controller.signal.aborted) return
          const { data, error: queryError } = await supabase
            .from('tasks')
            .select('*, subtasks(*), task_tags(tags(*))')
            .eq('user_id', userId)
            .in('id', chunk)
            .abortSignal(controller.signal)

          if (queryError) throw queryError
          if (Array.isArray(data)) {
            collected.push(...(data as RawTaskRow[]).map(hydrateRow))
          }
        }

        if (!active || controller.signal.aborted) return
        setFetchedTasks(collected)
      } catch (err) {
        if (!active || controller.signal.aborted) return
        const msg = err instanceof Error ? err.message : 'Failed to load project tasks'
        setError(msg)
      } finally {
        if (active && !controller.signal.aborted) {
          setLoading(false)
        }
      }
    }

    void fetchChunks()

    return () => {
      active = false
      controller.abort()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, mappedIdsKey, missingIdsKey, totalMappedCount])

  const projectTasks = useMemo(
    // Live slice tasks come first so optimistic edits/toggles/tags always win
    () => (fetchedTasks.length === 0 ? liveSliceTasks : deduplicateTasks([...liveSliceTasks, ...fetchedTasks])),
    [liveSliceTasks, fetchedTasks]
  )

  const patchProjectTask = (taskId: string, patch: Partial<Task>) => {
    setFetchedTasks((prev) =>
      prev.some((t) => t.id === taskId)
        ? prev.map((t) => (t.id === taskId ? { ...t, ...patch } : t))
        : prev
    )
  }

  return { projectTasks, loading, error, isTruncated, totalMappedCount, patchProjectTask }
}
