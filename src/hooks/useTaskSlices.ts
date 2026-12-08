import { useState, useEffect, useRef, useMemo } from 'react'
import { format } from 'date-fns'
import { Task } from '@/types'
import { supabase } from '@/lib/supabase'
import { DEMO_USER_ID, isDemoModeAllowed, loadDemoTasks } from '@/lib/demoMode'
import { doesRangeCoverDate, doesRangeCoverWeek, getWeekBounds } from '@/utils/taskSlices'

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
  const todayFetchSeqRef = useRef(0)
  const weekFetchSeqRef = useRef(0)
  const overdueFetchSeqRef = useRef(0)

  // Clear slice caches on user change
  useEffect(() => {
    todayFetchSeqRef.current += 1
    weekFetchSeqRef.current += 1
    overdueFetchSeqRef.current += 1
    setFetchedTodayTasks([])
    setFetchedWeekStatsTasks([])
    setFetchedOverdueTasks([])
  }, [userId])

  // Fetch todayTasks only when FocusMode is open and primary range does not cover today
  useEffect(() => {
    if (!userId || !focusMode || primaryCoversToday) return
    const seq = ++todayFetchSeqRef.current

    if (userId === DEMO_USER_ID && isDemoModeAllowed()) {
      setFetchedTodayTasks(loadDemoTasks().filter((t) => t.date === todayStr))
      return
    }

    const loadToday = async () => {
      try {
        const { data, error } = await supabase
          .from('tasks')
          .select('*')
          .eq('user_id', userId)
          .eq('date', todayStr)
          .order('order_index', { ascending: true })

        if (error || todayFetchSeqRef.current !== seq) return
        setFetchedTodayTasks((data as Task[]) || [])
      } catch {
        // Degrade gracefully; FocusMode falls back to empty list
      }
    }

    void loadToday()
  }, [userId, focusMode, primaryCoversToday, todayStr, primaryTasks])

  // Fetch weekStatsTasks only when StatsPanel is open and primary range does not cover the week
  useEffect(() => {
    if (!userId || !statsOpen || primaryCoversWeek) return
    const seq = ++weekFetchSeqRef.current

    if (userId === DEMO_USER_ID && isDemoModeAllowed()) {
      setFetchedWeekStatsTasks(
        loadDemoTasks().filter((t) => t.date >= weekStartStr && t.date <= weekEndStr)
      )
      return
    }

    const loadWeekStats = async () => {
      try {
        const { data, error } = await supabase
          .from('tasks')
          .select('id, date, completed, recurrence')
          .eq('user_id', userId)
          .gte('date', weekStartStr)
          .lte('date', weekEndStr)

        if (error || weekFetchSeqRef.current !== seq) return
        setFetchedWeekStatsTasks((data as Task[]) || [])
      } catch {
        // Degrade gracefully
      }
    }

    void loadWeekStats()
  }, [userId, statsOpen, primaryCoversWeek, weekStartStr, weekEndStr, primaryTasks])

  // Fetch overdueTasks independently of the active calendar dateRange
  useEffect(() => {
    if (!userId) return
    const seq = ++overdueFetchSeqRef.current

    if (userId === DEMO_USER_ID && isDemoModeAllowed()) {
      setFetchedOverdueTasks(
        loadDemoTasks().filter((t) => !t.completed && t.date < todayStr)
      )
      return
    }

    const loadOverdue = async () => {
      try {
        const { data, error } = await supabase
          .from('tasks')
          .select('*, task_tags(tag_id, tags(*)), subtasks(*)')
          .eq('user_id', userId)
          .eq('completed', false)
          .lt('date', todayStr)
          .order('date', { ascending: true })
          .order('order_index', { ascending: true })

        if (error || overdueFetchSeqRef.current !== seq) return
        const hydrated = ((data as Array<Task & { task_tags?: Array<{ tags?: unknown }> }>) || []).map((row) => {
          const { task_tags, ...rest } = row
          const tags = Array.isArray(task_tags)
            ? task_tags.map((tt) => tt.tags).filter(Boolean)
            : row.tags
          return {
            ...rest,
            tags: tags as Task['tags'],
          } as Task
        })
        setFetchedOverdueTasks(hydrated)
      } catch {
        // Degrade gracefully
      }
    }

    void loadOverdue()
  }, [userId, todayStr, primaryTasks, realtimeTick])

  const todayTasks = primaryCoversToday ? primaryTasks : fetchedTodayTasks
  const weekStatsTasks = primaryCoversWeek ? primaryTasks : fetchedWeekStatsTasks
  const overdueTasks = useMemo(() => {
    const byId = new Map<string, Task>()
    for (const t of fetchedOverdueTasks) {
      if (!t.completed && t.date < todayStr) byId.set(t.id, t)
    }
    for (const t of primaryTasks) {
      if (!t.completed && t.date < todayStr) {
        byId.set(t.id, t)
      } else {
        byId.delete(t.id)
      }
    }
    return Array.from(byId.values())
  }, [fetchedOverdueTasks, primaryTasks, todayStr])

  return {
    todayTasks,
    weekStatsTasks,
    overdueTasks,
    primaryCoversToday,
    primaryCoversWeek,
  }
}
