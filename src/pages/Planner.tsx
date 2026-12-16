import { useState, useRef, useEffect, lazy, Suspense, useMemo, useCallback } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '@/hooks/useAuth'
import { isDemoModeAllowed, isDemoUser, resetDemoData } from '@/lib/demoMode'
import { useTasks, type TaskSliceSyncOptions } from '@/hooks/useTasks'
import { useTaskSlices } from '@/hooks/useTaskSlices'
import { useTags } from '@/hooks/useTags'
import { useTheme } from '@/hooks/useTheme'
import { useNotifications, useReminderChecker } from '@/hooks/useNotifications'
import { useToast } from '@/contexts/ToastContext'
import { readPlannerViewPrefs, type PlannerViewMode } from '@/utils/plannerPrefs'
import { mergeReminderTasks } from '@/utils/reminderUtils'
import { buildDailyPlan } from '@/utils/dailyPlan'
import {
  addToPersonalPlan,
  getPersonalPlanStorageKey,
  loadPersonalPlanIds,
  movePersonalPlanItem,
  removeFromPersonalPlan,
  savePersonalPlanIds,
} from '@/utils/personalPlan'
import {
  getDailyCapacityStorageKey,
  getTaskEstimatesStorageKey,
  loadDailyCapacity,
  loadTaskEstimates,
  saveDailyCapacity,
  saveTaskEstimates,
  setTaskEstimate,
  type TaskEstimateMap,
} from '@/utils/timeBudget'
import DailyPlanBar from '@/components/DailyPlanBar'
import { useDebounce } from '@/hooks/useDebounce'
import { useOfflineQueue } from '@/hooks/useOfflineQueue'
import { analyzeUpdateConflict, formatConflictValue } from '@/utils/conflictDiff'
import { createSupabaseOfflineExecutor } from '@/lib/offlineExecutor'
import { Task, Subtask, Tag } from '@/types'
import WeekView from '@/components/WeekView'
import MonthView from '@/components/MonthView'
import DayView from '@/components/DayView'
import TaskCard from '@/components/TaskCard'
import NetworkStatus from '@/components/NetworkStatus'
import LoadingSpinner from '@/components/LoadingSpinner'
import OnboardingTour from '@/components/OnboardingTour'
import QuickAddTask from '@/components/QuickAddTask'
import { motion } from 'framer-motion'
import { isToday, isSameWeek, isSameMonth, parseISO, addDays, addWeeks, addMonths, startOfWeek, endOfWeek, format } from 'date-fns'
import { selectEligibleOverdueTasks, matchesSearchQuery, getLocalDateStr } from '@/utils/taskSlices'
import { supabase, normalizeMutationError } from '@/lib/supabase'
import { calculateNextDate, calculateNextReminderTime } from '@/utils/recurrence'
import { formatReminderInstant, isValidDateString, syncReminderDate } from '@/utils/reminderUtils'
import { calculateNextOrderIndex } from '@/utils/dndUtils'
import { getViewDateRange } from '@/utils/calendarGrid'
import { toSubtasksPayload } from '@/utils/subtaskUtils'
import { reconcileFilterTag, syncTasksWithTags } from '@/lib/tagStore'
import { PriorityFilter, matchesPriorityFilter, sortTasksByPriority } from '@/utils/priorityUtils'
import { getFocusHistoryStorageKey, loadFocusHistory } from '@/utils/focusTimer'
import {
  createTimeBlock,
  deleteTimeBlock,
  getTimeBlocksStorageKey,
  loadTimeBlocks,
  saveTimeBlocks,
  updateTimeBlock,
  type TimeBlock,
} from '@/utils/timeBlocks'
import {
  buildTemplateInstantiationPlan,
  createTemplateFromTask,
  deleteTaskTemplate,
  getTaskTemplatesStorageKey,
  loadTaskTemplates,
  saveTaskTemplates,
  upsertTaskTemplate,
  type TaskTemplate,
} from '@/utils/taskTemplates'
import {
  computeAllTaskEstimateAccuracies,
  computeDailyExecutionSummary,
  computeWeeklyExecutionSummary,
  generatePlanningInsights,
  getDismissedCalibrationKey,
  loadDismissedCalibrations,
  saveDismissedCalibrations,
  type DismissedCalibrationMap,
} from '@/utils/planningInsights'

function timestampsEqual(a: string | null | undefined, b: string | null | undefined): boolean {
  if ((a ?? null) === (b ?? null)) return true
  if (!a || !b) return false
  const msA = Date.parse(a)
  const msB = Date.parse(b)
  return Number.isFinite(msA) && Number.isFinite(msB) && msA === msB
}

function hasNonCompletionFieldChanges(original: Task, patch: Partial<Task>): boolean {
  if (patch.title !== undefined && patch.title !== original.title) return true
  if (patch.description !== undefined && (patch.description ?? null) !== (original.description ?? null)) {
    return true
  }
  if (patch.date !== undefined && patch.date !== original.date) return true
  if (patch.priority !== undefined && (patch.priority ?? null) !== (original.priority ?? null)) return true
  if (patch.recurrence !== undefined && (patch.recurrence ?? null) !== (original.recurrence ?? null)) {
    return true
  }
  if (
    patch.recurrence_parent_id !== undefined &&
    (patch.recurrence_parent_id ?? null) !== (original.recurrence_parent_id ?? null)
  ) {
    return true
  }
  if (
    patch.reminder_time !== undefined &&
    !timestampsEqual(patch.reminder_time, original.reminder_time)
  ) {
    return true
  }
  if (
    patch.reminder_enabled !== undefined &&
    Boolean(patch.reminder_enabled) !== Boolean(original.reminder_enabled)
  ) {
    return true
  }
  return false
}

// Lazy load heavy components
const TaskModal = lazy(() => import('@/components/TaskModal'))
const StatsPanel = lazy(() => import('@/components/StatsPanel'))
const TemplateLibraryModal = lazy(() => import('@/components/TemplateLibraryModal'))
const TimeBlockedTimeline = lazy(() => import('@/components/TimeBlockedTimeline'))
const FocusMode = lazy(() => import('@/components/FocusMode'))
const KeyboardShortcutsModal = lazy(() => import('@/components/KeyboardShortcutsModal'))
const ConfirmDialog = lazy(() => import('@/components/ConfirmDialog'))

