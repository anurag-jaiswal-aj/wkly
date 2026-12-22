import { useState, useEffect, useRef, useMemo, useCallback, type MutableRefObject } from 'react'
import { Tag, Task } from '@/types'
import { supabase } from '@/lib/supabase'
import { DEMO_USER_ID, isDemoModeAllowed, loadDemoTasks } from '@/lib/demoMode'
import {
  applyTaskPatchToList,
  attachAbortSignal,
  detachSubtreeFromList,
  doesRangeCoverDate,
  doesRangeCoverWeek,
  getLocalDateStr,
  getWeekBounds,
  mergeOverdueTasks,
  sortSubtasks,
  upsertTaskInList,
} from '@/utils/taskSlices'

function combineSliceTaskRefs(todayList: Task[], overdueList: Task[]): Task[] {
  const byId = new Map<string, Task>()
  for (const t of overdueList) byId.set(t.id, t)
  for (const t of todayList) {
    const existing = byId.get(t.id)
    if (!existing) {
      byId.set(t.id, t)
    } else if (
      typeof t.version === 'number' &&
      typeof existing.version === 'number' &&
      t.version < existing.version
    ) {
      continue
    } else {
      byId.set(t.id, {
        ...existing,
        ...t,
        tags: t.tags !== undefined ? t.tags : existing.tags,
        subtasks: t.subtasks !== undefined ? t.subtasks : existing.subtasks,
      })
    }
  }
  return Array.from(byId.values())
}

const SLICE_PAGE_SIZE = 500
const MAX_SLICE_PAGES = 10

type RawTaskRow = Task & {
  task_tags?: Array<{ tags?: Tag | null }>
}

