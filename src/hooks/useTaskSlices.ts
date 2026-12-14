import { useState, useEffect, useRef, useMemo, useCallback } from 'react'
import { format } from 'date-fns'
import { Tag, Task } from '@/types'
import { supabase } from '@/lib/supabase'
import { DEMO_USER_ID, isDemoModeAllowed, loadDemoTasks } from '@/lib/demoMode'
import {
  applyTaskPatchToList,
  doesRangeCoverDate,
  doesRangeCoverWeek,
  getWeekBounds,
  mergeOverdueTasks,
  sortSubtasks,
  upsertTaskInList,
} from '@/utils/taskSlices'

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
}: UseTaskSlicesOptions) {
  const todayStr = format(new Date(), 'yyyy-MM-dd')
  const { weekStartStr, weekEndStr } = useMemo(() => getWeekBounds(weekStart), [weekStart])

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
  const [deletedTombstones, setDeletedTombstones] = useState<ReadonlySet<string>>(() => new Set())
  const deletedTombstonesRef = useRef<Set<string>>(new Set())
  const [manualRefreshTick, setManualRefreshTick] = useState(0)
  const todayFetchSeqRef = useRef(0)
  const weekFetchSeqRef = useRef(0)
  const overdueFetchSeqRef = useRef(0)

  // Clear slice caches and tombstones on user change
  useEffect(() => {
    todayFetchSeqRef.current += 1
    weekFetchSeqRef.current += 1
    overdueFetchSeqRef.current += 1
    deletedTombstonesRef.current = new Set()
    setDeletedTombstones(new Set())
    setFetchedTodayTasks([])
    setFetchedWeekStatsTasks([])
    setFetchedOverdueTasks([])
  }, [userId])

  const applySlicePatch = useCallback((id: string, patch: Partial<Task>) => {
    setFetchedTodayTasks((prev) => applyTaskPatchToList(prev, id, patch))
    setFetchedWeekStatsTasks((prev) => applyTaskPatchToList(prev, id, patch))
    setFetchedOverdueTasks((prev) => applyTaskPatchToList(prev, id, patch))
  }, [])

  const upsertSliceTask = useCallback(
    (task: Task, options?: { allowLowerVersion?: boolean }) => {
      if (deletedTombstonesRef.current.has(task.id)) {
        const nextSet = new Set(deletedTombstonesRef.current)
        nextSet.delete(task.id)
        deletedTombstonesRef.current = nextSet
        setDeletedTombstones(nextSet)
      }

      setFetchedTodayTasks((prev) =>
        task.date === todayStr
          ? upsertTaskInList(prev, task, options)
          : prev.filter((t) => t.id !== task.id)
      )
      setFetchedWeekStatsTasks((prev) =>
        task.date >= weekStartStr && task.date <= weekEndStr
          ? upsertTaskInList(prev, task, options)
          : prev.filter((t) => t.id !== task.id)
      )
      setFetchedOverdueTasks((prev) =>
        !task.completed && task.date < todayStr
          ? upsertTaskInList(prev, task, options)
          : prev.filter((t) => t.id !== task.id)
      )
    },
    [todayStr, weekStartStr, weekEndStr]
  )

  const replaceSliceTaskId = useCallback((oldId: string, newTask: Task) => {
    setFetchedTodayTasks((prev) => {
      const filtered = prev.filter((t) => t.id !== oldId)
      return newTask.date === todayStr ? upsertTaskInList(filtered, newTask) : filtered
    })
    setFetchedWeekStatsTasks((prev) => {
      const filtered = prev.filter((t) => t.id !== oldId)
      return newTask.date >= weekStartStr && newTask.date <= weekEndStr
        ? upsertTaskInList(filtered, newTask)
        : filtered
    })
    setFetchedOverdueTasks((prev) => {
      const filtered = prev.filter((t) => t.id !== oldId)
      return !newTask.completed && newTask.date < todayStr
        ? upsertTaskInList(filtered, newTask)
        : filtered
    })
  }, [todayStr, weekStartStr, weekEndStr])

  const removeSliceTask = useCallback((id: string) => {
    if (!deletedTombstonesRef.current.has(id)) {
      const nextSet = new Set(deletedTombstonesRef.current)
      nextSet.add(id)
      deletedTombstonesRef.current = nextSet
      setDeletedTombstones(nextSet)
    }
    setFetchedTodayTasks((prev) => prev.filter((t) => t.id !== id))
    setFetchedWeekStatsTasks((prev) => prev.filter((t) => t.id !== id))
    setFetchedOverdueTasks((prev) => prev.filter((t) => t.id !== id))
  }, [])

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

  // Fetch todayTasks only when FocusMode is open and primary range does not cover today
  useEffect(() => {
    if (!userId || !focusMode || primaryCoversToday) return
    const seq = ++todayFetchSeqRef.current

    if (userId === DEMO_USER_ID && isDemoModeAllowed()) {
      setFetchedTodayTasks(
        loadDemoTasks().filter((t) => t.date === todayStr && !deletedTombstonesRef.current.has(t.id))
      )
      return
    }

    if (typeof navigator !== 'undefined' && !navigator.onLine) return

    const loadToday = async () => {
      try {
        const allRows: RawTaskRow[] = []
        for (let page = 0; page < MAX_SLICE_PAGES; page++) {
          const from = page * SLICE_PAGE_SIZE
          const to = from + SLICE_PAGE_SIZE - 1
          const { data, error } = await supabase
            .from('tasks')
            .select('*, task_tags(tag_id, tags(*)), subtasks(*)')
            .eq('user_id', userId)
            .eq('date', todayStr)
            .order('order_index', { ascending: true })
            .order('created_at', { ascending: true })
            .order('id', { ascending: true })
            .range(from, to)

          if (error || todayFetchSeqRef.current !== seq) return
          const batch = (data as RawTaskRow[]) || []
          allRows.push(...batch)
          if (batch.length < SLICE_PAGE_SIZE) break
        }
        if (todayFetchSeqRef.current !== seq) return
        setFetchedTodayTasks(
          allRows
            .filter((row) => !deletedTombstonesRef.current.has(row.id))
            .map(hydrateJoinedTask)
        )
      } catch {
        // Degrade gracefully; FocusMode falls back to existing list
      }
    }

    void loadToday()
  }, [userId, focusMode, primaryCoversToday, todayStr, primaryTasks, realtimeTick, manualRefreshTick])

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

    const loadWeekStats = async () => {
      try {
        const allRows: Task[] = []
        for (let page = 0; page < MAX_SLICE_PAGES; page++) {
          const from = page * SLICE_PAGE_SIZE
          const to = from + SLICE_PAGE_SIZE - 1
          const { data, error } = await supabase
            .from('tasks')
            .select('id, date, completed, recurrence')
            .eq('user_id', userId)
            .gte('date', weekStartStr)
            .lte('date', weekEndStr)
            .order('date', { ascending: true })
            .order('id', { ascending: true })
            .range(from, to)

          if (error || weekFetchSeqRef.current !== seq) return
          const batch = (data as Task[]) || []
          allRows.push(...batch)
          if (batch.length < SLICE_PAGE_SIZE) break
        }
        if (weekFetchSeqRef.current !== seq) return
        setFetchedWeekStatsTasks(
          allRows.filter((row) => !deletedTombstonesRef.current.has(row.id))
        )
      } catch {
        // Degrade gracefully
      }
    }

    void loadWeekStats()
  }, [userId, statsOpen, primaryCoversWeek, weekStartStr, weekEndStr, primaryTasks, realtimeTick, manualRefreshTick])

  // Fetch overdueTasks independently of the active calendar dateRange
  useEffect(() => {
    if (!userId) return
    const seq = ++overdueFetchSeqRef.current

    if (userId === DEMO_USER_ID && isDemoModeAllowed()) {
      setFetchedOverdueTasks(
        loadDemoTasks().filter(
          (t) => !t.completed && t.date < todayStr && !deletedTombstonesRef.current.has(t.id)
        )
      )
      return
    }

    if (typeof navigator !== 'undefined' && !navigator.onLine) return

    const loadOverdue = async () => {
      try {
        const allRows: RawTaskRow[] = []
        for (let page = 0; page < MAX_SLICE_PAGES; page++) {
          const from = page * SLICE_PAGE_SIZE
          const to = from + SLICE_PAGE_SIZE - 1
          const { data, error } = await supabase
            .from('tasks')
            .select('*, task_tags(tag_id, tags(*)), subtasks(*)')
            .eq('user_id', userId)
            .eq('completed', false)
            .lt('date', todayStr)
            .order('date', { ascending: true })
            .order('order_index', { ascending: true })
            .order('created_at', { ascending: true })
            .order('id', { ascending: true })
            .range(from, to)

          if (error || overdueFetchSeqRef.current !== seq) return
          const batch = (data as RawTaskRow[]) || []
          allRows.push(...batch)
          if (batch.length < SLICE_PAGE_SIZE) break
        }
        if (overdueFetchSeqRef.current !== seq) return
        setFetchedOverdueTasks(
          allRows
            .filter((row) => !deletedTombstonesRef.current.has(row.id))
            .map(hydrateJoinedTask)
        )
      } catch {
        // Degrade gracefully
      }
    }

    void loadOverdue()
  }, [userId, todayStr, primaryTasks, realtimeTick, manualRefreshTick])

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
    todayTasks,
    weekStatsTasks,
    overdueTasks,
    primaryCoversToday,
    primaryCoversWeek,
    applySlicePatch,
    upsertSliceTask,
    replaceSliceTaskId,
    removeSliceTask,
    clearSliceTombstones,
    refetchSlices,
  }
}