export default function Planner() {
  const { user, signOut } = useAuth()
  const toast = useToast()
  const { showNotification } = useNotifications()
  const handleTaskReminder = useCallback((task: Task) => {
    const deliveredNatively = showNotification(`Reminder: ${task.title}`, {
      body: 'Scheduled task reminder',
    })
    if (!deliveredNatively) {
      toast.showInfo(`Reminder: ${task.title}`)
    }
  }, [showNotification, toast])

  const viewStorageKey = `wkly_planner_view_${user?.id || 'anon'}`
  const dateStorageKey = `wkly_planner_date_${user?.id || 'anon'}`

  const [weekStart, setWeekStart] = useState<Date>(() => {
    const storage = typeof sessionStorage !== 'undefined' ? sessionStorage : null
    return readPlannerViewPrefs(storage, viewStorageKey, dateStorageKey).weekStart
  })
  const [viewMode, setViewMode] = useState<PlannerViewMode>(() => {
    const storage = typeof sessionStorage !== 'undefined' ? sessionStorage : null
    return readPlannerViewPrefs(storage, viewStorageKey, dateStorageKey).viewMode
  })

  const prevStorageKeyRef = useRef<string>(viewStorageKey)

  useEffect(() => {
    if (prevStorageKeyRef.current !== viewStorageKey) {
      prevStorageKeyRef.current = viewStorageKey
      const storage = typeof sessionStorage !== 'undefined' ? sessionStorage : null
      const prefs = readPlannerViewPrefs(storage, viewStorageKey, dateStorageKey)
      setViewMode(prefs.viewMode)
      setWeekStart(prefs.weekStart)
      return
    }
    try {
      sessionStorage.setItem(viewStorageKey, viewMode)
      sessionStorage.setItem(dateStorageKey, format(weekStart, 'yyyy-MM-dd'))
    } catch {
      // Ignore storage failures
    }
  }, [viewStorageKey, dateStorageKey, viewMode, weekStart])
  const [searchQuery, setSearchQuery] = useState('')
  
  // Debounce search query for better performance
  const debouncedSearchQuery = useDebounce(searchQuery, 200)
  const isSearchPending = searchQuery.trim() !== debouncedSearchQuery.trim()
  
  // Offline queue management
  const offlineExecutor = useMemo(() => createSupabaseOfflineExecutor(supabase), [])
  const remapIdRef = useRef<((remap: Record<string, string>) => void) | null>(null)
  const {
    isOnline,
    queue,
    pendingCount,
    failedCount,
    conflictCount,
    isSyncing,
    addToQueue,
    retryFailedItems,
    discardFailedItems,
    discardQueueItem,
    rebaseQueueItem,
  } = useOfflineQueue(user?.id, offlineExecutor, (remap) => remapIdRef.current?.(remap))
  const [showConflictDetails, setShowConflictDetails] = useState(false)

  // Compute exact query range matching the active view mode (day: 1 day, week: 7 days, month: 35-42 days)
  const dateRange = useMemo(
    () => getViewDateRange(weekStart, viewMode),
    [weekStart, viewMode]
  )

  const extraSliceTasksRef = useRef<Task[]>([])
  const sliceCallbacksRef = useRef<Omit<TaskSliceSyncOptions, 'extraTasksRef'>>({})
  const sliceOptions = useMemo<TaskSliceSyncOptions>(
    () => ({
      extraTasksRef: extraSliceTasksRef,
      onSliceTaskPatch: (id, patch) => sliceCallbacksRef.current.onSliceTaskPatch?.(id, patch),
      onSliceTaskUpsert: (task, opts) => sliceCallbacksRef.current.onSliceTaskUpsert?.(task, opts),
      onSliceTaskIdReplace: (oldId, newTask) => sliceCallbacksRef.current.onSliceTaskIdReplace?.(oldId, newTask),
      onSliceTaskRemove: (id) => sliceCallbacksRef.current.onSliceTaskRemove?.(id),
      onSliceTombstoneClear: (ids) => sliceCallbacksRef.current.onSliceTombstoneClear?.(ids),
      onSliceRefetch: () => sliceCallbacksRef.current.onSliceRefetch?.(),
      onSliceSubtreeDetach: (rootId) => sliceCallbacksRef.current.onSliceSubtreeDetach?.(rootId),
    }),
    []
  )
  
  const {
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
    refetch,
  } = useTasks(
    dateRange, 
    debouncedSearchQuery,
    (error) => toast.showError(error),
    (info) => toast.showInfo(info),
    addToQueue,
    sliceOptions
  )

  const tasksRef = useRef<Task[]>(tasks)
  tasksRef.current = tasks
  const todayTasksRef = useRef<Task[]>([])
  const overdueTasksRef = useRef<Task[]>([])
  const pendingSubtaskTogglesRef = useRef<Map<string, string[]>>(new Map())
  const runningSubtaskParentsRef = useRef<Set<string>>(new Set())

  const handleToggleSubtask = useCallback(async (taskId: string, subtaskId: string) => {
    const existingQueue = pendingSubtaskTogglesRef.current.get(taskId) ?? []
    pendingSubtaskTogglesRef.current.set(taskId, [...existingQueue, subtaskId])
    if (runningSubtaskParentsRef.current.has(taskId)) return

    runningSubtaskParentsRef.current.add(taskId)
    let latestTarget: Task | undefined
    try {
      while ((pendingSubtaskTogglesRef.current.get(taskId)?.length ?? 0) > 0) {
        const queueForTask = pendingSubtaskTogglesRef.current.get(taskId)
        if (!queueForTask || queueForTask.length === 0) break
        const nextSubtaskId = queueForTask.shift()!
        if (queueForTask.length === 0) {
          pendingSubtaskTogglesRef.current.delete(taskId)
        }
        const target =
          latestTarget ??
          tasksRef.current.find((t) => t.id === taskId) ??
          extraSliceTasksRef.current.find((t) => t.id === taskId) ??
          todayTasksRef.current.find((t) => t.id === taskId) ??
          overdueTasksRef.current.find((t) => t.id === taskId)
        if (!target || !target.subtasks) continue

        const updatedSubtasks = target.subtasks.map((s) =>
          s.id === nextSubtaskId ? { ...s, completed: !s.completed } : s
        )
        const { data, error } = await updateTask(
          taskId,
          { version: target.version },
          updatedSubtasks.map((s, idx) => ({
            title: s.title,
            completed: s.completed,
            order_index: s.order_index ?? idx,
          }))
        )
        if (error) {
          latestTarget = undefined
          const norm = normalizeMutationError(error)
          toast.showError(
            norm.kind === 'conflict'
              ? 'Task was modified elsewhere. Please refresh.'
              : 'Failed to update subtask'
          )
        } else {
          latestTarget = {
            ...target,
            ...((data && typeof data === 'object' ? data : {}) as Partial<Task>),
            subtasks: updatedSubtasks,
          }
        }
      }
    } finally {
      runningSubtaskParentsRef.current.delete(taskId)
    }
  }, [updateTask, toast])

  const wasSyncingRef = useRef(false)
  useEffect(() => {
    if (wasSyncingRef.current && !isSyncing) {
      void refetch({ background: true })
      sliceCallbacksRef.current.onSliceRefetch?.()
    }
    wasSyncingRef.current = isSyncing
  }, [isSyncing, refetch])

  // Reset transient modal/filter UI state on account switch
  const prevUserIdRef = useRef<string | undefined>(user?.id)
  useEffect(() => {
    if (prevUserIdRef.current !== user?.id) {
      prevUserIdRef.current = user?.id
      editRequestIdRef.current += 1
      pendingSubtaskTogglesRef.current.clear()
      setIsModalOpen(false)
      setEditingTask(null)
      setTaskSubtasks([])
      setSearchQuery('')
      setFocusMode(false)
      setFocusTaskId(null)
      setShowOverdueOnly(false)
      setShowTodayOnly(false)
      setShowConflictDetails(false)
      setConfirmingBulkMove(false)
      setFilterPriority('all')
      setFilterStatus('all')
      setFilterTag(null)
      setShowCompleted(true)
      setSortByPriority(false)
      setShowShortcuts(false)
      setShowSignOutConfirm(false)
      setTimelineOpen(false)
    }
  }, [user?.id])
  const { isDark, toggleTheme } = useTheme()
  const { tags: allTags, deletedTagIds, loading: tagsLoading, hasLoaded: tagsHasLoaded, error: tagsError } = useTags()

  const [isModalOpen, setIsModalOpen] = useState(false)
  const [editingTask, setEditingTask] = useState<Task | null>(null)
  const [defaultDate, setDefaultDate] = useState<string>('')
  const [defaultTime, setDefaultTime] = useState<string | undefined>(undefined)
  const [filterPriority, setFilterPriority] = useState<PriorityFilter>('all')
  const [sortByPriority, setSortByPriority] = useState(false)

  const [filterStatus, setFilterStatus] = useState<'all' | 'pending' | 'completed'>('all')
  const [filterTag, setFilterTag] = useState<string | null>(null)
  const [showCompleted, setShowCompleted] = useState(true)
  const [showTodayOnly, setShowTodayOnly] = useState(false)
  const [showOverdueOnly, setShowOverdueOnly] = useState(false)
  const [reschedulingTaskIds, setReschedulingTaskIds] = useState<Set<string>>(() => new Set())
  const [statsOpen, setStatsOpen] = useState(false)
  const [dailyPlanOpen, setDailyPlanOpen] = useState(false)
  const [focusMode, setFocusMode] = useState(false)

  const {
    todayStr,
    todayTasks,
    todayLoading,
    weekStatsTasks,
    overdueTasks,
    primaryCoversToday,
    applySlicePatch,
    upsertSliceTask,
    replaceSliceTaskId,
    removeSliceTask,
    clearSliceTombstones,
    refetchSlices,
    detachSliceSubtree,
  } = useTaskSlices({
    userId: user?.id,
    primaryTasks: tasks,
    startDate: dateRange.startDate,
    endDate: dateRange.endDate,
    searchQuery: debouncedSearchQuery,
    weekStart,
    focusMode: focusMode || showTodayOnly,
    statsOpen,
    realtimeTick,
    externalSliceRef: extraSliceTasksRef,
  })

  const reminderTasks = useMemo(
    () => mergeReminderTasks(tasks, todayTasks),
    [tasks, todayTasks]
  )

  useReminderChecker(reminderTasks, handleTaskReminder, user?.id)
  sliceCallbacksRef.current = {
    onSliceTaskPatch: applySlicePatch,
    onSliceTaskUpsert: upsertSliceTask,
    onSliceTaskIdReplace: replaceSliceTaskId,
    onSliceTaskRemove: removeSliceTask,
    onSliceTombstoneClear: clearSliceTombstones,
    onSliceRefetch: refetchSlices,
    onSliceSubtreeDetach: detachSliceSubtree,
  }
  remapIdRef.current = (remap) => {
    for (const [oldId, newId] of Object.entries(remap)) {
      const existing =
        tasksRef.current.find((t) => t.id === oldId) ??
        extraSliceTasksRef.current.find((t) => t.id === oldId)
      if (existing) {
        remapTaskId(oldId, { ...existing, id: newId })
      }
      setFocusTaskId((prev) => (prev === oldId ? newId : prev))
      setTimeBlocks((prev) =>
        prev.some((b) => b.taskId === oldId)
          ? prev.map((b) => (b.taskId === oldId ? { ...b, taskId: newId } : b))
          : prev
      )
    }
  }
  const [confirmingBulkMove, setConfirmingBulkMove] = useState(false)
  const [isBulkMovingOverdue, setIsBulkMovingOverdue] = useState(false)
  const [focusVersion, setFocusVersion] = useState(0)

  // Cross-tab focus-history synchronization via storage event + BroadcastChannel
  useEffect(() => {
    const expectedKey = getFocusHistoryStorageKey(user?.id)
    const handleStorage = (e: StorageEvent) => {
      if (e.key === expectedKey) {
        setFocusVersion((v) => v + 1)
      }
    }
    window.addEventListener('storage', handleStorage)

    let channel: BroadcastChannel | null = null
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel('wkly-focus-sync')
      channel.onmessage = (event) => {
        if (event.data?.type === 'focus-history-updated' && event.data?.userId === (user?.id ?? null)) {
          setFocusVersion((v) => v + 1)
        }
      }
    }

    return () => {
      window.removeEventListener('storage', handleStorage)
      channel?.close()
    }
  }, [user?.id])
  const [taskSubtasks, setTaskSubtasks] = useState<Subtask[]>([])
  const [showShortcuts, setShowShortcuts] = useState(false)
  const [showSignOutConfirm, setShowSignOutConfirm] = useState(false)
  const [showOnboarding, setShowOnboarding] = useState(false)
  const [focusTaskId, setFocusTaskId] = useState<string | null>(null)
  const searchInputRef = useRef<HTMLInputElement>(null)

  // Check if user needs onboarding
  useEffect(() => {
    if (!user?.id) return
    const onboardingKey = `wkly_onboarding_seen_${user.id}`
    const hasSeenOnboarding = localStorage.getItem(onboardingKey) ?? localStorage.getItem('hasSeenOnboarding')
    if (!hasSeenOnboarding) {
      setShowOnboarding(true)
    }
  }, [user?.id])

  // Memoize callbacks to prevent unnecessary re-renders
  const editRequestIdRef = useRef(0)
  const handleTaskEdit = useCallback(async (task: Task) => {
    const requestId = ++editRequestIdRef.current
    const opUserId = user?.id
    // If searching, jump to the week containing this task
    if (debouncedSearchQuery) {
      const taskDate = parseISO(task.date)
      setWeekStart(taskDate)
      setSearchQuery('') // Clear search after jumping
    }
    
    if ((isDemoUser(user) && isDemoModeAllowed()) || (typeof navigator !== 'undefined' && !navigator.onLine)) {
      setTaskSubtasks(task.subtasks || [])
      setEditingTask(task)
      setIsModalOpen(true)
      return
    }

    // Fetch subtasks for this task
    const { data, error } = await supabase
      .from('subtasks')
      .select('*')
      .eq('task_id', task.id)
      .order('order_index')

    if (requestId !== editRequestIdRef.current || prevUserIdRef.current !== opUserId) return

    if (error) {
      toast.showError('Could not refresh checklist items; showing cached items')
      setTaskSubtasks(task.subtasks || [])
    } else {
      setTaskSubtasks(data || [])
    }
    setEditingTask(task)
    setIsModalOpen(true)
  }, [debouncedSearchQuery, toast, user])

  const handleAddTask = useCallback((date: string, time?: string) => {
    editRequestIdRef.current += 1
    setEditingTask(null)
    setDefaultDate(date)
    setDefaultTime(time)
    setTaskSubtasks([])
    setIsModalOpen(true)
  }, [])

  const goToToday = useCallback(() => {
    setWeekStart(new Date())
    setShowOverdueOnly(false)
  }, [])

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const hasBlockingModal =
        isModalOpen ||
        showSignOutConfirm ||
        showShortcuts ||
        showOnboarding ||
        Boolean(typeof document !== 'undefined' && document.querySelector('[aria-modal="true"]'))

      if (hasBlockingModal) {
        if (e.key === 'Escape' && showShortcuts) {
          setShowShortcuts(false)
        }
        return
      }

      if (focusMode) {
        if (e.key === 'Escape') {
          setFocusMode(false)
        }
        return
      }

      // Don't trigger shortcuts when typing in input fields, selects, or contentEditable
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement ||
        (e.target instanceof HTMLElement && e.target.isContentEditable)
      ) {
        // Allow Escape and Ctrl shortcuts even in inputs
        if (e.key !== 'Escape' && !(e.ctrlKey || e.metaKey)) {
          return
        }
      }

      const isMac = navigator.platform.toUpperCase().indexOf('MAC') >= 0
      const cmdOrCtrl = isMac ? e.metaKey : e.ctrlKey
      const key = e.key.toLowerCase()

      // Ctrl/Cmd + N: New task
      if (cmdOrCtrl && key === 'n') {
        e.preventDefault()
        handleAddTask(getLocalDateStr())
      }
      // Ctrl/Cmd + K or /: Focus search
      else if ((cmdOrCtrl && e.key === 'k') || e.key === '/') {
        e.preventDefault()
        searchInputRef.current?.focus()
      }
      // Ctrl/Cmd + Shift + F: Toggle focus mode (preserves native Cmd/Ctrl + F find-in-page)
      else if (cmdOrCtrl && e.shiftKey && e.key.toLowerCase() === 'f') {
        e.preventDefault()
        setFocusMode(!focusMode)
      }
      // Ctrl/Cmd + S: Toggle stats
      else if (cmdOrCtrl && e.key === 's') {
        e.preventDefault()
        setStatsOpen(!statsOpen)
      }
      // Ctrl/Cmd + D: Toggle dark mode
      else if (cmdOrCtrl && e.key === 'd') {
        e.preventDefault()
        toggleTheme()
      }
      // Ctrl/Cmd + T: Go to today
      else if (cmdOrCtrl && e.key === 't') {
        e.preventDefault()
        goToToday()
      }
      // Ctrl/Cmd + Arrow: Navigate by active viewMode
      else if (cmdOrCtrl && e.key === 'ArrowLeft') {
        e.preventDefault()
        setWeekStart((prev) =>
          viewMode === 'day' ? addDays(prev, -1) : viewMode === 'month' ? addMonths(prev, -1) : addWeeks(prev, -1)
        )
      }
      else if (cmdOrCtrl && e.key === 'ArrowRight') {
        e.preventDefault()
        setWeekStart((prev) =>
          viewMode === 'day' ? addDays(prev, 1) : viewMode === 'month' ? addMonths(prev, 1) : addWeeks(prev, 1)
        )
      }
      // Escape: Close FocusMode if open
      else if (e.key === 'Escape' && focusMode) {
        setFocusMode(false)
      }
      // ?: Show shortcuts
      else if (e.key === '?' && e.shiftKey) {
        e.preventDefault()
        setShowShortcuts(true)
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [focusMode, isModalOpen, showOnboarding, showShortcuts, showSignOutConfirm, statsOpen, viewMode, toggleTheme, handleAddTask, goToToday])

  const handleSaveTask = async (taskData: Partial<Task>, subtasks?: Partial<Subtask>[], tags?: Tag[]) => {
    try {
      if (editingTask) {
        const updates: Partial<Task> = { ...taskData }

        // Synchronize reminder_time with updated date only if TaskModal didn't explicitly set/clear it
        if (editingTask.reminder_time && taskData.reminder_time === undefined) {
          if (taskData.date && taskData.date !== editingTask.date) {
            updates.reminder_time = syncReminderDate(editingTask.reminder_time, taskData.date)
          } else {
            updates.reminder_time = editingTask.reminder_time
          }
        }

        const subtasksPayload = subtasks !== undefined ? toSubtasksPayload(subtasks) : undefined
        const tagIds = tags !== undefined ? tags.map(tag => tag.id) : undefined
        const completionChanged =
          taskData.completed !== undefined && taskData.completed !== editingTask.completed

        if (completionChanged) {
          const { completed: nextCompleted, ...fieldUpdates } = updates
          let nextExpectedVersion = editingTask.version
          const needsFieldOrCollectionUpdate =
            subtasksPayload !== undefined ||
            tagIds !== undefined ||
            hasNonCompletionFieldChanges(editingTask, fieldUpdates)

          if (needsFieldOrCollectionUpdate) {
            const result = await updateTask(editingTask.id, fieldUpdates, subtasksPayload, tagIds, tags)

            if (result.error) {
              const norm = normalizeMutationError(result.error)
              toast.showError(
                norm.kind === 'conflict' ? 'Task was modified elsewhere. Please refresh.' : 'Failed to update task'
              )
              throw result.error
            }
            const updatedResult = result.data as Task | null | undefined
            if (updatedResult && typeof updatedResult.version === 'number') {
              nextExpectedVersion = updatedResult.version
            } else if (typeof nextExpectedVersion === 'number') {
              nextExpectedVersion += 1
            }
          }

          const toggleResult = await toggleTaskComplete(editingTask.id, Boolean(nextCompleted), {
            expectedVersion: nextExpectedVersion,
          })
          if (toggleResult && 'error' in toggleResult && toggleResult.error) {
            throw toggleResult.error
          }
        } else {
          const result = await updateTask(editingTask.id, updates, subtasksPayload, tagIds, tags)

          if (result.error) {
            const norm = normalizeMutationError(result.error)
            toast.showError(
              norm.kind === 'conflict' ? 'Task was modified elsewhere. Please refresh.' : 'Failed to update task'
            )
            throw result.error
          }
        }

        toast.showSuccess('Task updated successfully')
        if (typeof navigator === 'undefined' || navigator.onLine) {
          refetch({ background: true })
        }
      } else {
        // Only include defined fields to handle missing database columns gracefully
        const taskToCreate: Record<string, unknown> = {
          title: taskData.title!,
          description: taskData.description || null,
          date: taskData.date!,
          completed: false,
          order_index: calculateNextOrderIndex(tasks, taskData.date!),
        }
        
        // Only add optional fields if they have values
        if (taskData.recurrence) taskToCreate.recurrence = taskData.recurrence
        if (taskData.recurrence_parent_id) taskToCreate.recurrence_parent_id = taskData.recurrence_parent_id
        if ('priority' in taskData) taskToCreate.priority = taskData.priority ?? null
        if (taskData.reminder_time) taskToCreate.reminder_time = taskData.reminder_time
        if ('reminder_enabled' in taskData) taskToCreate.reminder_enabled = taskData.reminder_enabled
        
        const subtasksPayload = toSubtasksPayload(subtasks ?? [])
        const createdTags = tags ?? []
        const tagIds = createdTags.map(tag => tag.id)

        const result = await createTask(taskToCreate as Omit<Task, 'id' | 'user_id' | 'created_at'>, subtasksPayload, tagIds, createdTags)

        if (result.error) {
          toast.showError('Failed to create task')
          throw result.error
        }

        toast.showSuccess('Task created successfully')
        if (typeof navigator === 'undefined' || navigator.onLine) {
          refetch({ background: true })
        }
      }
      setEditingTask(null)
      setDefaultDate('')
      setTaskSubtasks([])
    } catch (error) {
      console.error('Error saving task:', error)
      throw error
    }
  }

  const handleSignOut = async () => {
    setShowSignOutConfirm(true)
  }

  const confirmSignOut = useCallback(async () => {
    const { error } = await signOut()
    if (error) {
      toast.showError('Failed to sign out. Please try again.')
    }
    setShowSignOutConfirm(false)
  }, [signOut, toast])

  const handleRescheduleTask = useCallback(async (task: Task, targetDate: string) => {
    if (!targetDate || !isValidDateString(targetDate) || targetDate === task.date || reschedulingTaskIds.has(task.id)) return
    setReschedulingTaskIds(prev => {
      const next = new Set(prev)
      next.add(task.id)
      return next
    })
    try {
      const updates: Partial<Task> = {
        date: targetDate,
        version: task.version,
        ...(task.reminder_time ? { reminder_time: syncReminderDate(task.reminder_time, targetDate) } : {}),
      }
      const { error } = await updateTask(task.id, updates)
      if (error) {
        const norm = normalizeMutationError(error)
        toast.showError(
          norm.kind === 'conflict' ? 'Task was modified elsewhere. Please refresh.' : 'Failed to reschedule task'
        )
      } else {
        toast.showSuccess(targetDate === todayStr ? 'Moved to today' : `Rescheduled to ${targetDate}`)
      }
    } finally {
      setReschedulingTaskIds(prev => {
        const next = new Set(prev)
        next.delete(task.id)
        return next
      })
    }
  }, [reschedulingTaskIds, updateTask, toast, todayStr])

  const handleMoveToToday = useCallback(async (task: Task) => {
    await handleRescheduleTask(task, todayStr)
  }, [handleRescheduleTask, todayStr])

  const handleMoveAllToToday = useCallback(async (tasksToMove: Task[]) => {
    if (isBulkMovingOverdue) return
    const eligible = selectEligibleOverdueTasks(tasksToMove, todayStr).filter(
      (t) => !reschedulingTaskIds.has(t.id)
    )
    if (eligible.length === 0) {
      setConfirmingBulkMove(false)
      return
    }

    setConfirmingBulkMove(false)
    setIsBulkMovingOverdue(true)
    setReschedulingTaskIds((prev) => {
      const next = new Set(prev)
      for (const t of eligible) next.add(t.id)
      return next
    })

    let succeeded = 0
    let failed = 0
    try {
      for (const task of eligible) {
        const updates: Partial<Task> = {
          date: todayStr,
          version: task.version,
          ...(task.reminder_time
            ? { reminder_time: syncReminderDate(task.reminder_time, todayStr) }
            : {}),
        }
        const { error } = await updateTask(task.id, updates)
        if (error) {
          failed += 1
        } else {
          succeeded += 1
        }
      }

      if (failed === 0) {
        toast.showSuccess(`Moved ${succeeded} ${succeeded === 1 ? 'task' : 'tasks'} to today`)
      } else if (succeeded > 0) {
        toast.showError(`Moved ${succeeded} of ${eligible.length} tasks to today (${failed} failed)`)
      } else {
        toast.showError('Failed to move overdue tasks to today')
      }
    } finally {
      setReschedulingTaskIds((prev) => {
        const next = new Set(prev)
        for (const t of eligible) next.delete(t.id)
        return next
      })
      setIsBulkMovingOverdue(false)
    }
  }, [isBulkMovingOverdue, reschedulingTaskIds, updateTask, toast, todayStr])

  // Memoize filter function to avoid recreating on every render
  const applyFilters = useCallback((taskList: Task[]) => {
    let filtered = taskList

    // Filter by completion status
    if (!showCompleted) {
      filtered = filtered.filter(t => !t.completed)
    }
    if (filterStatus === 'completed') {
      filtered = filtered.filter(t => t.completed)
    } else if (filterStatus === 'pending') {
      filtered = filtered.filter(t => !t.completed)
    }

    // Filter by priority
    if (filterPriority !== 'all') {
      filtered = filtered.filter(t => matchesPriorityFilter(t, filterPriority))
    }

    // Filter by tag
    if (filterTag) {
      filtered = filtered.filter(t => t.tags?.some(tag => tag.id === filterTag))
    }

    // Filter by today
    if (showTodayOnly) {
      filtered = filtered.filter(t => t.date === todayStr)
    }

    // Filter by overdue (incomplete tasks scheduled before today)
    if (showOverdueOnly) {
      filtered = filtered.filter(t => !t.completed && t.date < todayStr)
    }

    return filtered
  }, [showCompleted, filterStatus, filterPriority, filterTag, showTodayOnly, showOverdueOnly, todayStr])

  // Keep active tag filter valid if the selected tag is deleted
  useEffect(() => {
    setFilterTag((prev) =>
      reconcileFilterTag(prev, allTags, tagsLoading, {
        error: tagsError,
        hasLoaded: tagsHasLoaded,
      })
    )
  }, [allTags, tagsLoading, tagsError, tagsHasLoaded])

  // Sync task.tags display with shared tag store only after tags have loaded cleanly without error
  const tagMap = useMemo(() => new Map(allTags.map((t) => [t.id, t])), [allTags])

  const syncTasksTags = useCallback(
    (list: Task[]) => {
      if (tagsLoading || Boolean(tagsError) || !tagsHasLoaded) return list
      return syncTasksWithTags(list, tagMap, deletedTagIds)
    },
    [tagMap, deletedTagIds, tagsLoading, tagsError, tagsHasLoaded]
  )

  const tasksWithSyncedTags = useMemo(() => syncTasksTags(tasks), [syncTasksTags, tasks])
  const todayTasksWithSyncedTags = useMemo(() => syncTasksTags(todayTasks), [syncTasksTags, todayTasks])
  const overdueTasksWithSyncedTags = useMemo(() => syncTasksTags(overdueTasks), [syncTasksTags, overdueTasks])

  todayTasksRef.current = todayTasksWithSyncedTags
  overdueTasksRef.current = overdueTasksWithSyncedTags
  extraSliceTasksRef.current = useMemo(() => {
    const byId = new Map<string, Task>()
    for (const t of todayTasksWithSyncedTags) byId.set(t.id, t)
    for (const t of overdueTasksWithSyncedTags) byId.set(t.id, t)
    return Array.from(byId.values())
  }, [todayTasksWithSyncedTags, overdueTasksWithSyncedTags])

  // Memoize filtered tasks to avoid recomputing on every render
  const filteredTasks = useMemo(() => {
    const sourceTasks = showOverdueOnly
      ? overdueTasksWithSyncedTags
      : showTodayOnly && !primaryCoversToday && !searchQuery.trim()
        ? todayTasksWithSyncedTags
        : tasksWithSyncedTags
    const trimmed = searchQuery.trim()
    const searchFiltered = trimmed
      ? sourceTasks.filter(task => matchesSearchQuery(task, trimmed))
      : sourceTasks

    const result = applyFilters(searchFiltered)
    return sortByPriority ? sortTasksByPriority(result) : result
  }, [showOverdueOnly, showTodayOnly, primaryCoversToday, overdueTasksWithSyncedTags, todayTasksWithSyncedTags, tasksWithSyncedTags, searchQuery, applyFilters, sortByPriority])

  const dailyPlan = useMemo(
    () => buildDailyPlan(todayTasksWithSyncedTags, overdueTasksWithSyncedTags, todayStr),
    [todayTasksWithSyncedTags, overdueTasksWithSyncedTags, todayStr]
  )

  const personalPlanKey = getPersonalPlanStorageKey(user?.id, todayStr)
  const personalPlanHydratedKeyRef = useRef<string | null>(null)
  const [personalPlanIds, setPersonalPlanIds] = useState<string[]>(() => {
    const storage = typeof localStorage !== 'undefined' ? localStorage : null
    personalPlanHydratedKeyRef.current = personalPlanKey
    return loadPersonalPlanIds(storage, personalPlanKey)
  })

  useEffect(() => {
    const storage = typeof localStorage !== 'undefined' ? localStorage : null
    if (personalPlanHydratedKeyRef.current !== personalPlanKey) {
      personalPlanHydratedKeyRef.current = personalPlanKey
      setPersonalPlanIds(loadPersonalPlanIds(storage, personalPlanKey))
      return
    }
    savePersonalPlanIds(storage, personalPlanKey, personalPlanIds)
  }, [personalPlanKey, personalPlanIds])

  const taskEstimatesKey = getTaskEstimatesStorageKey(user?.id)
  const taskEstimatesHydratedKeyRef = useRef<string | null>(null)
  const [taskEstimates, setTaskEstimates] = useState<TaskEstimateMap>(() => {
    const storage = typeof localStorage !== 'undefined' ? localStorage : null
    taskEstimatesHydratedKeyRef.current = taskEstimatesKey
    return loadTaskEstimates(storage, taskEstimatesKey)
  })

  useEffect(() => {
    const storage = typeof localStorage !== 'undefined' ? localStorage : null
    if (taskEstimatesHydratedKeyRef.current !== taskEstimatesKey) {
      taskEstimatesHydratedKeyRef.current = taskEstimatesKey
      setTaskEstimates(loadTaskEstimates(storage, taskEstimatesKey))
      return
    }
    saveTaskEstimates(storage, taskEstimatesKey, taskEstimates)
  }, [taskEstimatesKey, taskEstimates])

  const dailyCapacityKey = getDailyCapacityStorageKey(user?.id, todayStr)
  const dailyCapacityHydratedKeyRef = useRef<string | null>(null)
  const [dailyCapacityMinutes, setDailyCapacityMinutes] = useState<number | null>(() => {
    const storage = typeof localStorage !== 'undefined' ? localStorage : null
    dailyCapacityHydratedKeyRef.current = dailyCapacityKey
    return loadDailyCapacity(storage, dailyCapacityKey)
  })

  useEffect(() => {
    const storage = typeof localStorage !== 'undefined' ? localStorage : null
    if (dailyCapacityHydratedKeyRef.current !== dailyCapacityKey) {
      dailyCapacityHydratedKeyRef.current = dailyCapacityKey
      setDailyCapacityMinutes(loadDailyCapacity(storage, dailyCapacityKey))
      return
    }
    saveDailyCapacity(storage, dailyCapacityKey, dailyCapacityMinutes)
  }, [dailyCapacityKey, dailyCapacityMinutes])

  const dismissedCalibrationKey = getDismissedCalibrationKey(user?.id)
  const dismissedCalibrationHydratedRef = useRef<string | null>(null)
  const [dismissedCalibrations, setDismissedCalibrations] = useState<DismissedCalibrationMap>(() => {
    const storage = typeof localStorage !== 'undefined' ? localStorage : null
    dismissedCalibrationHydratedRef.current = dismissedCalibrationKey
    return loadDismissedCalibrations(storage, dismissedCalibrationKey)
  })

  useEffect(() => {
    const storage = typeof localStorage !== 'undefined' ? localStorage : null
    if (dismissedCalibrationHydratedRef.current !== dismissedCalibrationKey) {
      dismissedCalibrationHydratedRef.current = dismissedCalibrationKey
      setDismissedCalibrations(loadDismissedCalibrations(storage, dismissedCalibrationKey))
      return
    }
    saveDismissedCalibrations(storage, dismissedCalibrationKey, dismissedCalibrations)
  }, [dismissedCalibrationKey, dismissedCalibrations])

  const planningInsightsData = (() => {
    const storage = typeof window !== 'undefined' ? window.localStorage : null
    const history = loadFocusHistory(storage, getFocusHistoryStorageKey(user?.id))
    const daily = computeDailyExecutionSummary(history, todayStr, taskEstimates)
    const weekly = computeWeeklyExecutionSummary(tasksWithSyncedTags, history, weekStart, taskEstimates)
    const accuracies = computeAllTaskEstimateAccuracies(tasksWithSyncedTags, taskEstimates, history)
    const calibrationSuggestions = accuracies.filter(
      (a) =>
        (a.status === 'too_low' || a.status === 'too_high') &&
        a.suggestedMinutes !== null &&
        (dismissedCalibrations[a.taskId] ?? 0) < a.sessionCount
    )
    const insights = generatePlanningInsights(daily, weekly, accuracies)
    return { daily, weekly, calibrationSuggestions, insights }
  })()

  const [templatesOpen, setTemplatesOpen] = useState(false)
  const taskTemplatesKey = getTaskTemplatesStorageKey(user?.id)
  const taskTemplatesHydratedKeyRef = useRef<string | null>(null)
  const [taskTemplates, setTaskTemplates] = useState<TaskTemplate[]>(() => {
    const storage = typeof localStorage !== 'undefined' ? localStorage : null
    taskTemplatesHydratedKeyRef.current = taskTemplatesKey
    return loadTaskTemplates(storage, taskTemplatesKey)
  })

  useEffect(() => {
    const storage = typeof localStorage !== 'undefined' ? localStorage : null
    if (taskTemplatesHydratedKeyRef.current !== taskTemplatesKey) {
      taskTemplatesHydratedKeyRef.current = taskTemplatesKey
      setTaskTemplates(loadTaskTemplates(storage, taskTemplatesKey))
      return
    }
    saveTaskTemplates(storage, taskTemplatesKey, taskTemplates)
  }, [taskTemplatesKey, taskTemplates])

  const [timelineOpen, setTimelineOpen] = useState(false)
  const timeBlocksKey = getTimeBlocksStorageKey(user?.id)
  const timeBlocksHydratedKeyRef = useRef<string | null>(null)
  const [timeBlocks, setTimeBlocks] = useState<TimeBlock[]>(() => {
    const storage = typeof localStorage !== 'undefined' ? localStorage : null
    timeBlocksHydratedKeyRef.current = timeBlocksKey
    return loadTimeBlocks(storage, timeBlocksKey)
  })

  useEffect(() => {
    const storage = typeof localStorage !== 'undefined' ? localStorage : null
    if (timeBlocksHydratedKeyRef.current !== timeBlocksKey) {
      timeBlocksHydratedKeyRef.current = timeBlocksKey
      setTimeBlocks(loadTimeBlocks(storage, timeBlocksKey))
      return
    }
    saveTimeBlocks(storage, timeBlocksKey, timeBlocks)
  }, [timeBlocksKey, timeBlocks])

  // Memoize week stats to avoid recalculating on every render
  const weekStats = useMemo(() => ({
    total: filteredTasks.length,
    completed: filteredTasks.filter(t => t.completed).length,
    pending: filteredTasks.filter(t => !t.completed).length,
    highPriority: filteredTasks.filter(t => t.priority === 'high').length,
  }), [filteredTasks])

  if (!hasInitialized && loading && tasks.length === 0 && !debouncedSearchQuery && !searchQuery.trim()) {
    return <LoadingSpinner fullScreen />
  }

  return (
    <div className="h-[100dvh] flex flex-col overflow-hidden">
      {/* Skip link for keyboard navigation */}
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>
      
      <NetworkStatus />
      
      {/* Top Nav */}
      <motion.header
        initial={{ opacity: 0, y: -20 }}
        animate={{ opacity: 1, y: 0 }}
        className="border-b border-gray-200 dark:border-gray-800 px-4 md:px-6 py-3 md:py-4 flex-shrink-0"
      >
        <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-3 mb-3 md:mb-4">
          <div className="flex flex-wrap items-center justify-between w-full lg:w-auto gap-2 sm:gap-3">
            <h1 className="text-xl md:text-2xl font-bold tracking-tight text-gray-900 dark:text-white">
              wkly
            </h1>
            <button
              type="button"
              onClick={() => {
                editRequestIdRef.current += 1
                setEditingTask(null)
                setDefaultDate(format(new Date(), 'yyyy-MM-dd'))
                setDefaultTime(undefined)
                setIsModalOpen(true)
              }}
              aria-label="New task"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-black text-white hover:bg-gray-800 dark:bg-white dark:text-black dark:hover:bg-gray-200 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-gray-900 dark:focus-visible:ring-white shadow-sm"
            >
              <span className="material-symbols-outlined text-sm" aria-hidden="true">add</span>
              <span>New Task</span>
            </button>
            {import.meta.env.DEV && isDemoModeAllowed() && isDemoUser(user) && (
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs bg-gray-100 dark:bg-gray-900 text-gray-700 dark:text-gray-300 border border-gray-200 dark:border-gray-800">
                <span className="font-medium">Demo Mode</span>
                <button
                  type="button"
                  onClick={() => {
                    resetDemoData()
                    refetch({ background: true })
                    setFocusVersion((v) => v + 1)
                    toast.showInfo('Demo data reset to defaults.')
                  }}
                  className="underline hover:no-underline font-medium"
                >
                  Reset
                </button>
              </div>
            )}

            {/* Unified Date Navigation */}
            <div data-tour="week-navigation" className="flex items-center gap-1 bg-gray-100 dark:bg-gray-900 rounded-lg p-1 border border-gray-200 dark:border-gray-800">
              <button
                type="button"
                onClick={() =>
                  setWeekStart((prev) =>
                    viewMode === 'day'
                      ? addDays(prev, -1)
                      : viewMode === 'week'
                      ? addWeeks(prev, -1)
                      : addMonths(prev, -1)
                  )
                }
                aria-label="Previous period"
                title="Previous period"
                className="p-1 rounded-md text-gray-600 dark:text-gray-300 hover:bg-white dark:hover:bg-black transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-gray-900 dark:focus-visible:ring-white"
              >
                <span className="material-symbols-outlined text-base" aria-hidden="true">chevron_left</span>
              </button>
              <span
                data-testid="planner-period-label"
                className="px-2 text-xs font-medium text-gray-900 dark:text-gray-100 whitespace-nowrap"
              >
                {viewMode === 'day'
                  ? format(weekStart, 'EEE, MMM d, yyyy')
                  : viewMode === 'week'
                  ? `${format(startOfWeek(weekStart, { weekStartsOn: 1 }), 'MMM d')} – ${format(endOfWeek(weekStart, { weekStartsOn: 1 }), 'MMM d, yyyy')}`
                  : format(weekStart, 'MMMM yyyy')}
              </span>
              <input
                type="date"
                aria-label="Jump to date"
                title="Jump to date"
                value={format(weekStart, 'yyyy-MM-dd')}
                onChange={(e) => {
                  if (e.target.value) {
                    setWeekStart(parseISO(e.target.value))
                  }
                }}
                className="w-7 h-7 p-0.5 rounded-md border border-transparent hover:border-gray-300 dark:hover:border-gray-700 bg-transparent text-xs text-gray-600 dark:text-gray-300 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-gray-900 dark:focus-visible:ring-white"
              />
              <button
                type="button"
                onClick={() =>
                  setWeekStart((prev) =>
                    viewMode === 'day'
                      ? addDays(prev, 1)
                      : viewMode === 'week'
                      ? addWeeks(prev, 1)
                      : addMonths(prev, 1)
                  )
                }
                aria-label="Next period"
                title="Next period"
                className="p-1 rounded-md text-gray-600 dark:text-gray-300 hover:bg-white dark:hover:bg-black transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-gray-900 dark:focus-visible:ring-white"
              >
                <span className="material-symbols-outlined text-base" aria-hidden="true">chevron_right</span>
              </button>
              {(() => {
                const isCurrentPeriod =
                  viewMode === 'day'
                    ? isToday(weekStart)
                    : viewMode === 'week'
                    ? isSameWeek(weekStart, new Date(), { weekStartsOn: 1 })
                    : isSameMonth(weekStart, new Date())
                return (
                  <button
                    type="button"
                    onClick={goToToday}
                    aria-label="Go to today"
                    aria-current={isCurrentPeriod ? 'date' : undefined}
                    title="Go to today"
                    className={`ml-0.5 px-2 py-1 text-xs font-medium rounded-md transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-gray-900 dark:focus-visible:ring-white ${
                      isCurrentPeriod
                        ? 'bg-white dark:bg-black text-gray-900 dark:text-white shadow-sm'
                        : 'text-gray-700 dark:text-gray-200 hover:bg-white dark:hover:bg-black'
                    }`}
                  >
                    Today
                  </button>
                )
              })()}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 md:gap-4 text-xs md:text-sm">
            <div className="hidden lg:block text-gray-500 dark:text-gray-400 truncate max-w-[140px] lg:max-w-[200px]">
              {user?.email}
            </div>

            {/* View Toggle */}
            <div
              role="group"
              aria-label="Calendar view"
              className="flex items-center gap-1 bg-gray-100 dark:bg-gray-900 rounded-lg p-1 border border-gray-200 dark:border-gray-800"
            >
              <button
                type="button"
                onClick={() => setViewMode('day')}
                aria-pressed={viewMode === 'day'}
                className={`flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-gray-900 dark:focus-visible:ring-white ${
                  viewMode === 'day'
                    ? 'bg-white dark:bg-black text-gray-900 dark:text-white shadow-sm'
                    : 'text-gray-500 hover:text-gray-900 dark:hover:text-gray-100'
                }`}
                aria-label="Day view"
                title="Day view"
              >
                <span className="material-symbols-outlined text-sm" aria-hidden="true">today</span>
                <span className="hidden sm:inline">Day</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('week')}
                aria-pressed={viewMode === 'week'}
                className={`flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-gray-900 dark:focus-visible:ring-white ${
                  viewMode === 'week'
                    ? 'bg-white dark:bg-black text-gray-900 dark:text-white shadow-sm'
                    : 'text-gray-500 hover:text-gray-900 dark:hover:text-gray-100'
                }`}
                aria-label="Week view"
                title="Week view"
              >
                <span className="material-symbols-outlined text-sm" aria-hidden="true">view_week</span>
                <span className="hidden sm:inline">Week</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('month')}
                aria-pressed={viewMode === 'month'}
                className={`flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-gray-900 dark:focus-visible:ring-white ${
                  viewMode === 'month'
                    ? 'bg-white dark:bg-black text-gray-900 dark:text-white shadow-sm'
                    : 'text-gray-500 hover:text-gray-900 dark:hover:text-gray-100'
                }`}
                aria-label="Month view"
                title="Month view"
              >
                <span className="material-symbols-outlined text-sm" aria-hidden="true">calendar_month</span>
                <span className="hidden sm:inline">Month</span>
              </button>
            </div>

            <button
              onClick={toggleTheme}
              aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              className="p-2 rounded-lg text-gray-500 hover:text-black dark:hover:text-white hover:bg-gray-100 dark:hover:bg-gray-900 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white flex items-center justify-center"
              title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              data-tour="theme-toggle"
            >
              <span className="material-symbols-outlined text-xl" aria-hidden="true">{isDark ? 'light_mode' : 'dark_mode'}</span>
            </button>

            <button
              type="button"
              onClick={() => setDailyPlanOpen((prev) => !prev)}
              aria-expanded={dailyPlanOpen}
              aria-label="Toggle Daily Plan"
              title="Daily Plan"
              className={`px-2.5 py-1.5 rounded text-xs font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white ${
                dailyPlanOpen
                  ? 'bg-black text-white dark:bg-white dark:text-black'
                  : 'bg-gray-100 text-gray-800 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-700'
              }`}
            >
              Plan{dailyPlan.totalPendingCount > 0 ? ` (${dailyPlan.totalPendingCount})` : ''}
            </button>

            <button
              type="button"
              onClick={() => setTimelineOpen(true)}
              aria-label="Open daily time-blocked schedule"
              aria-expanded={timelineOpen}
              aria-haspopup="dialog"
              className="p-2 rounded-lg text-gray-500 hover:text-black dark:hover:text-white hover:bg-gray-100 dark:hover:bg-gray-900 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white flex items-center justify-center"
              title="Time-Blocked Schedule"
            >
              <span className="material-symbols-outlined text-xl" aria-hidden="true">schedule</span>
            </button>

            <button
              type="button"
              onClick={() => setTemplatesOpen(true)}
              aria-label="Open template library"
              aria-expanded={templatesOpen}
              aria-haspopup="dialog"
              className="p-2 rounded-lg text-gray-500 hover:text-black dark:hover:text-white hover:bg-gray-100 dark:hover:bg-gray-900 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white flex items-center justify-center"
              title="Templates"
            >
              <span className="material-symbols-outlined text-xl" aria-hidden="true">library_books</span>
            </button>

            <button
              type="button"
              onClick={() => setStatsOpen(!statsOpen)}
              aria-label="View weekly statistics"
              aria-expanded={statsOpen}
              className="p-2 rounded-lg text-gray-500 hover:text-black dark:hover:text-white hover:bg-gray-100 dark:hover:bg-gray-900 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white flex items-center justify-center"
              title="Weekly stats (Ctrl+S)"
              data-tour="stats"
            >
              <span className="material-symbols-outlined text-xl" aria-hidden="true">bar_chart</span>
            </button>

            <button
              type="button"
              onClick={() => setFocusMode(true)}
              aria-label="Enter focus mode"
              className="p-2 rounded-lg text-gray-500 hover:text-black dark:hover:text-white hover:bg-gray-100 dark:hover:bg-gray-900 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white flex items-center justify-center"
              title="Focus Mode (Ctrl+F)"
              data-tour="focus-mode"
            >
              <span className="material-symbols-outlined text-xl" aria-hidden="true">target</span>
            </button>

            <button
              onClick={() => setShowShortcuts(true)}
              aria-label="View keyboard shortcuts"
              className="p-2 rounded-lg text-gray-500 hover:text-black dark:hover:text-white hover:bg-gray-100 dark:hover:bg-gray-900 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white flex items-center justify-center"
              title="Keyboard shortcuts (?)"
              data-tour="shortcuts"
            >
              <span className="material-symbols-outlined text-xl" aria-hidden="true">keyboard</span>
            </button>

            <button
              onClick={() => setShowOnboarding(true)}
              aria-label="Show tour"
              className="p-2 rounded-lg text-gray-500 hover:text-black dark:hover:text-white hover:bg-gray-100 dark:hover:bg-gray-900 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white flex items-center justify-center"
              title="Show tour"
              data-tour="tour-button"
            >
              <span className="material-symbols-outlined text-xl" aria-hidden="true">help</span>
            </button>

            <Link
              to="/settings"
              aria-label="Account Settings"
              className="p-2 rounded-lg text-gray-500 hover:text-black dark:hover:text-white hover:bg-gray-100 dark:hover:bg-gray-900 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white flex items-center justify-center"
              title="Settings"
            >
              <span className="material-symbols-outlined text-xl" aria-hidden="true">settings</span>
            </Link>

            <button
              onClick={handleSignOut}
              aria-label="Sign out"
              className="p-2 rounded-lg text-gray-500 hover:text-black dark:hover:text-white hover:bg-gray-100 dark:hover:bg-gray-900 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white flex items-center justify-center"
              title="Sign out"
            >
              <span className="material-symbols-outlined text-xl" aria-hidden="true">logout</span>
            </button>
          </div>
        </div>

        {/* Row 2: Quick Add + Search side-by-side on desktop */}
        <div className="flex flex-col md:flex-row items-stretch md:items-center gap-2.5">
          <div className="flex-1 min-w-0" data-tour="quick-add">
            <QuickAddTask 
              defaultDate={viewMode === 'day' ? format(weekStart, 'yyyy-MM-dd') : undefined}
              onCreateTask={async (parsed) => {
                // Convert local time string to full ISO timestamp preserving user local timezone
                const reminderTime = parsed.time
                  ? formatReminderInstant(parsed.date, parsed.time)
                  : null
                
                const result = await createTask({
                  title: parsed.title,
                  description: parsed.description || null,
                  date: parsed.date,
                  completed: false,
                  order_index: calculateNextOrderIndex(tasks, parsed.date),
                  reminder_time: reminderTime,
                  recurrence: null,
                  recurrence_parent_id: null,
                  priority: parsed.priority || 'medium',
                })
                
                if (result.error) {
                  toast.showError('Failed to create task')
                  return false
                } else {
                  toast.showSuccess('Task created successfully')
                  return true
                }
              }}
            />
          </div>

          {/* Search */}
          <div className="relative w-full md:w-72 lg:w-80 flex-shrink-0">
            <span
              className="material-symbols-outlined text-lg text-gray-400 pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            >
              search
            </span>
            <input
              ref={searchInputRef}
              type="text"
              placeholder="Search tasks... (Ctrl+K or /)"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              aria-label="Search tasks"
              className="w-full pl-9 pr-9 py-2 text-sm border border-gray-300 dark:border-gray-700 
                         rounded-lg bg-white dark:bg-gray-950 
                         focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white focus:border-black dark:focus:border-white
                         transition-all"
              data-tour="search"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                title="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-gray-400 hover:text-black dark:hover:text-white rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white"
              >
                <span className="material-symbols-outlined text-base" aria-hidden="true">close</span>
              </button>
            )}
          </div>
        </div>

        {/* Quick Filters */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 mt-3 pt-3 border-t border-gray-200 dark:border-gray-800">
          <div className="flex flex-wrap items-center gap-2" data-tour="filters">
            <select
              value={filterPriority}
              onChange={(e) => setFilterPriority(e.target.value as PriorityFilter)}
              aria-label="Filter by priority"
              className="px-2.5 py-1.5 text-xs rounded bg-gray-100 dark:bg-gray-900 text-gray-700 dark:text-gray-300 border border-transparent focus:border-gray-300 dark:focus:border-gray-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white"
            >
              <option value="all">All priorities</option>
              <option value="high">High priority</option>
              <option value="medium">Medium priority</option>
              <option value="low">Low priority</option>
            </select>
            <button
              type="button"
              onClick={() => setSortByPriority(!sortByPriority)}
              aria-label={sortByPriority ? 'Disable priority sorting' : 'Sort tasks by priority'}
              aria-pressed={sortByPriority}
              title={
                sortByPriority
                  ? 'Sorted by priority — intra-day manual order is locked; drag between days to reschedule'
                  : 'Sort tasks by priority'
              }
              className={`px-3 py-1.5 text-xs rounded transition-all flex items-center gap-1 ${
                sortByPriority
                  ? 'bg-gray-900 dark:bg-gray-100 text-white dark:text-black'
                  : 'bg-gray-100 dark:bg-gray-900 text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-800'
              }`}
            >
              {sortByPriority ? 'Sorted: Priority' : 'Sort: Priority'}
            </button>
            <button
              onClick={() => {
                const next = !showTodayOnly
                setShowTodayOnly(next)
                if (next) {
                  setShowOverdueOnly(false)
                  setWeekStart(new Date())
                }
              }}
              aria-label={showTodayOnly ? 'Show all days' : 'Show only today'}
              aria-pressed={showTodayOnly}
              className={`px-3 py-1.5 text-xs rounded transition-all ${
                showTodayOnly
                  ? 'bg-gray-900 dark:bg-gray-100 text-white dark:text-black'
                  : 'bg-gray-100 dark:bg-gray-900 text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-800'
              }`}
            >
              Today Only
            </button>
            {(() => {
              const overdueCount = overdueTasks.length
              if (overdueCount === 0 && !showOverdueOnly) return null
              return (
                <button
                  type="button"
                  onClick={() => {
                    const next = !showOverdueOnly
                    setShowOverdueOnly(next)
                    setConfirmingBulkMove(false)
                    if (next) setShowTodayOnly(false)
                  }}
                  aria-label={
                    showOverdueOnly
                      ? 'Show all tasks'
                      : `Show ${overdueCount} overdue ${overdueCount === 1 ? 'task' : 'tasks'}`
                  }
                  aria-pressed={showOverdueOnly}
                  className={`px-3 py-1.5 text-xs rounded transition-all ${
                    showOverdueOnly
                      ? 'bg-gray-900 dark:bg-gray-100 text-white dark:text-black'
                      : 'bg-gray-100 dark:bg-gray-900 text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-800'
                  }`}
                >
                  Overdue ({overdueCount})
                </button>
              )
            })()}
            <button
              onClick={() => setShowCompleted(!showCompleted)}
              aria-label={showCompleted ? 'Hide completed tasks' : 'Show completed tasks'}
              aria-pressed={!showCompleted}
              className={`px-3 py-1.5 text-xs rounded transition-all ${
                !showCompleted
                  ? 'bg-gray-900 dark:bg-gray-100 text-white dark:text-black'
                  : 'bg-gray-100 dark:bg-gray-900 text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-800'
              }`}
            >
              {showCompleted ? 'Hide Completed' : 'Show Completed'}
            </button>
            
            {/* Tag Filter */}
            {allTags.length > 0 && (
              <select
                value={filterTag || ''}
                onChange={(e) => setFilterTag(e.target.value || null)}
                className="px-3 py-1.5 text-xs rounded bg-gray-100 dark:bg-gray-900 border border-gray-300 dark:border-gray-700
                         text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-800 transition-all"
                aria-label="Filter by tag"
              >
                <option value="">All Tags</option>
                {allTags.map(tag => (
                  <option key={tag.id} value={tag.id}>
                    {tag.name}
                  </option>
                ))}
              </select>
            )}
            {(filterPriority !== 'all' ||
              filterStatus !== 'all' ||
              filterTag !== null ||
              showTodayOnly ||
              showOverdueOnly ||
              !showCompleted ||
              sortByPriority ||
              searchQuery.trim().length > 0) && (
              <button
                type="button"
                onClick={() => {
                  setFilterPriority('all')
                  setFilterStatus('all')
                  setFilterTag(null)
                  setShowTodayOnly(false)
                  setShowOverdueOnly(false)
                  setShowCompleted(true)
                  setSortByPriority(false)
                  setSearchQuery('')
                }}
                aria-label="Clear all filters"
                className="px-2.5 py-1.5 text-xs font-medium text-gray-600 dark:text-gray-300 hover:text-black dark:hover:text-white border border-gray-200 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-800 rounded transition-colors"
                title="Clear all filters"
              >
                Clear filters
              </button>
            )}
          </div>
          
          <div className="text-xs text-gray-500">
            {weekStats.total} {weekStats.total === 1 ? 'task' : 'tasks'} · {weekStats.completed} done · {weekStats.pending} pending
          </div>
        </div>
      </motion.header>

      {/* Stats Panel */}
      <Suspense fallback={null}>
        <StatsPanel
          tasks={weekStatsTasks}
          weekStart={weekStart}
          isOpen={statsOpen}
          onToggle={() => setStatsOpen(!statsOpen)}
          userId={user?.id}
          focusVersion={focusVersion}
        />
      </Suspense>

      {/* Main Content */}
      <main id="main-content" tabIndex={-1} className="flex-1 min-h-0 overflow-hidden focus:outline-none flex flex-col" role="main" aria-label="Task planner">
        {dailyPlanOpen && !debouncedSearchQuery && !showOverdueOnly && (
          <DailyPlanBar
            plan={dailyPlan}
            personalPlanIds={personalPlanIds}
            taskEstimates={taskEstimates}
            dailyCapacityMinutes={dailyCapacityMinutes}
            focusedSecondsToday={planningInsightsData.daily.totalFocusedSeconds}
            insights={planningInsightsData.insights}
            weeklySummary={planningInsightsData.weekly}
            calibrationSuggestions={planningInsightsData.calibrationSuggestions}
            onAcceptCalibration={(taskId, suggestedMinutes) =>
              setTaskEstimates((prev) => setTaskEstimate(prev, taskId, suggestedMinutes))
            }
            onDismissCalibration={(taskId, sessionCount) =>
              setDismissedCalibrations((prev) => ({ ...prev, [taskId]: sessionCount }))
            }
            onSetTaskEstimate={(taskId, minutes) =>
              setTaskEstimates((prev) => setTaskEstimate(prev, taskId, minutes))
            }
            onSetDailyCapacity={setDailyCapacityMinutes}
            onAddToPlan={(taskId) => setPersonalPlanIds((prev) => addToPersonalPlan(prev, taskId))}
            onRemoveFromPlan={(taskId) => setPersonalPlanIds((prev) => removeFromPersonalPlan(prev, taskId))}
            onMovePlanItem={(index, direction) =>
              setPersonalPlanIds((prev) => {
                const activeIds = new Set(dailyPlan.recommendations.map((r) => r.task.id))
                return movePersonalPlanItem(prev.filter((id) => activeIds.has(id)), index, direction)
              })
            }
            onResetPlan={() => setPersonalPlanIds([])}
            onFocusTask={(taskId) => {
              setFocusTaskId(taskId)
              setFocusMode(true)
            }}
            onToggleTask={toggleTaskComplete}
          />
        )}
        {hasInitialized && (loading || isSearchPending) && !fetchError && !searchQuery.trim() && (
          <div
            role="status"
            aria-live="polite"
            className="mx-4 md:mx-6 mt-2 text-xs text-gray-500 dark:text-gray-400 flex-shrink-0"
          >
            Loading tasks...
          </div>
        )}
        {!loading &&
          !fetchError &&
          !searchQuery.trim() &&
          !showOverdueOnly &&
          tasks.length > 0 &&
          filteredTasks.length === 0 &&
          (filterPriority !== 'all' ||
            filterStatus !== 'all' ||
            filterTag !== null ||
            showTodayOnly ||
            !showCompleted) && (
            <div
              role="status"
              className="mx-4 md:mx-6 mt-3 px-4 py-2.5 rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 flex items-center justify-between gap-3 flex-shrink-0"
            >
              <span className="text-xs sm:text-sm text-amber-800 dark:text-amber-200">
                No tasks match the active filters.
              </span>
              <button
                type="button"
                onClick={() => {
                  setFilterPriority('all');
                  setFilterStatus('all');
                  setFilterTag(null);
                  setShowTodayOnly(false);
                  setShowCompleted(true);
                }}
                className="text-xs font-medium px-2.5 py-1 rounded bg-amber-100 hover:bg-amber-200 dark:bg-amber-900/60 dark:hover:bg-amber-900 text-amber-900 dark:text-amber-100 transition-colors flex-shrink-0"
              >
                Clear filters
              </button>
            </div>
          )}
        {fetchError && (
          <div
            role="alert"
            className="mx-4 md:mx-6 mt-3 px-4 py-2.5 rounded-lg border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 flex items-center justify-between gap-3 flex-shrink-0"
          >
            <span className="text-xs sm:text-sm text-red-700 dark:text-red-300">
              {fetchError}
            </span>
            <button
              type="button"
              onClick={() => void refetch()}
              className="px-3 py-1 text-xs font-medium rounded bg-black text-white dark:bg-white dark:text-black hover:opacity-90 flex-shrink-0"
            >
              Retry
            </button>
          </div>
        )}
        {rangeTruncated && !loading && !fetchError && !searchQuery.trim() && !showOverdueOnly && (
          <div
            role="status"
            aria-live="polite"
            className="mx-4 md:mx-6 mt-2 px-3 py-1.5 rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-xs text-amber-800 dark:text-amber-200 flex-shrink-0"
          >
            Showing the first batch of tasks for this date range. Switch to a narrower view (e.g. Week or Day) to see all tasks.
          </div>
        )}
        {searchQuery.trim() ? (
          <div className="h-full overflow-y-auto p-6">
            <div className="max-w-4xl mx-auto">
              {(filteredTasks.length > 0 || ((isSearchPending || loading) && !fetchError)) && (
                <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                  <h2 className="text-lg font-light text-gray-600 dark:text-gray-400">
                    {filteredTasks.length > 0
                      ? showOverdueOnly
                        ? `Found ${filteredTasks.length} overdue ${filteredTasks.length === 1 ? 'task' : 'tasks'}`
                        : `Found ${filteredTasks.length} ${filteredTasks.length === 1 ? 'task' : 'tasks'}`
                      : 'Searching tasks...'}
                  </h2>
                  {(isSearchPending || loading) && (
                    <span
                      role="status"
                      aria-live="polite"
                      className="text-xs text-gray-500 dark:text-gray-400"
                    >
                      Updating search results...
                    </span>
                  )}
                </div>
              )}
              {searchTruncated && !isSearchPending && !loading && (
                <div
                  role="status"
                  className="mb-4 px-3 py-2 rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-xs text-amber-800 dark:text-amber-200"
                >
                  Showing the first batch of matching results. Narrow your search query for more specific matches.
                </div>
              )}
              <div className="space-y-2">
                {filteredTasks.length === 0 ? (
                  isSearchPending || loading ? (
                    <div role="status" className="text-center py-12 text-gray-400">
                      <div className="mb-2 text-lg font-light">Searching tasks...</div>
                      <p className="text-sm">Looking across titles, descriptions, tags, and checklists</p>
                    </div>
                  ) : fetchError ? (
                    <div className="text-center py-12 text-gray-400">
                      <div className="mb-2 text-lg font-light">Search unavailable</div>
                      <p className="text-sm">Could not load search results. Use Retry above to try again.</p>
                    </div>
                  ) : (
                    <div className="text-center py-12 text-gray-400">
                      <div className="mb-2 text-2xl font-light">No Results</div>
                      <p>No tasks found matching "{searchQuery}"</p>
                    </div>
                  )
                ) : (
                  filteredTasks.map((task) => (
                    <div key={task.id} className="max-w-2xl">
                      <TaskCard
                        task={task}
                        onEdit={handleTaskEdit}
                        onToggle={toggleTaskComplete}
                        onDelete={deleteTask}
                        onToggleSubtask={handleToggleSubtask}
                        showDate={true}
                      />
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        ) : showOverdueOnly ? (
          <div className="h-full overflow-y-auto p-4 sm:p-6">
            <div className="max-w-3xl mx-auto">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <h2 className="text-base sm:text-lg font-light text-gray-700 dark:text-gray-300">
                  Overdue ({filteredTasks.length})
                </h2>
                {filteredTasks.length > 0 && (
                  <div className="flex items-center gap-2">
                    {confirmingBulkMove ? (
                      <>
                        <span className="text-xs text-gray-600 dark:text-gray-400">
                          Move {filteredTasks.length} {filteredTasks.length === 1 ? 'task' : 'tasks'} to today?
                        </span>
                        <button
                          type="button"
                          disabled={isBulkMovingOverdue}
                          onClick={() => void handleMoveAllToToday(filteredTasks)}
                          className="px-3 py-1.5 text-xs font-medium rounded bg-black text-white dark:bg-white dark:text-black hover:opacity-90 disabled:opacity-50"
                        >
                          {isBulkMovingOverdue ? 'Moving...' : 'Confirm'}
                        </button>
                        <button
                          type="button"
                          disabled={isBulkMovingOverdue}
                          onClick={() => setConfirmingBulkMove(false)}
                          className="px-3 py-1.5 text-xs rounded border border-gray-300 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-800 disabled:opacity-50"
                        >
                          Cancel
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        disabled={isBulkMovingOverdue}
                        onClick={() => setConfirmingBulkMove(true)}
                        className="px-3 py-1.5 text-xs font-medium rounded bg-black text-white dark:bg-white dark:text-black hover:opacity-90 disabled:opacity-50"
                      >
                        Move all to today
                      </button>
                    )}
                  </div>
                )}
              </div>
              {filteredTasks.length === 0 ? (
                overdueTasksWithSyncedTags.length > 0 &&
                (filterPriority !== 'all' || filterStatus !== 'all' || filterTag !== null || !showCompleted) ? (
                  <div className="text-center py-12 text-gray-400">
                    <div className="mb-2 text-xl font-light">No matching overdue tasks</div>
                    <p className="text-sm mb-4">No overdue tasks match the active filters.</p>
                    <button
                      type="button"
                      onClick={() => {
                        setFilterPriority('all')
                        setFilterStatus('all')
                        setFilterTag(null)
                        setShowCompleted(true)
                      }}
                      className="px-3 py-1.5 text-xs font-medium rounded border border-gray-300 dark:border-gray-700 text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800"
                    >
                      Clear filters
                    </button>
                  </div>
                ) : (
                  <div className="text-center py-12 text-gray-400">
                    <div className="mb-2 text-xl font-light">All caught up</div>
                    <p className="text-sm mb-4">No overdue tasks remaining.</p>
                    <button
                      type="button"
                      onClick={() => setShowOverdueOnly(false)}
                      className="px-3 py-1.5 text-xs font-medium rounded border border-gray-300 dark:border-gray-700 text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800"
                    >
                      Back to Planner
                    </button>
                  </div>
                )
              ) : (
                <div className="space-y-2.5">
                  {filteredTasks.map((task) => (
                    <div key={task.id} className="flex flex-col sm:flex-row sm:items-center gap-2">
                      <div className="flex-1 min-w-0">
                        <TaskCard
                          task={task}
                          onEdit={handleTaskEdit}
                          onToggle={toggleTaskComplete}
                          onDelete={deleteTask}
                          onToggleSubtask={handleToggleSubtask}
                          showDate={true}
                        />
                      </div>
                      <div className="flex items-center gap-2 flex-shrink-0 self-start sm:self-center">
                        <input
                          type="date"
                          value={task.date}
                          disabled={reschedulingTaskIds.has(task.id)}
                          onChange={(e) => {
                            if (e.target.value && e.target.value !== task.date) {
                              void handleRescheduleTask(task, e.target.value)
                            }
                          }}
                          aria-label={`Reschedule "${task.title}" to date`}
                          className="px-2 py-1 text-xs rounded border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white disabled:opacity-50"
                        />
                        <button
                          type="button"
                          disabled={reschedulingTaskIds.has(task.id)}
                          onClick={() => void handleMoveToToday(task)}
                          aria-label={`Move "${task.title}" to today`}
                          className="px-3 py-1.5 text-xs font-medium rounded border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors flex-shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white disabled:opacity-50"
                        >
                          Move to today
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : viewMode === 'day' ? (
          <DayView
            currentDate={weekStart}
            tasks={filteredTasks}
            onDateChange={setWeekStart}
            onTaskEdit={handleTaskEdit}
            onTaskToggle={toggleTaskComplete}
            onTaskDelete={deleteTask}
            onToggleSubtask={handleToggleSubtask}
            onTaskReorder={reorderTasks}
            onAddTask={handleAddTask}
            sortByPriority={sortByPriority}
          />
        ) : viewMode === 'week' ? (
          <WeekView
            weekStart={weekStart}
            tasks={filteredTasks}
            onTaskEdit={handleTaskEdit}
            onTaskToggle={toggleTaskComplete}
            onToggleSubtask={handleToggleSubtask}
            onFocusTask={(taskId) => {
              setFocusTaskId(taskId)
              setFocusMode(true)
            }}
            onTaskDelete={deleteTask}
            onTaskReorder={reorderTasks}
            onAddTask={handleAddTask}
            onWeekChange={setWeekStart}
            isSearching={false}
            sortByPriority={sortByPriority}
          />
        ) : (
          <MonthView
            currentDate={weekStart}
            tasks={filteredTasks}
            onDateChange={setWeekStart}
            onTaskEdit={handleTaskEdit}
            onTaskToggle={toggleTaskComplete}
            onTaskDelete={deleteTask}
            onTaskReorder={reorderTasks}
            onAddTask={handleAddTask}
            onSelectDay={(dateStr) => {
              setWeekStart(parseISO(dateStr))
              setViewMode('day')
            }}
            sortByPriority={sortByPriority}
          />
        )}
      </main>

      {/* Task Modal */}
      <Suspense fallback={null}>
        <TaskModal
          isOpen={isModalOpen}
          onClose={() => {
            setIsModalOpen(false)
            setEditingTask(null)
            setDefaultDate('')
          }}
          onSave={handleSaveTask}
          onSaveAsTemplate={(tplTask) => {
            const tpl = createTemplateFromTask(
              tplTask,
              tplTask.title,
              editingTask ? taskEstimates[editingTask.id] ?? null : null
            )
            setTaskTemplates((prev) => upsertTaskTemplate(prev, tpl))
            toast.showSuccess(`Saved "${tpl.name}" to templates.`)
          }}
          onDelete={async (id) => {
            const { error } = await deleteTask(id)
            if (error) {
              throw error
            }
            toast.showSuccess('Task deleted successfully')
          }}
          onFocusTask={(taskId) => {
            setIsModalOpen(false)
            setEditingTask(null)
            setDefaultDate('')
            setFocusTaskId(taskId)
            setFocusMode(true)
          }}
          task={editingTask}
          defaultDate={defaultDate}
          defaultTime={defaultTime}
          existingSubtasks={taskSubtasks}
        />
      </Suspense>

      {/* Time-Blocked Daily Schedule Modal */}
      {timelineOpen && (
        <Suspense fallback={null}>
          <TimeBlockedTimeline
            defaultDate={todayStr}
            blocks={timeBlocks}
            tasks={Array.from(
              new Map(
                [...tasksWithSyncedTags, ...overdueTasksWithSyncedTags, ...todayTasksWithSyncedTags].map((t) => [
                  t.id,
                  t,
                ])
              ).values()
            )}
            unscheduledCandidates={dailyPlan.recommendations.map((r) => r.task)}
            estimates={taskEstimates}
            capacityMinutes={dailyCapacityMinutes}
            focusHistory={loadFocusHistory(
              typeof window !== 'undefined' ? window.localStorage : null,
              getFocusHistoryStorageKey(user?.id)
            )}
            onCreateBlock={(input) => setTimeBlocks((prev) => [...prev, createTimeBlock(input)])}
            onUpdateBlock={(id, patch) => setTimeBlocks((prev) => updateTimeBlock(prev, id, patch))}
            onDeleteBlock={(id) => setTimeBlocks((prev) => deleteTimeBlock(prev, id))}
            onToggleTask={(taskId) => {
              const target =
                tasksWithSyncedTags.find((t) => t.id === taskId) ??
                overdueTasksWithSyncedTags.find((t) => t.id === taskId) ??
                todayTasksWithSyncedTags.find((t) => t.id === taskId)
              if (target) {
                void toggleTaskComplete(target.id, !target.completed, { expectedVersion: target.version })
              }
            }}
            onFocusTask={(taskId) => {
              setFocusTaskId(taskId)
              setFocusMode(true)
            }}
            onClose={() => setTimelineOpen(false)}
          />
        </Suspense>
      )}

      {/* Template Library Modal */}
      {templatesOpen && (
        <Suspense fallback={null}>
          <TemplateLibraryModal
            templates={taskTemplates}
            defaultTargetDate={todayStr}
            existingTasks={tasks}
            availableTags={[]}
            onSaveTemplate={(tpl) => setTaskTemplates((prev) => upsertTaskTemplate(prev, tpl))}
            onDeleteTemplate={(id) => setTaskTemplates((prev) => deleteTaskTemplate(prev, id))}
            onInstantiate={async (tpl, targetDate, onlyIndices) => {
              const planItems = buildTemplateInstantiationPlan(tpl, targetDate, tasks, [])
              const indicesToRun =
                onlyIndices ?? planItems.map((_, idx) => idx)
              let createdCount = 0
              const failedIndices: number[] = []
              for (const idx of indicesToRun) {
                const item = planItems[idx]
                if (!item) continue
                const res = await createTask(
                  item.taskPayload,
                  item.subtasksPayload,
                  item.tagIds,
                  item.optimisticTags
                )
                if (res.error || !res.data?.id) {
                  failedIndices.push(idx)
                } else {
                  createdCount++
                  if (item.estimatedMinutes && item.estimatedMinutes > 0) {
                    const newId = res.data.id
                    const est = item.estimatedMinutes
                    setTaskEstimates((prev) => setTaskEstimate(prev, newId, est))
                  }
                }
              }
              if (failedIndices.length > 0) {
                const msg =
                  createdCount > 0
                    ? `Created ${createdCount} of ${indicesToRun.length} tasks (${failedIndices.length} failed).`
                    : 'Failed to create tasks from template.'
                toast.showError(msg)
                return { ok: false, error: msg, failedIndices }
              }
              toast.showSuccess(`Created ${createdCount} ${createdCount === 1 ? 'task' : 'tasks'} from "${tpl.name}".`)
              return { ok: true }
            }}
            onClose={() => setTemplatesOpen(false)}
          />
        </Suspense>
      )}

      {/* Focus Mode */}
      {focusMode && (
        <Suspense fallback={null}>
          <FocusMode
            tasks={todayTasksWithSyncedTags}
            tasksLoading={todayLoading}
            pinnedTask={
              focusTaskId
                ? (tasksWithSyncedTags.find((t) => t.id === focusTaskId) ??
                    todayTasksWithSyncedTags.find((t) => t.id === focusTaskId) ??
                    overdueTasksWithSyncedTags.find((t) => t.id === focusTaskId) ??
                    null)
                : null
            }
            onToggleSubtask={handleToggleSubtask}
            userId={user?.id}
            initialTaskId={focusTaskId}
            estimates={taskEstimates}
            onClose={() => {
              setFocusMode(false)
              setFocusTaskId(null)
            }}
            onToggle={(taskId) => {
              const target =
                tasksWithSyncedTags.find((t) => t.id === taskId) ??
                todayTasksWithSyncedTags.find((t) => t.id === taskId) ??
                overdueTasksWithSyncedTags.find((t) => t.id === taskId)
              return toggleTaskComplete(taskId, !target?.completed)
            }}
            onFocusSessionRecorded={() => setFocusVersion(v => v + 1)}
          />
        </Suspense>
      )}

      {/* Keyboard Shortcuts Modal */}
      <Suspense fallback={null}>
        <KeyboardShortcutsModal
          isOpen={showShortcuts}
          onClose={() => setShowShortcuts(false)}
        />
      </Suspense>

      {/* Sign Out Confirmation */}
      <Suspense fallback={null}>
        <ConfirmDialog
          isOpen={showSignOutConfirm}
          onClose={() => setShowSignOutConfirm(false)}
          onConfirm={confirmSignOut}
          title="Sign Out"
          message="Are you sure you want to sign out?"
          confirmText="Sign Out"
          cancelText="Cancel"
        />
      </Suspense>

      {/* Onboarding Tour */}
      {showOnboarding && (
        <OnboardingTour
          isOpen={showOnboarding}
          onComplete={() => {
            setShowOnboarding(false)
            if (user?.id) {
              localStorage.setItem(`wkly_onboarding_seen_${user.id}`, 'true')
            }
          }}
        />
      )}

      {/* Offline / Sync Recovery Banner */}
      {!isOnline && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-4 left-1/2 -translate-x-1/2 bg-black text-white dark:bg-white dark:text-black px-4 py-2 rounded-lg shadow-lg z-40 flex items-center gap-2 max-w-[92vw]"
        >
          <span className="material-symbols-outlined text-lg" aria-hidden="true">cloud_off</span>
          <span className="text-sm">You're offline. Changes will sync when reconnected.</span>
          {pendingCount > 0 && (
            <span className="ml-2 bg-white text-black dark:bg-black dark:text-white px-2 py-0.5 rounded-full text-xs font-medium tabular-nums">
              {pendingCount} pending
            </span>
          )}
          {isSyncing && (
            <span className="ml-2 text-xs animate-pulse">Syncing...</span>
          )}
        </div>
      )}
      {isOnline && failedCount > 0 && (
        <div
          role="alert"
          aria-live="polite"
          className="fixed bottom-4 left-1/2 -translate-x-1/2 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100 border border-red-300 dark:border-red-800 px-4 py-2.5 rounded-lg shadow-lg z-40 flex flex-col gap-2 max-w-[92vw] w-auto sm:min-w-[360px]"
        >
          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <span className="text-xs sm:text-sm font-medium text-red-700 dark:text-red-400 tabular-nums">
              {conflictCount > 0 && failedCount > conflictCount
                ? `${conflictCount} conflict, ${failedCount - conflictCount} failed to sync`
                : conflictCount > 0
                  ? `${conflictCount} offline ${conflictCount === 1 ? 'change' : 'changes'} conflicted with newer server edits`
                  : `${failedCount} offline ${failedCount === 1 ? 'change' : 'changes'} failed to sync`}
            </span>
            <div className="flex items-center gap-2 ml-auto">
              <button
                type="button"
                aria-expanded={showConflictDetails}
                onClick={() => setShowConflictDetails((prev) => !prev)}
                className="text-xs font-medium px-2.5 py-1 rounded border border-gray-300 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-900 transition-colors"
              >
                {showConflictDetails ? 'Hide details' : 'Details'}
              </button>
              {conflictCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    clearSliceTombstones()
                    refetchSlices()
                    void refetch({ background: true })
                  }}
                  className="text-xs font-medium px-2.5 py-1 rounded border border-gray-300 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-900 transition-colors"
                >
                  Refresh
                </button>
              )}
              {failedCount > conflictCount && (
                <button
                  type="button"
                  disabled={isSyncing}
                  onClick={retryFailedItems}
                  className="text-xs font-medium px-2.5 py-1 rounded bg-black text-white dark:bg-white dark:text-black hover:opacity-90 disabled:opacity-50 transition-opacity"
                >
                  Retry
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  discardFailedItems()
                  setShowConflictDetails(false)
                  clearSliceTombstones()
                  refetchSlices()
                  void refetch({ background: true })
                }}
                className="text-xs font-medium px-2.5 py-1 rounded border border-gray-300 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-900 transition-colors"
              >
                {conflictCount > 0 && failedCount === conflictCount ? 'Refresh & Discard' : 'Discard'}
              </button>
            </div>
          </div>
          {showConflictDetails && (
            <ul className="border-t border-gray-200 dark:border-gray-800 pt-2 space-y-2 max-h-56 overflow-y-auto">
              {queue
                .filter((item) => item.status === 'failed')
                .map((item) => {
                  const dataObj =
                    item.data && typeof item.data === 'object'
                      ? (item.data as Record<string, unknown>)
                      : {}
                  const entityId =
                    typeof dataObj.p_id === 'string'
                      ? dataObj.p_id
                      : typeof dataObj.id === 'string'
                        ? dataObj.id
                        : null
                  const serverTask = entityId
                    ? (tasksWithSyncedTags.find((t) => t.id === entityId) ??
                        overdueTasksWithSyncedTags.find((t) => t.id === entityId) ??
                        todayTasksWithSyncedTags.find((t) => t.id === entityId))
                    : undefined
                  const patchObj =
                    dataObj.p_patch && typeof dataObj.p_patch === 'object'
                      ? (dataObj.p_patch as Record<string, unknown>)
                      : null
                  const taskObj =
                    dataObj.p_task && typeof dataObj.p_task === 'object'
                      ? (dataObj.p_task as Record<string, unknown>)
                      : null
                  const taskTitle =
                    serverTask?.title ||
                    (typeof patchObj?.title === 'string' ? patchObj.title : null) ||
                    (typeof taskObj?.title === 'string' ? taskObj.title : null) ||
                    'Task'
                  const isToggle = dataObj.rpc === 'toggle_task_complete'
                  const isUpdate = item.action === 'update' && !isToggle
                  const availableTagIds = new Set(allTags.map((t) => t.id))
                  const updateAnalysis =
                    item.failureReason === 'conflict' && isUpdate
                      ? analyzeUpdateConflict(item.baseSnapshot, dataObj, serverTask, availableTagIds)
                      : null
                  const actionLabel = isToggle
                    ? dataObj.p_completed
                      ? 'Complete'
                      : 'Reopen'
                    : item.action === 'create'
                      ? 'Create'
                      : item.action === 'delete'
                        ? 'Delete'
                        : 'Update'
                  const isConverged = isToggle
                    ? Boolean(serverTask && Boolean(dataObj.p_completed) === Boolean(serverTask.completed))
                    : Boolean(updateAnalysis?.allConverged)
                  const canReapply =
                    item.failureReason === 'conflict' &&
                    serverTask &&
                    typeof serverTask.version === 'number' &&
                    !isConverged &&
                    (isToggle || Boolean(updateAnalysis?.canSafeReapply))

                  return (
                    <li
                      key={item.id}
                      className="flex flex-col gap-1.5 text-xs bg-gray-50 dark:bg-gray-900 px-2.5 py-2 rounded border border-gray-200 dark:border-gray-800"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-medium truncate">
                            {actionLabel}: {taskTitle}
                          </div>
                          <div className="text-[11px] text-gray-500 dark:text-gray-400 truncate">
                            {item.failureReason === 'conflict'
                              ? isConverged
                                ? 'Server already matches your changes.'
                                : canReapply
                                  ? 'Safe to reapply on latest server version.'
                                  : updateAnalysis?.hasCollections
                                    ? 'Subtasks or tags changed; review and discard.'
                                    : 'Newer server version conflicts with your edit. Refresh and discard.'
                              : item.lastError || 'Sync failed'}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {canReapply && (
                            <button
                              type="button"
                              disabled={isSyncing}
                              onClick={() => {
                                if (isToggle) {
                                  let togglePatch: Record<string, unknown> | undefined
                                  if (dataObj.p_completed) {
                                    if (serverTask.recurrence && serverTask.recurrence !== 'none') {
                                      const nextDate = calculateNextDate(serverTask.date, serverTask.recurrence)
                                      const nextReminderTime = calculateNextReminderTime(nextDate, serverTask.reminder_time)
                                      togglePatch = {
                                        p_next_task: {
                                          title: serverTask.title,
                                          description: serverTask.description,
                                          date: nextDate,
                                          order_index: serverTask.order_index,
                                          recurrence: serverTask.recurrence,
                                          recurrence_parent_id: serverTask.recurrence_parent_id || serverTask.id,
                                          priority: serverTask.priority,
                                          reminder_time: nextReminderTime,
                                          reminder_enabled: serverTask.reminder_enabled ?? Boolean(nextReminderTime),
                                        },
                                      }
                                    } else {
                                      togglePatch = { p_next_task: null }
                                    }
                                  }
                                  rebaseQueueItem(item.id, serverTask.version!, togglePatch)
                                  return
                                }
                                rebaseQueueItem(item.id, serverTask.version!, {
                                  p_patch: updateAnalysis!.minimalPatch,
                                  ...(updateAnalysis?.mergedTagIds
                                    ? { p_tag_ids: updateAnalysis.mergedTagIds }
                                    : {}),
                                })
                              }}
                              className="px-2 py-1 rounded bg-black text-white dark:bg-white dark:text-black font-medium hover:opacity-90 disabled:opacity-50"
                            >
                              Reapply
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              const idToClear = item.action === 'delete' && entityId ? [entityId] : undefined
                              discardQueueItem(item.id)
                              if (idToClear) {
                                clearSliceTombstones(idToClear)
                                refetchSlices()
                                void refetch({ background: true })
                              }
                            }}
                            className="px-2 py-1 rounded border border-gray-300 dark:border-gray-700 hover:bg-gray-200 dark:hover:bg-gray-800"
                          >
                            Discard
                          </button>
                        </div>
                      </div>
                      {updateAnalysis && (updateAnalysis.fields.length > 0 || updateAnalysis.collections.length > 0) && (
                        <div className="border-t border-gray-200 dark:border-gray-800 pt-1.5 space-y-1 text-[11px]">
                          {updateAnalysis.fields.slice(0, 4).map((f) => (
                            <div key={f.key} className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              <span className="font-medium">{f.label}:</span>
                              <span className="truncate max-w-[140px]">
                                Yours: {formatConflictValue(f.localValue)}
                              </span>
                              {serverTask && (
                                <span className="text-gray-500 dark:text-gray-400 truncate max-w-[140px]">
                                  Server: {formatConflictValue(f.serverValue)}
                                </span>
                              )}
                            </div>
                          ))}
                          {updateAnalysis.collections.map((c) => (
                            <div key={c.key} className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              <span className="font-medium">{c.label}:</span>
                              <span>Yours: {c.localCount}</span>
                              {serverTask && (
                                <span className="text-gray-500 dark:text-gray-400">
                                  Server: {c.serverCount}
                                </span>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </li>
                  )
                })}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}