function hydrateJoinedTask(row: RawTaskRow): Task {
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

interface UseTaskSlicesOptions {
  userId?: string | null
  primaryTasks: Task[]
  startDate: string
  endDate: string
  searchQuery?: string
  weekStart: Date
  focusMode: boolean
  statsOpen: boolean
  realtimeTick?: number
  externalSliceRef?: MutableRefObject<Task[]>
}

export function useTaskSlices({
  userId,
  primaryTasks,
  startDate,
  endDate,
  searchQuery,
  weekStart,
  focusMode,
  statsOpen,
  realtimeTick = 0,
  externalSliceRef,
}: UseTaskSlicesOptions) {
  const [todayStr, setTodayStr] = useState(() => getLocalDateStr())
  const { weekStartStr, weekEndStr } = useMemo(() => getWeekBounds(weekStart), [weekStart])

  // Track midnight rollovers, tab visibility, and online recovery reactively
  useEffect(() => {
    const syncToday = () => {
      const current = getLocalDateStr()
      setTodayStr((prev) => (prev === current ? prev : current))
    }
    syncToday()

    let timeoutId: ReturnType<typeof setTimeout> | null = null
    const scheduleNextMidnight = () => {
      const now = new Date()
      const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 1)
      const delay = Math.max(1000, nextMidnight.getTime() - now.getTime())
      timeoutId = setTimeout(() => {
        syncToday()
        scheduleNextMidnight()
      }, delay)
    }
    scheduleNextMidnight()

    const handleVisibility = () => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        syncToday()
      }
    }
    const handleOnline = () => {
      syncToday()
      setManualRefreshTick((tick) => tick + 1)
    }

    window.addEventListener('visibilitychange', handleVisibility)
    window.addEventListener('focus', syncToday)
    window.addEventListener('online', handleOnline)
    return () => {
      if (timeoutId) clearTimeout(timeoutId)
      window.removeEventListener('visibilitychange', handleVisibility)
      window.removeEventListener('focus', syncToday)
      window.removeEventListener('online', handleOnline)
    }
  }, [])

  const primaryCoversToday = useMemo(
    () => doesRangeCoverDate(startDate, endDate, todayStr, searchQuery),
    [startDate, endDate, todayStr, searchQuery]
  )

  const primaryCoversWeek = useMemo(
    () => doesRangeCoverWeek(startDate, endDate, weekStart, searchQuery),
    [startDate, endDate, weekStart, searchQuery]
  )

  const [fetchedTodayTasks, setFetchedTodayTasks] = useState<Task[]>([])
  const [fetchedWeekStatsTasks, setFetchedWeekStatsTasks] = useState<Task[]>([])
  const [fetchedOverdueTasks, setFetchedOverdueTasks] = useState<Task[]>([])
  const fetchedTodayRef = useRef<Task[]>([])
  const fetchedOverdueRef = useRef<Task[]>([])
  const sliceTasksRef = useRef<Task[]>([])
  const [deletedTombstones, setDeletedTombstones] = useState<ReadonlySet<string>>(() => new Set())
  const deletedTombstonesRef = useRef<Set<string>>(new Set())
  const [manualRefreshTick, setManualRefreshTick] = useState(0)
  const [resolvedTodayKey, setResolvedTodayKey] = useState<string | null>(null)
  const [fetchingToday, setFetchingToday] = useState(false)
  const resolvedTodayKeyRef = useRef<string | null>(null)
  const todayFetchSeqRef = useRef(0)
  const weekFetchSeqRef = useRef(0)
  const overdueFetchSeqRef = useRef(0)

  const applyTodaySnapshot = useCallback((next: Task[]) => {
    fetchedTodayRef.current = next
    const combined = combineSliceTaskRefs(next, fetchedOverdueRef.current)
    sliceTasksRef.current = combined
    if (externalSliceRef) externalSliceRef.current = combined
    setFetchedTodayTasks(next)
  }, [externalSliceRef])

  const applyOverdueSnapshot = useCallback((next: Task[]) => {
    fetchedOverdueRef.current = next
    const combined = combineSliceTaskRefs(fetchedTodayRef.current, next)
    sliceTasksRef.current = combined
    if (externalSliceRef) externalSliceRef.current = combined
    setFetchedOverdueTasks(next)
  }, [externalSliceRef])

  // Clear slice caches and tombstones on user change
  useEffect(() => {
    todayFetchSeqRef.current += 1
    weekFetchSeqRef.current += 1
    overdueFetchSeqRef.current += 1
    deletedTombstonesRef.current = new Set()
    setDeletedTombstones(new Set())
    resolvedTodayKeyRef.current = null
    setResolvedTodayKey(null)
    setFetchingToday(false)
    fetchedTodayRef.current = []
    fetchedOverdueRef.current = []
    sliceTasksRef.current = []
    if (externalSliceRef) externalSliceRef.current = []
    setFetchedTodayTasks([])
    setFetchedWeekStatsTasks([])
    setFetchedOverdueTasks([])
  }, [userId, externalSliceRef])

  const applySlicePatch = useCallback((id: string, patch: Partial<Task>) => {
    setFetchedTodayTasks((prev) => {
      const next = applyTaskPatchToList(prev, id, patch)
      fetchedTodayRef.current = next
      const combined = combineSliceTaskRefs(next, fetchedOverdueRef.current)
      sliceTasksRef.current = combined
      if (externalSliceRef) externalSliceRef.current = combined
      return next
    })
    setFetchedWeekStatsTasks((prev) => applyTaskPatchToList(prev, id, patch))
    setFetchedOverdueTasks((prev) => {
      const next = applyTaskPatchToList(prev, id, patch)
      fetchedOverdueRef.current = next
      const combined = combineSliceTaskRefs(fetchedTodayRef.current, next)
      sliceTasksRef.current = combined
      if (externalSliceRef) externalSliceRef.current = combined
      return next
    })
  }, [externalSliceRef])

  const upsertSliceTask = useCallback(
    (task: Task, options?: { allowLowerVersion?: boolean }) => {
      // Never resurrect a task while a deletion tombstone is active
      if (deletedTombstonesRef.current.has(task.id)) {
        return
      }

      setFetchedTodayTasks((prev) => {
        const next =
          task.date === todayStr
            ? upsertTaskInList(prev, task, options)
            : prev.filter((t) => t.id !== task.id)
        fetchedTodayRef.current = next
        const combined = combineSliceTaskRefs(next, fetchedOverdueRef.current)
        sliceTasksRef.current = combined
        if (externalSliceRef) externalSliceRef.current = combined
        return next
      })
      setFetchedWeekStatsTasks((prev) =>
        task.date >= weekStartStr && task.date <= weekEndStr
          ? upsertTaskInList(prev, task, options)
          : prev.filter((t) => t.id !== task.id)
      )
      setFetchedOverdueTasks((prev) => {
        const next =
          !task.completed && task.date < todayStr
            ? upsertTaskInList(prev, task, options)
            : prev.filter((t) => t.id !== task.id)
        fetchedOverdueRef.current = next
        const combined = combineSliceTaskRefs(fetchedTodayRef.current, next)
        sliceTasksRef.current = combined
        if (externalSliceRef) externalSliceRef.current = combined
        return next
      })
    },
    [todayStr, weekStartStr, weekEndStr, externalSliceRef]
  )

  const replaceSliceTaskId = useCallback((oldId: string, newTask: Task) => {
    const isDeleted =
      deletedTombstonesRef.current.has(oldId) || deletedTombstonesRef.current.has(newTask.id)

    setFetchedTodayTasks((prev) => {
      const filtered = prev.filter((t) => t.id !== oldId && t.id !== newTask.id)
      const next = !isDeleted && newTask.date === todayStr ? upsertTaskInList(filtered, newTask) : filtered
      fetchedTodayRef.current = next
      const combined = combineSliceTaskRefs(next, fetchedOverdueRef.current)
      sliceTasksRef.current = combined
      if (externalSliceRef) externalSliceRef.current = combined
      return next
    })
    setFetchedWeekStatsTasks((prev) => {
      const filtered = prev.filter((t) => t.id !== oldId && t.id !== newTask.id)
      return !isDeleted && newTask.date >= weekStartStr && newTask.date <= weekEndStr
        ? upsertTaskInList(filtered, newTask)
        : filtered
    })
    setFetchedOverdueTasks((prev) => {
      const filtered = prev.filter((t) => t.id !== oldId && t.id !== newTask.id)
      const next =
        !isDeleted && !newTask.completed && newTask.date < todayStr
          ? upsertTaskInList(filtered, newTask)
          : filtered
      fetchedOverdueRef.current = next
      const combined = combineSliceTaskRefs(fetchedTodayRef.current, next)
      sliceTasksRef.current = combined
      if (externalSliceRef) externalSliceRef.current = combined
      return next
    })
  }, [todayStr, weekStartStr, weekEndStr, externalSliceRef])

  const removeSliceTask = useCallback((id: string) => {
    if (!deletedTombstonesRef.current.has(id)) {
      const nextSet = new Set(deletedTombstonesRef.current)
      nextSet.add(id)
      deletedTombstonesRef.current = nextSet
      setDeletedTombstones(nextSet)
    }
    setFetchedTodayTasks((prev) => {
      const next = prev.filter((t) => t.id !== id)
      fetchedTodayRef.current = next
      const combined = combineSliceTaskRefs(next, fetchedOverdueRef.current)
      sliceTasksRef.current = combined
      if (externalSliceRef) externalSliceRef.current = combined
      return next
    })
    setFetchedWeekStatsTasks((prev) => prev.filter((t) => t.id !== id))
    setFetchedOverdueTasks((prev) => {
      const next = prev.filter((t) => t.id !== id)
      fetchedOverdueRef.current = next
      const combined = combineSliceTaskRefs(fetchedTodayRef.current, next)
      sliceTasksRef.current = combined
      if (externalSliceRef) externalSliceRef.current = combined
      return next
    })
  }, [externalSliceRef])

  const clearSliceTombstones = useCallback((ids?: string[]) => {
    if (!ids) {
      deletedTombstonesRef.current = new Set()
      setDeletedTombstones(new Set())
      return
    }
    let changed = false
    const nextSet = new Set(deletedTombstonesRef.current)
    for (const id of ids) {
      if (nextSet.delete(id)) changed = true
    }
    if (changed) {
      deletedTombstonesRef.current = nextSet
      setDeletedTombstones(nextSet)
    }
  }, [])

  const refetchSlices = useCallback(() => {
    setManualRefreshTick((tick) => tick + 1)
  }, [])

  const detachSliceSubtree = useCallback((rootId: string) => {
    setFetchedTodayTasks((prev) => {
      const next = detachSubtreeFromList(prev, rootId)
      fetchedTodayRef.current = next
      const combined = combineSliceTaskRefs(next, fetchedOverdueRef.current)
      sliceTasksRef.current = combined
      if (externalSliceRef) externalSliceRef.current = combined
      return next
    })
    setFetchedWeekStatsTasks((prev) => detachSubtreeFromList(prev, rootId))
    setFetchedOverdueTasks((prev) => {
      const next = detachSubtreeFromList(prev, rootId)
      fetchedOverdueRef.current = next
      const combined = combineSliceTaskRefs(fetchedTodayRef.current, next)
      sliceTasksRef.current = combined
      if (externalSliceRef) externalSliceRef.current = combined
      return next
    })
  }, [externalSliceRef])

  // Fetch todayTasks whenever primary range does not cover today (needed for FocusMode, Today filter, and reminders)
  useEffect(() => {
    if (!userId || primaryCoversToday) {
      setFetchingToday(false)
      return
    }
    const seq = ++todayFetchSeqRef.current
    const loadKey = `${userId}:${todayStr}`

    if (userId === DEMO_USER_ID && isDemoModeAllowed()) {
      applyTodaySnapshot(
        loadDemoTasks().filter((t) => t.date === todayStr && !deletedTombstonesRef.current.has(t.id))
      )
      resolvedTodayKeyRef.current = loadKey
      setResolvedTodayKey(loadKey)
      setFetchingToday(false)
      return
    }

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setFetchingToday(false)
      return
    }

    const abortController = new AbortController()
    const isInitialLoad = resolvedTodayKeyRef.current !== loadKey
    if (isInitialLoad) {
      setFetchingToday(true)
    }

    const loadToday = async () => {
      let succeeded = false
      try {
        const allRows: RawTaskRow[] = []
        for (let page = 0; page < MAX_SLICE_PAGES; page++) {
          if (abortController.signal.aborted || todayFetchSeqRef.current !== seq) return
          const from = page * SLICE_PAGE_SIZE
          const to = from + SLICE_PAGE_SIZE - 1
          const query = attachAbortSignal(
            supabase
              .from('tasks')
              .select('*, task_tags(tag_id, tags(*)), subtasks(*)')
              .eq('user_id', userId)
              .eq('date', todayStr)
              .order('order_index', { ascending: true })
              .order('created_at', { ascending: true })
              .order('id', { ascending: true })
              .range(from, to),
            abortController.signal
          )
          const { data, error } = await query

          if (abortController.signal.aborted || error || todayFetchSeqRef.current !== seq) return
          const batch = (data as RawTaskRow[]) || []
          allRows.push(...batch)
          if (batch.length < SLICE_PAGE_SIZE) break
        }
        if (abortController.signal.aborted || todayFetchSeqRef.current !== seq) return
        applyTodaySnapshot(
          allRows
            .filter((row) => !deletedTombstonesRef.current.has(row.id))
            .map(hydrateJoinedTask)
        )
        succeeded = true
      } catch {
        // Degrade gracefully; FocusMode falls back to existing list
      } finally {
        if (!abortController.signal.aborted && todayFetchSeqRef.current === seq) {
          if (succeeded) {
            resolvedTodayKeyRef.current = loadKey
            setResolvedTodayKey(loadKey)
          }
          setFetchingToday(false)
        }
      }
    }

    void loadToday()
    return () => {
      abortController.abort()
    }
  }, [userId, focusMode, primaryCoversToday, todayStr, realtimeTick, manualRefreshTick, applyTodaySnapshot])

  // Fetch weekStatsTasks only when StatsPanel is open and primary range does not cover the week
  useEffect(() => {
    if (!userId || !statsOpen || primaryCoversWeek) return
    const seq = ++weekFetchSeqRef.current

    if (userId === DEMO_USER_ID && isDemoModeAllowed()) {
      setFetchedWeekStatsTasks(
        loadDemoTasks().filter(
          (t) =>
            t.date >= weekStartStr &&
            t.date <= weekEndStr &&
            !deletedTombstonesRef.current.has(t.id)
        )
      )
      return
    }

    if (typeof navigator !== 'undefined' && !navigator.onLine) return

    const abortController = new AbortController()
    const loadWeekStats = async () => {
      try {
        const allRows: Task[] = []
        for (let page = 0; page < MAX_SLICE_PAGES; page++) {
          if (abortController.signal.aborted || weekFetchSeqRef.current !== seq) return
          const from = page * SLICE_PAGE_SIZE
          const to = from + SLICE_PAGE_SIZE - 1
          const query = attachAbortSignal(
            supabase
              .from('tasks')
              .select('id, title, date, completed, recurrence')
              .eq('user_id', userId)
              .gte('date', weekStartStr)
              .lte('date', weekEndStr)
              .order('date', { ascending: true })
              .order('id', { ascending: true })
              .range(from, to),
            abortController.signal
          )
          const { data, error } = await query

          if (abortController.signal.aborted || error || weekFetchSeqRef.current !== seq) return
          const batch = (data as Task[]) || []
          allRows.push(...batch)
          if (batch.length < SLICE_PAGE_SIZE) break
        }
        if (abortController.signal.aborted || weekFetchSeqRef.current !== seq) return
        setFetchedWeekStatsTasks(
          allRows.filter((row) => !deletedTombstonesRef.current.has(row.id))
        )
      } catch {
        // Degrade gracefully
      }
    }

    void loadWeekStats()
    return () => {
      abortController.abort()
    }
  }, [userId, statsOpen, primaryCoversWeek, weekStartStr, weekEndStr, realtimeTick, manualRefreshTick])

  // Fetch overdueTasks independently of the active calendar dateRange
  useEffect(() => {
    if (!userId) return
    const seq = ++overdueFetchSeqRef.current

    if (userId === DEMO_USER_ID && isDemoModeAllowed()) {
      applyOverdueSnapshot(
        loadDemoTasks().filter(
          (t) => !t.completed && t.date < todayStr && !deletedTombstonesRef.current.has(t.id)
        )
      )
      return
    }

    if (typeof navigator !== 'undefined' && !navigator.onLine) return

    const abortController = new AbortController()
    const loadOverdue = async () => {
      try {
        const allRows: RawTaskRow[] = []
        for (let page = 0; page < MAX_SLICE_PAGES; page++) {
          if (abortController.signal.aborted || overdueFetchSeqRef.current !== seq) return
          const from = page * SLICE_PAGE_SIZE
          const to = from + SLICE_PAGE_SIZE - 1
          const query = attachAbortSignal(
            supabase
              .from('tasks')
              .select('*, task_tags(tag_id, tags(*)), subtasks(*)')
              .eq('user_id', userId)
              .eq('completed', false)
              .lt('date', todayStr)
              .order('date', { ascending: true })
              .order('order_index', { ascending: true })
              .order('created_at', { ascending: true })
              .order('id', { ascending: true })
              .range(from, to),
            abortController.signal
          )
          const { data, error } = await query

          if (abortController.signal.aborted || error || overdueFetchSeqRef.current !== seq) return
          const batch = (data as RawTaskRow[]) || []
          allRows.push(...batch)
          if (batch.length < SLICE_PAGE_SIZE) break
        }
        if (abortController.signal.aborted || overdueFetchSeqRef.current !== seq) return
        applyOverdueSnapshot(
          allRows
            .filter((row) => !deletedTombstonesRef.current.has(row.id))
            .map(hydrateJoinedTask)
        )
      } catch {
        // Degrade gracefully
      }
    }

    void loadOverdue()
    return () => {
      abortController.abort()
    }
  }, [userId, todayStr, realtimeTick, manualRefreshTick, applyOverdueSnapshot])

  const currentTodayKey = userId ? `${userId}:${todayStr}` : null
  const isDemo = userId === DEMO_USER_ID && isDemoModeAllowed()
  const isOnlineNow = typeof navigator === 'undefined' || navigator.onLine
  const todayLoading = Boolean(
    userId &&
      focusMode &&
      !primaryCoversToday &&
      !isDemo &&
      (fetchingToday || (isOnlineNow && resolvedTodayKey !== currentTodayKey))
  )

  const todayTasks = primaryCoversToday
    ? primaryTasks
    : fetchedTodayTasks.filter((t) => !deletedTombstones.has(t.id))
  const weekStatsTasks = primaryCoversWeek
    ? primaryTasks
    : fetchedWeekStatsTasks.filter((t) => !deletedTombstones.has(t.id))
  const overdueTasks = useMemo(
    () => mergeOverdueTasks(fetchedOverdueTasks, primaryTasks, todayStr, deletedTombstones),
    [fetchedOverdueTasks, primaryTasks, todayStr, deletedTombstones]
  )

  return {
    todayStr,
    todayTasks,
    todayLoading,
    weekStatsTasks,
    overdueTasks,
    primaryCoversToday,
    primaryCoversWeek,
    sliceTasksRef,
    applySlicePatch,
    upsertSliceTask,
    replaceSliceTaskId,
    removeSliceTask,
    clearSliceTombstones,
    refetchSlices,
    detachSliceSubtree,
  }
}
