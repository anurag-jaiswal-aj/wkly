import { useState, useRef, useEffect, lazy, Suspense, useMemo, useCallback } from 'react'
import {
  getSavedViewsStorageKey,
  loadSavedViews,
  saveSavedViews,
  upsertSavedView,
  type SavedView,
} from '@/utils/savedViews'
import { Link, useNavigate } from 'react-router-dom'
import { scheduleWorkspaceCategorySync } from '@/lib/workspaceSyncScheduler'
import { useWorkspaceHydrationStatus } from '@/lib/workspaceHydrationState'
import { useAuth } from '@/hooks/useAuth'
import AppShell, { type AppNavDestination } from '@/components/AppShell'
import { isDemoModeAllowed, isDemoUser, resetDemoData } from '@/lib/demoMode'
import { useTasks, type TaskSliceSyncOptions } from '@/hooks/useTasks'
import { useProjectTasks } from '@/hooks/useProjectTasks'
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
const WeeklyReviewModal = lazy(() => import('@/components/WeeklyReviewModal'))
const CommandCenterModal = lazy(() => import('@/components/CommandCenterModal'))
const InboxModal = lazy(() => import('@/components/InboxModal'))
const ProjectsView = lazy(() => import('@/components/ProjectsView'))
const GoalsView = lazy(() => import('@/components/GoalsView'))
const RoutinesView = lazy(() => import('@/components/RoutinesView'))
const ActivityTimelineView = lazy(() => import('@/components/ActivityTimelineView'))
const UnifiedCalendarView = lazy(() => import('@/components/UnifiedCalendarView'))
const GlobalCommandPalette = lazy(() => import('@/components/GlobalCommandPalette'))
import {
  buildUnifiedActivityTimeline,
  computePlannedVsActual,
  computeProductivityObservations,
} from '@/utils/productivityIntelligence'
const SmartPlanningPanel = lazy(() => import('@/components/SmartPlanningPanel'))
import {
  computeWeeklyHabitInsights,
  getHabitsRoutinesStorageKey,
  isHabitScheduledOnDate,
  isRoutineScheduledOnDate,
  loadHabitsRoutinesState,
  recordHabitCompletion,
  removeHabitCompletion,
  saveHabitsRoutinesState,
  type HabitsRoutinesState,
} from '@/utils/habitsAndRoutines'
import { getWeekBounds, doesRangeCoverWeek } from '@/utils/taskSlices'
import { DEMO_USER_ID, loadDemoTasks } from '@/lib/demoMode'
import { getWorkPreferencesStorageKey, loadWorkPreferences, saveWorkPreferences, type WorkPreferences } from '@/utils/workPreferences'
import { NotificationCenterModal } from '@/components/NotificationCenterModal'
import { KnowledgeHubView } from '@/components/KnowledgeHubView'
import { QuickCaptureNoteModal } from '@/components/QuickCaptureNoteModal'
import {
  KNOWLEDGE_SYNC_CHANNEL,
  KNOWLEDGE_UPDATED_EVENT,
  linkNoteToEntity,
  loadKnowledgeHubState,
  migrateLegacyKnowledgeHub,
  saveKnowledgeHubState,
  type KnowledgeHubState,
} from '@/utils/knowledgeHub'
import {
  generateNotifications,
  loadNotificationState,
  NOTIFICATIONS_SYNC_CHANNEL,
  NOTIFICATIONS_UPDATED_EVENT,
  saveNotificationState,
  shouldSuppressDelivery,
  type NotificationNavTarget,
  type NotificationState,
} from '@/utils/notificationCenter'
import {
  getInboxTriageStorageKey,
  loadInboxTriageIds,
  markTaskTriaged,
  markTaskUntriaged,
  remapInboxTriageId,
  saveInboxTriageIds,
} from '@/utils/inboxTriage'
import type { QuickAddParsedTask } from '@/components/QuickAddTask'
import type { CommandItem } from '@/utils/commandPalette'
import {
  addTaskDependency,
  assignTaskToProject,
  computeProjectProgress,
  deduplicateTasks,
  getProjectsGoalsStorageKey,
  getTaskDependencyStatus,
  remapProjectsGoalsTaskIds,
  getUpcomingMilestones,
  loadProjectsGoalsState,
  removeTaskDependency,
  saveProjectsGoalsState,
  type ProjectsGoalsState,
} from '@/utils/projectsAndGoals'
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

export default function Planner({ destination = 'planner' }: { destination?: AppNavDestination }) {
  const navigate = useNavigate()
  const { user, signOut } = useAuth()
  const toast = useToast()
  const { showNotification, permission: browserNotificationPermission, isSupported: isBrowserNotificationSupported, requestPermission: requestBrowserNotificationPermission } = useNotifications()
  const [notificationCenterOpen, setNotificationCenterOpen] = useState(false)
  const [quickCaptureOpen, setQuickCaptureOpen] = useState(false)
  const [quickCaptureProjectId, setQuickCaptureProjectId] = useState<string | null>(null)
  const [, setWorkPrefsTick] = useState(0)
  const [knowledgeState, setKnowledgeState] = useState<KnowledgeHubState>(() =>
    loadKnowledgeHubState(typeof window !== 'undefined' ? window.localStorage : null, user?.id)
  )
  const [initialKnowledgeNoteId, setInitialKnowledgeNoteId] = useState<string | null>(null)

  useEffect(() => {
    migrateLegacyKnowledgeHub(window.localStorage, user?.id)
    setKnowledgeState(loadKnowledgeHubState(window.localStorage, user?.id))
  }, [user?.id])

  const handleKnowledgeStateChange = useCallback(
    (next: KnowledgeHubState) => {
      saveKnowledgeHubState(window.localStorage, user?.id, next)
      setKnowledgeState(next)
      scheduleWorkspaceCategorySync(user?.id, 'knowledge_hub', next)
    },
    [user?.id]
  )

  useEffect(() => {
    const syncKnowledge = () => {
      setKnowledgeState(loadKnowledgeHubState(window.localStorage, user?.id))
    }
    window.addEventListener('storage', syncKnowledge)
    window.addEventListener(KNOWLEDGE_UPDATED_EVENT, syncKnowledge)
    let bc: BroadcastChannel | null = null
    if (typeof BroadcastChannel !== 'undefined') {
      bc = new BroadcastChannel(KNOWLEDGE_SYNC_CHANNEL)
      bc.onmessage = syncKnowledge
    }
    return () => {
      window.removeEventListener('storage', syncKnowledge)
      window.removeEventListener(KNOWLEDGE_UPDATED_EVENT, syncKnowledge)
      bc?.close()
    }
  }, [user?.id])
  const [notificationState, setNotificationState] = useState<NotificationState>(() =>
    loadNotificationState(typeof window !== 'undefined' ? window.localStorage : null, user?.id)
  )

  useEffect(() => {
    setNotificationState(loadNotificationState(window.localStorage, user?.id))
  }, [user?.id])

  useEffect(() => {
    const syncFromStorage = () => {
      setNotificationState(loadNotificationState(window.localStorage, user?.id))
    }
    window.addEventListener('storage', syncFromStorage)
    window.addEventListener(NOTIFICATIONS_UPDATED_EVENT, syncFromStorage)
    let bc: BroadcastChannel | null = null
    if (typeof BroadcastChannel !== 'undefined') {
      bc = new BroadcastChannel(NOTIFICATIONS_SYNC_CHANNEL)
      bc.onmessage = syncFromStorage
    }
    return () => {
      window.removeEventListener('storage', syncFromStorage)
      window.removeEventListener(NOTIFICATIONS_UPDATED_EVENT, syncFromStorage)
      bc?.close()
    }
  }, [user?.id])

  const handleTaskReminder = useCallback((task: Task) => {
    const prefs = loadWorkPreferences(window.localStorage, getWorkPreferencesStorageKey(user?.id))
    const dedupKey = `task-reminder:${task.id}:${task.date}:${task.reminder_time}`
    setNotificationState((prev) => {
      if (prev.triggeredIds[dedupKey]) return prev
      const next: NotificationState = {
        ...prev,
        triggeredIds: { ...prev.triggeredIds, [dedupKey]: new Date().toISOString() },
      }
      saveNotificationState(window.localStorage, user?.id, next)
      return next
    })
    if (shouldSuppressDelivery(prefs, new Date(), false)) return
    const deliveredNatively = prefs.notificationsBrowserEnabled
      ? showNotification(`Reminder: ${task.title}`, { body: 'Scheduled task reminder' })
      : false
    if (!deliveredNatively) {
      toast.showInfo(`Reminder: ${task.title}`)
    }
  }, [showNotification, toast, user?.id])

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
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false)
  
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
    storageError: offlineStorageError,
    queueRef: offlineQueueRef,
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
      pendingQueueRef: offlineQueueRef,
    }),
    [offlineQueueRef]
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
  const pendingNoteLinkIdRef = useRef<string | null>(null)
  const [editingTask, setEditingTask] = useState<Task | null>(null)
  const [defaultDate, setDefaultDate] = useState<string>('')
  const [defaultTime, setDefaultTime] = useState<string | undefined>(undefined)
  const [filterPriority, setFilterPriority] = useState<PriorityFilter>('all')
  const [sortByPriority, setSortByPriority] = useState(false)

  const [filterStatus, setFilterStatus] = useState<'all' | 'pending' | 'completed'>('all')
  const [filterTag, setFilterTag] = useState<string | null>(null)
  const [filterProject, setFilterProject] = useState<string | null>(null)
  const isWorkspaceHydratedForUser = useWorkspaceHydrationStatus(user?.id)
  const savedViewsKey = getSavedViewsStorageKey(user?.id)
  const savedViewsHydratedKeyRef = useRef<string | null>(null)
  const [savedViews, setSavedViews] = useState<SavedView[]>(() => {
    const storage = typeof window !== 'undefined' ? window.localStorage : null
    return loadSavedViews(storage, savedViewsKey)
  })
  useEffect(() => {
    const storage = typeof window !== 'undefined' ? window.localStorage : null
    if (savedViewsHydratedKeyRef.current !== savedViewsKey) {
      savedViewsHydratedKeyRef.current = savedViewsKey
      setSavedViews(loadSavedViews(storage, savedViewsKey))
      return
    }
    saveSavedViews(storage, savedViewsKey, savedViews)
    if (isWorkspaceHydratedForUser) {
      scheduleWorkspaceCategorySync(user?.id, 'saved_views', savedViews)
    }
  }, [isWorkspaceHydratedForUser, savedViewsKey, savedViews, user?.id])
  const projectsGoalsKey = getProjectsGoalsStorageKey(user?.id)
  const projectsGoalsHydratedKeyRef = useRef<string | null>(null)
  const [projectsGoalsState, setProjectsGoalsState] = useState<ProjectsGoalsState>(() => {
    const storage = typeof localStorage !== 'undefined' ? localStorage : null
    return loadProjectsGoalsState(storage, projectsGoalsKey)
  })

  useEffect(() => {
    const storage = typeof localStorage !== 'undefined' ? localStorage : null
    if (projectsGoalsHydratedKeyRef.current !== projectsGoalsKey) {
      projectsGoalsHydratedKeyRef.current = projectsGoalsKey
      setProjectsGoalsState(loadProjectsGoalsState(storage, projectsGoalsKey))
      return
    }
    saveProjectsGoalsState(storage, projectsGoalsKey, projectsGoalsState)
    if (isWorkspaceHydratedForUser) {
      scheduleWorkspaceCategorySync(user?.id, 'projects_goals', projectsGoalsState)
    }
  }, [isWorkspaceHydratedForUser, projectsGoalsKey, projectsGoalsState, user?.id])

  const [insightsWeekStart, setInsightsWeekStart] = useState<Date>(() =>
    startOfWeek(new Date(), { weekStartsOn: 1 })
  )
  const [insightsWeekTasks, setInsightsWeekTasks] = useState<Task[]>([])
  const insightsWeekBounds = useMemo(() => getWeekBounds(insightsWeekStart), [insightsWeekStart])

  const inboxTriageKey = getInboxTriageStorageKey(user?.id)
  const [inboxTriageIds, setInboxTriageIds] = useState<Set<string>>(() => {
    if (typeof window === 'undefined') return new Set()
    return loadInboxTriageIds(window.localStorage, getInboxTriageStorageKey(user?.id))
  })
  const inboxTriageHydratedKeyRef = useRef<string | null>(null)
  useEffect(() => {
    if (typeof window === 'undefined') return
    const storage = window.localStorage
    if (inboxTriageHydratedKeyRef.current !== inboxTriageKey) {
      inboxTriageHydratedKeyRef.current = inboxTriageKey
      setInboxTriageIds(loadInboxTriageIds(storage, inboxTriageKey))
      return
    }
    saveInboxTriageIds(storage, inboxTriageKey, inboxTriageIds)
    if (isWorkspaceHydratedForUser) {
      scheduleWorkspaceCategorySync(user?.id, 'inbox_triage', Array.from(inboxTriageIds))
    }
  }, [inboxTriageKey, inboxTriageIds, isWorkspaceHydratedForUser, user?.id])

  useEffect(() => {
    if (typeof window === 'undefined') return
    const onStorage = (e: StorageEvent) => {
      if (e.key === inboxTriageKey) {
        setInboxTriageIds(loadInboxTriageIds(window.localStorage, inboxTriageKey))
      }
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [inboxTriageKey])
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
    const entries = Object.entries(remap)
    if (entries.length === 0) return
    for (const [oldId, newId] of entries) {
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
      setInboxTriageIds((prev) => remapInboxTriageId(prev, oldId, newId))
    }
    setTaskEstimates((prev) => {
      let changed = false
      const next = { ...prev }
      for (const [oldId, newId] of entries) {
        if (oldId in next) {
          if (!(newId in next)) next[newId] = next[oldId]
          delete next[oldId]
          changed = true
        }
      }
      return changed ? next : prev
    })
    setPersonalPlanIds((prev) => {
      let changed = false
      const mapped = prev.map((id) => {
        if (id in remap) {
          changed = true
          return remap[id]
        }
        return id
      })
      return changed ? Array.from(new Set(mapped)) : prev
    })
    setDismissedCalibrations((prev) => {
      let changed = false
      const next = { ...prev }
      for (const [oldId, newId] of entries) {
        if (oldId in next) {
          if (!(newId in next)) next[newId] = next[oldId]
          delete next[oldId]
          changed = true
        }
      }
      return changed ? next : prev
    })
    setProjectsGoalsState((prev) => remapProjectsGoalsTaskIds(prev, remap))
    if (typeof window !== 'undefined') {
      try {
        const key = getFocusHistoryStorageKey(user?.id)
        const raw = window.localStorage.getItem(key)
        if (raw) {
          const parsed = JSON.parse(raw)
          if (Array.isArray(parsed)) {
            let changed = false
            const updated = parsed.map((entry) => {
              if (entry && typeof entry === 'object' && typeof entry.taskId === 'string' && entry.taskId in remap) {
                changed = true
                return { ...entry, taskId: remap[entry.taskId] }
              }
              return entry
            })
            if (changed) {
              window.localStorage.setItem(key, JSON.stringify(updated))
              setFocusVersion((v) => v + 1)
            }
          }
        }
      } catch {
        // Ignore storage errors during ID remap
      }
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
  const [routineFocusContext, setRoutineFocusContext] = useState<{ title: string; durationMinutes: number } | null>(null)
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
      // Ctrl/Cmd + K: Open Global Command Center
      else if (cmdOrCtrl && key === 'k') {
        e.preventDefault()
        setCommandPaletteOpen((prev) => !prev)
      }
      // /: Focus search (open mobile Filters panel if collapsed on <768px)
      else if (e.key === '/') {
        e.preventDefault()
        if (window.innerWidth < 768) {
          setMobileFiltersOpen(true)
          requestAnimationFrame(() => searchInputRef.current?.focus())
        } else {
          searchInputRef.current?.focus()
        }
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

  const handleSaveTask = async (taskData: Partial<Task>, subtasks?: Partial<Subtask>[], tags?: Tag[], projectId?: string | null) => {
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

        const createdId = result.data?.id
        if (createdId && projectId) {
          setProjectsGoalsState((prev) => assignTaskToProject(prev, createdId, projectId))
        }
        if (createdId && pendingNoteLinkIdRef.current) {
          handleKnowledgeStateChange(
            linkNoteToEntity(knowledgeState, pendingNoteLinkIdRef.current, 'task', createdId)
          )
          pendingNoteLinkIdRef.current = null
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

    // Filter by project (supports '__unassigned__' or specific project ID)
    if (filterProject === '__unassigned__') {
      filtered = filtered.filter(t => !projectsGoalsState.taskProjectMap[t.id])
    } else if (filterProject) {
      filtered = filtered.filter(t => projectsGoalsState.taskProjectMap[t.id] === filterProject)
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
  }, [showCompleted, filterStatus, filterPriority, filterTag, filterProject, projectsGoalsState.taskProjectMap, showTodayOnly, showOverdueOnly, todayStr])

  // Keep active project filter valid if the selected project is deleted
  useEffect(() => {
    if (
      filterProject &&
      filterProject !== '__unassigned__' &&
      !projectsGoalsState.projects.some((p) => p.id === filterProject)
    ) {
      setFilterProject(null)
    }
  }, [filterProject, projectsGoalsState.projects])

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

  const liveSliceTasks = useMemo(
    () => deduplicateTasks([...tasksWithSyncedTags, ...todayTasksWithSyncedTags, ...overdueTasksWithSyncedTags]),
    [tasksWithSyncedTags, todayTasksWithSyncedTags, overdueTasksWithSyncedTags]
  )
  const {
    projectTasks: allProjectTasks,
    isTruncated: projectTasksTruncated,
    totalMappedCount: projectTasksMappedCount,
    patchProjectTask,
  } = useProjectTasks(
    user?.id,
    projectsGoalsState.taskProjectMap,
    liveSliceTasks
  )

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
    const allPlans: Record<string, string[]> = { [todayStr]: personalPlanIds }
    if (storage && user?.id) {
      const prefix = `wkly_personal_plan_${user.id}_`
      for (let i = 0; i < storage.length; i += 1) {
        const k = storage.key(i)
        if (k && k.startsWith(prefix)) {
          const d = k.slice(prefix.length)
          if (d !== todayStr) {
            allPlans[d] = loadPersonalPlanIds(storage, k)
          }
        }
      }
    }
    if (isWorkspaceHydratedForUser) {
      scheduleWorkspaceCategorySync(user?.id, 'daily_plans', allPlans)
    }
  }, [isWorkspaceHydratedForUser, personalPlanKey, personalPlanIds, todayStr, user?.id])

  const taskEstimatesKey = getTaskEstimatesStorageKey(user?.id)
  const taskEstimatesHydratedKeyRef = useRef<string | null>(null)
  const [taskEstimates, setTaskEstimates] = useState<TaskEstimateMap>(() => {
    const storage = typeof localStorage !== 'undefined' ? localStorage : null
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
    if (isWorkspaceHydratedForUser) {
      scheduleWorkspaceCategorySync(user?.id, 'task_estimates', taskEstimates)
    }
  }, [isWorkspaceHydratedForUser, taskEstimatesKey, taskEstimates, user?.id])

  const dailyCapacityKey = getDailyCapacityStorageKey(user?.id, todayStr)
  const dailyCapacityHydratedKeyRef = useRef<string | null>(null)
  const [dailyCapacityMinutes, setDailyCapacityMinutes] = useState<number | null>(() => {
    const storage = typeof localStorage !== 'undefined' ? localStorage : null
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
    const allCapacities: Record<string, number | null> = { [todayStr]: dailyCapacityMinutes }
    if (storage && user?.id) {
      const prefix = `wkly_daily_capacity_${user.id}_`
      for (let i = 0; i < storage.length; i += 1) {
        const k = storage.key(i)
        if (k && k.startsWith(prefix)) {
          const d = k.slice(prefix.length)
          if (d !== todayStr) {
            allCapacities[d] = loadDailyCapacity(storage, k)
          }
        }
      }
    }
    if (isWorkspaceHydratedForUser) {
      scheduleWorkspaceCategorySync(user?.id, 'daily_capacities', allCapacities)
    }
  }, [dailyCapacityKey, dailyCapacityMinutes, isWorkspaceHydratedForUser, todayStr, user?.id])

  const habitsRoutinesKey = getHabitsRoutinesStorageKey(user?.id)
  const habitsRoutinesHydratedKeyRef = useRef<string | null>(null)
  const [habitsRoutinesState, setHabitsRoutinesState] = useState<HabitsRoutinesState>(() => {
    const storage = typeof localStorage !== 'undefined' ? localStorage : null
    return loadHabitsRoutinesState(storage, habitsRoutinesKey)
  })

  useEffect(() => {
    const storage = typeof localStorage !== 'undefined' ? localStorage : null
    if (habitsRoutinesHydratedKeyRef.current !== habitsRoutinesKey) {
      habitsRoutinesHydratedKeyRef.current = habitsRoutinesKey
      setHabitsRoutinesState(loadHabitsRoutinesState(storage, habitsRoutinesKey))
      return
    }
    saveHabitsRoutinesState(storage, habitsRoutinesKey, habitsRoutinesState)
    if (isWorkspaceHydratedForUser) {
      scheduleWorkspaceCategorySync(user?.id, 'habits_routines_defs', {
        schemaVersion: habitsRoutinesState.schemaVersion,
        habits: habitsRoutinesState.habits,
        routines: habitsRoutinesState.routines,
      })
    }
  }, [habitsRoutinesKey, habitsRoutinesState, isWorkspaceHydratedForUser, user?.id])

  const dismissedCalibrationKey = getDismissedCalibrationKey(user?.id)
  const dismissedCalibrationHydratedRef = useRef<string | null>(null)
  const [dismissedCalibrations, setDismissedCalibrations] = useState<DismissedCalibrationMap>(() => {
    const storage = typeof localStorage !== 'undefined' ? localStorage : null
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
    if (isWorkspaceHydratedForUser) {
      scheduleWorkspaceCategorySync(user?.id, 'dismissed_calibrations', dismissedCalibrations)
    }
  }, [dismissedCalibrationKey, dismissedCalibrations, isWorkspaceHydratedForUser, user?.id])

  const planningInsightsData = useMemo(() => {
    void focusVersion
    const storage = typeof window !== 'undefined' ? window.localStorage : null
    const history = loadFocusHistory(storage, getFocusHistoryStorageKey(user?.id))
    const seen = new Set<string>()
    const allKnownTasks: Task[] = []
    for (const t of [
      ...tasksWithSyncedTags,
      ...todayTasksWithSyncedTags,
      ...overdueTasksWithSyncedTags,
    ]) {
      if (!seen.has(t.id)) {
        seen.add(t.id)
        allKnownTasks.push(t)
      }
    }
    const calendarWeekStart = startOfWeek(weekStart, { weekStartsOn: 1 })
    const daily = computeDailyExecutionSummary(history, todayStr, taskEstimates)
    const weekly = computeWeeklyExecutionSummary(allKnownTasks, history, calendarWeekStart, taskEstimates)
    const accuracies = computeAllTaskEstimateAccuracies(allKnownTasks, taskEstimates, history)
    const calibrationSuggestions = accuracies.filter(
      (a) =>
        (a.status === 'too_low' || a.status === 'too_high') &&
        a.suggestedMinutes !== null &&
        (dismissedCalibrations[a.taskId] ?? 0) < a.sessionCount
    )
    const insights = generatePlanningInsights(daily, weekly, accuracies)
    return { daily, weekly, calibrationSuggestions, insights }
  }, [
    focusVersion,
    user?.id,
    tasksWithSyncedTags,
    todayTasksWithSyncedTags,
    overdueTasksWithSyncedTags,
    todayStr,
    weekStart,
    taskEstimates,
    dismissedCalibrations,
  ])

  const [templatesOpen, setTemplatesOpen] = useState(false)
  const [activeSavedViewId, setActiveSavedViewId] = useState('')
  const applySavedView = useCallback((sv: SavedView) => {
    setActiveSavedViewId(sv.id)
    setFilterPriority(sv.filterPriority)
    setFilterStatus(sv.filterStatus)
    setShowTodayOnly(sv.showTodayOnly)
    setShowOverdueOnly(sv.showOverdueOnly)
    setFilterProject(sv.filterProject === 'all' ? null : sv.filterProject)
    setFilterTag(sv.filterTag ?? null)
    setShowCompleted(sv.showCompleted ?? true)
    setSortByPriority(sv.sortByPriority ?? false)
    if (sv.viewMode) setViewMode(sv.viewMode)
    if (sv.showTodayOnly) {
      setViewMode('day')
      setWeekStart(new Date())
    }
    setSearchQuery('')
  }, [setViewMode])

  const clearAllFilters = useCallback(() => {
    setActiveSavedViewId('')
    setFilterPriority('all')
    setFilterStatus('all')
    setFilterTag(null)
    setFilterProject(null)
    setShowTodayOnly(false)
    setShowOverdueOnly(false)
    setSortByPriority(false)
    setShowCompleted(true)
    setSearchQuery('')
  }, [])

  const [weeklyReviewOpen, setWeeklyReviewOpen] = useState(false)

  const projectById = useMemo(
    () => new Map(projectsGoalsState.projects.map((p) => [p.id, p])),
    [projectsGoalsState.projects]
  )
  const allKnownTasksById = useMemo(
    () =>
      new Map(
        deduplicateTasks([
          ...tasksWithSyncedTags,
          ...todayTasksWithSyncedTags,
          ...overdueTasksWithSyncedTags,
          ...allProjectTasks,
        ]).map((t) => [t.id, t])
      ),
    [tasksWithSyncedTags, todayTasksWithSyncedTags, overdueTasksWithSyncedTags, allProjectTasks]
  )
  const getTaskContext = useCallback(
    (taskId: string) => {
      const pid = projectsGoalsState.taskProjectMap[taskId]
      const project = pid ? projectById.get(pid) : undefined
      const dep = getTaskDependencyStatus(projectsGoalsState, taskId, allKnownTasksById)
      if (!project && !dep.isBlocked) return undefined
      return {
        projectName: project?.name ?? null,
        projectSwatch: project?.swatch ?? null,
        isBlocked: dep.isBlocked,
        blockingCount: dep.blockingIds.length,
      }
    },
    [projectsGoalsState, projectById, allKnownTasksById]
  )

  useEffect(() => {
    if (!user?.id) return
    if (destination !== 'insights' && !weeklyReviewOpen) return
    const { weekStartStr, weekEndStr } = insightsWeekBounds
    if (doesRangeCoverWeek(dateRange.startDate, dateRange.endDate, insightsWeekStart, debouncedSearchQuery)) {
      setInsightsWeekTasks(tasksWithSyncedTags.filter((t) => t.date >= weekStartStr && t.date <= weekEndStr))
      return
    }
    if (user.id === DEMO_USER_ID && isDemoModeAllowed()) {
      setInsightsWeekTasks(
        loadDemoTasks().filter((t) => t.date >= weekStartStr && t.date <= weekEndStr)
      )
      return
    }
    let cancelled = false
    const loadWeek = async () => {
      try {
        const { data, error } = await supabase
          .from('tasks')
          .select('*, task_tags(tag_id, tags(*)), subtasks(*)')
          .eq('user_id', user.id)
          .gte('date', weekStartStr)
          .lte('date', weekEndStr)
          .order('date', { ascending: true })
          .order('order_index', { ascending: true })
        if (cancelled || error || !data) return
        setInsightsWeekTasks(data as Task[])
      } catch {
        // Degrade gracefully
      }
    }
    void loadWeek()
    return () => {
      cancelled = true
    }
  }, [
    user?.id,
    destination,
    weeklyReviewOpen,
    insightsWeekBounds,
    insightsWeekStart,
    dateRange.startDate,
    dateRange.endDate,
    debouncedSearchQuery,
    tasksWithSyncedTags,
  ])
  const [commandCenterOpen, setCommandCenterOpen] = useState(false)
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false)
  const [inboxOpen, setInboxOpen] = useState(false)
  const [focusedGoalId, setFocusedGoalId] = useState<string | null>(null)
  const [focusedProjectId, setFocusedProjectId] = useState<string | null>(null)

  const taskTemplatesKey = getTaskTemplatesStorageKey(user?.id)
  const taskTemplatesHydratedKeyRef = useRef<string | null>(null)
  const [taskTemplates, setTaskTemplates] = useState<TaskTemplate[]>(() => {
    const storage = typeof localStorage !== 'undefined' ? localStorage : null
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
    if (isWorkspaceHydratedForUser) {
      scheduleWorkspaceCategorySync(user?.id, 'task_templates', { version: 1, templates: taskTemplates })
    }
  }, [isWorkspaceHydratedForUser, taskTemplatesKey, taskTemplates, user?.id])

  const [timelineOpen, setTimelineOpen] = useState(false)
  const timeBlocksKey = getTimeBlocksStorageKey(user?.id)
  const timeBlocksHydratedKeyRef = useRef<string | null>(null)
  const [timeBlocks, setTimeBlocks] = useState<TimeBlock[]>(() => {
    const storage = typeof localStorage !== 'undefined' ? localStorage : null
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

  const commandPaletteItems = useMemo<CommandItem[]>(() => {
    const base: CommandItem[] = [
      { id: 'nav-home', label: 'Open Home', category: 'Navigation', icon: 'home', keywords: ['overview', 'dashboard'], onExecute: () => navigate('/home') },
      { id: 'nav-inbox', label: 'Open Inbox', category: 'Navigation', icon: 'inbox', keywords: ['triage', 'capture'], onExecute: () => navigate('/inbox') },
      { id: 'nav-planner', label: 'Open Planner', category: 'Navigation', icon: 'calendar_view_week', keywords: ['calendar', 'week', 'day', 'month'], onExecute: () => navigate('/planner') },
      { id: 'nav-calendar', label: 'Open Calendar', category: 'Navigation', icon: 'calendar_month', keywords: ['schedule', 'life', 'month', 'week', 'day', 'milestones'], onExecute: () => navigate('/calendar') },
      { id: 'nav-projects', label: 'Open Projects', category: 'Navigation', icon: 'folder', keywords: ['milestones', 'workspace'], onExecute: () => navigate('/projects') },
      { id: 'nav-goals', label: 'Open Goals', category: 'Navigation', icon: 'flag', keywords: ['outcomes', 'targets'], onExecute: () => navigate('/goals') },
      { id: 'nav-knowledge', label: 'Open Knowledge Hub', category: 'Navigation', icon: 'menu_book', keywords: ['notes', 'docs', 'wiki'], onExecute: () => navigate('/knowledge') },
      { id: 'nav-routines', label: 'Open Routines', category: 'Navigation', icon: 'repeat', keywords: ['habits', 'daily', 'streaks'], onExecute: () => navigate('/routines') },
      { id: 'nav-focus', label: 'Start Focus Mode', category: 'Navigation', icon: 'center_focus_strong', shortcut: '⌘⇧F', keywords: ['timer', 'pomodoro'], onExecute: () => navigate('/focus') },
      { id: 'nav-insights', label: 'Open Insights', category: 'Navigation', icon: 'analytics', keywords: ['review', 'stats', 'weekly'], onExecute: () => navigate('/insights') },
      { id: 'nav-activity', label: 'Open Activity Timeline', category: 'Navigation', icon: 'history', keywords: ['log', 'history', 'completed', 'timeline'], onExecute: () => navigate('/activity') },
      { id: 'nav-templates', label: 'Open Templates', category: 'Navigation', icon: 'library_books', keywords: ['reusable'], onExecute: () => navigate('/templates') },
      { id: 'nav-settings', label: 'Open Settings', category: 'Navigation', icon: 'settings', keywords: ['backup', 'account', 'theme'], onExecute: () => navigate('/settings') },
      { id: 'act-new-task', label: 'Create New Task', category: 'Actions', icon: 'add', shortcut: '⌘N', keywords: ['add'], onExecute: () => handleAddTask(todayStr) },
      { id: 'act-search', label: 'Search Tasks', category: 'Actions', icon: 'search', shortcut: '/', keywords: ['find', 'filter'], onExecute: () => { navigate('/planner'); requestAnimationFrame(() => searchInputRef.current?.focus()) } },
      { id: 'act-today', label: "View Today's Tasks", category: 'Actions', icon: 'today', onExecute: () => { setShowOverdueOnly(false); setShowTodayOnly(true); navigate('/planner') } },
      { id: 'act-overdue', label: 'View Overdue Tasks', category: 'Actions', icon: 'schedule', onExecute: () => { setShowTodayOnly(false); setShowOverdueOnly(true); navigate('/planner') } },
      { id: 'act-daily-plan', label: 'Toggle Daily Plan', category: 'Actions', icon: 'checklist', onExecute: () => { setDailyPlanOpen((prev) => !prev); navigate('/planner') } },
      { id: 'act-weekly-review', label: 'Open Weekly Review', category: 'Actions', icon: 'rate_review', onExecute: () => navigate('/insights') },
      { id: 'act-timeline', label: 'Open Time-Block Schedule', category: 'Actions', icon: 'view_timeline', onExecute: () => { setTimelineOpen(true); navigate('/planner') } },
    ]
    for (const sv of savedViews) {
      base.push({
        id: `sv-${sv.id}`,
        label: `View: ${sv.name}`,
        category: 'Actions',
        icon: 'filter_list',
        onExecute: () => {
          applySavedView(sv)
          navigate('/planner')
        },
      })
    }
    for (const tpl of taskTemplates) {
      base.push({
        id: `tpl-${tpl.id}`,
        label: tpl.name,
        category: 'Actions',
        icon: 'description',
        keywords: ['template'],
        onExecute: () => navigate('/templates'),
      })
    }
    for (const p of projectsGoalsState.projects) {
      if (p.status === 'archived') continue
      base.push({
        id: `proj-${p.id}`,
        label: p.name,
        category: 'Projects',
        icon: 'folder',
        keywords: ['project'],
        onExecute: () => { setFilterProject(p.id); navigate('/projects') },
      })
    }
    for (const g of projectsGoalsState.goals) {
      if (g.status === 'archived') continue
      base.push({
        id: `goal-${g.id}`,
        label: g.title,
        category: 'Goals',
        icon: 'flag',
        keywords: ['goal'],
        onExecute: () => { setFocusedGoalId(g.id); navigate('/goals') },
      })
    }
    return base
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectsGoalsState.projects, projectsGoalsState.goals, savedViews, taskTemplates, todayStr, navigate])

  if (!hasInitialized && loading && tasks.length === 0 && !debouncedSearchQuery && !searchQuery.trim()) {
    return <LoadingSpinner fullScreen />
  }

  const handleShellNavigate = (dest: AppNavDestination) => {
    setCommandCenterOpen(false)
    setInboxOpen(false)
    setWeeklyReviewOpen(false)
    setTemplatesOpen(false)
    setFocusMode(false)
    navigate(`/${dest}`)
  }

  const handleInstantiateTemplate = async (
    tpl: TaskTemplate,
    targetDate: string,
    onlyIndices?: number[]
  ): Promise<{ ok: boolean; error?: string; failedIndices?: number[] }> => {
    const planItems = buildTemplateInstantiationPlan(tpl, targetDate, tasks, allTags)
    const indicesToRun = onlyIndices ?? planItems.map((_, idx) => idx)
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
  }

  const activeDestination: AppNavDestination =
    destination !== 'planner'
      ? destination
      : commandCenterOpen
        ? 'home'
        : inboxOpen
          ? 'inbox'
          : focusMode
            ? 'focus'
            : weeklyReviewOpen
              ? 'insights'
              : templatesOpen
                ? 'templates'
                : 'planner'

  const focusHistorySnapshot = loadFocusHistory(
    typeof window !== 'undefined' ? window.localStorage : null,
    getFocusHistoryStorageKey(user?.id)
  )

  const handleCapturedTask = async (
    parsed: QuickAddParsedTask,
    options?: { markInbox?: boolean }
  ): Promise<boolean> => {
    const reminderTime = parsed.time ? formatReminderInstant(parsed.date, parsed.time) : null
    const result = await createTask({
      title: parsed.title,
      description: parsed.description || null,
      date: parsed.date,
      completed: false,
      order_index: calculateNextOrderIndex(tasks, parsed.date),
      reminder_time: reminderTime,
      reminder_enabled: Boolean(reminderTime),
      recurrence: null,
      recurrence_parent_id: null,
      priority: parsed.priority || 'medium',
    })
    if (result.error) {
      toast.showError('Failed to create task')
      return false
    }
    const createdId = result.data?.id
    if (createdId) {
      if (parsed.durationMinutes && parsed.durationMinutes > 0) {
        setTaskEstimates((prev) => setTaskEstimate(prev, createdId, parsed.durationMinutes!))
      }
      if (parsed.projectId) {
        setProjectsGoalsState((prev) => assignTaskToProject(prev, createdId, parsed.projectId!))
      }
      if (options?.markInbox) {
        setInboxTriageIds((prev) => markTaskUntriaged(prev, createdId))
      }
    }
    toast.showSuccess(`Task "${parsed.title}" added`)
    return true
  }

  const notificationCenterElement = (
    <NotificationCenterModal
      isOpen={notificationCenterOpen}
      onClose={() => setNotificationCenterOpen(false)}
      tasks={reminderTasks}
      timeBlocks={timeBlocks}
      projectsGoalsState={projectsGoalsState}
      workPreferences={loadWorkPreferences(typeof window !== 'undefined' ? window.localStorage : null, getWorkPreferencesStorageKey(user?.id))}
      notificationState={notificationState}
      browserPermission={browserNotificationPermission}
      isBrowserSupported={isBrowserNotificationSupported}
      onRequestBrowserPermission={requestBrowserNotificationPermission}
      onUpdateWorkPreferences={(next: WorkPreferences) => {
        saveWorkPreferences(window.localStorage, getWorkPreferencesStorageKey(user?.id), next)
        setWorkPrefsTick((n) => n + 1)
        scheduleWorkspaceCategorySync(user?.id, 'work_preferences', next)
      }}
      onMarkRead={(id, read) => {
        setNotificationState((prev) => {
          const readIds = { ...prev.readIds }
          if (read) readIds[id] = new Date().toISOString()
          else delete readIds[id]
          const next = { ...prev, readIds }
          saveNotificationState(window.localStorage, user?.id, next)
          return next
        })
      }}
      onMarkAllRead={(ids) => {
        setNotificationState((prev) => {
          const nowIso = new Date().toISOString()
          const readIds = { ...prev.readIds }
          for (const id of ids) readIds[id] = nowIso
          const next = { ...prev, readIds }
          saveNotificationState(window.localStorage, user?.id, next)
          return next
        })
      }}
      onDismissNotification={(id) => {
        setNotificationState((prev) => {
          const next = {
            ...prev,
            dismissedIds: { ...prev.dismissedIds, [id]: new Date().toISOString() },
          }
          saveNotificationState(window.localStorage, user?.id, next)
          return next
        })
      }}
      onClearDismissed={() => {
        setNotificationState((prev) => {
          const next = { ...prev, dismissedIds: {} }
          saveNotificationState(window.localStorage, user?.id, next)
          return next
        })
      }}
      onNavigateTarget={(target: NotificationNavTarget) => {
        if (target.view === 'planner') {
          navigate('/planner')
          if (target.taskId) {
            const targetTask = reminderTasks.find((t) => t.id === target.taskId)
            if (targetTask) {
              setEditingTask(targetTask)
              setIsModalOpen(true)
            }
          }
        } else if (target.view === 'calendar') {
          navigate('/calendar')
          if (target.taskId) {
            const targetTask = reminderTasks.find((t) => t.id === target.taskId)
            if (targetTask) {
              setEditingTask(targetTask)
              setIsModalOpen(true)
            }
          }
        } else if (target.view === 'projects') {
          navigate('/projects')
        }
      }}
      onUpdateTaskReminder={async (taskId, _date, reminderTime, enabled) => {
        await updateTask(taskId, { reminder_time: reminderTime, reminder_enabled: enabled })
      }}
      onToggleTaskComplete={async (taskId) => {
        const targetTask = reminderTasks.find((t) => t.id === taskId)
        if (targetTask) {
          await toggleTaskComplete(taskId, !targetTask.completed)
        }
      }}
    />
  )

  if (destination !== 'planner') {
    return (
      <AppShell
        activeDestination={destination}
        onNavigate={handleShellNavigate}
        onOpenCommandPalette={() => setCommandPaletteOpen(true)}
        onOpenNotifications={() => setNotificationCenterOpen(true)}
      onOpenQuickCapture={() => setQuickCaptureOpen(true)}
      unreadNotificationCount={
        generateNotifications({
          tasks: reminderTasks,
          timeBlocks,
          projectsGoalsState,
          prefs: loadWorkPreferences(typeof window !== 'undefined' ? window.localStorage : null, getWorkPreferencesStorageKey(user?.id)),
          state: notificationState,
        }).filter((n) => !n.isDismissed && !n.isRead).length
      }
      inboxCount={tasks.filter((t) => !t.completed).length}
        overdueCount={overdueTasks.filter((t) => !t.completed && t.date < todayStr).length}
        userId={user?.id}
      >
        <div className="min-h-[100dvh] flex flex-col bg-landing-canvas text-landing-text-primary font-landing-sans antialiased">
          <Suspense fallback={<LoadingSpinner />}>
            {destination === 'home' && (
              <div className="flex-1 flex flex-col">
                <CommandCenterModal
                  onOpenQuickCapture={() => {
                    setQuickCaptureProjectId(null)
                    setQuickCaptureOpen(true)
                  }}
                  variant="page"
                  isOpen
                  onClose={() => navigate('/planner')}
                  tasks={tasksWithSyncedTags}
                  todayTasks={todayTasksWithSyncedTags}
                  overdueTasks={overdueTasksWithSyncedTags}
                  focusHistory={focusHistorySnapshot}
                  timeBlocks={timeBlocks}
                  estimates={taskEstimates}
                  dailyCapacityMinutes={dailyCapacityMinutes}
                  workPreferences={loadWorkPreferences(
                    typeof window !== 'undefined' ? window.localStorage : null,
                    getWorkPreferencesStorageKey(user?.id)
                  )}
                  todayStr={todayStr}
                  weekStart={weekStart}
                  userId={user?.id ?? null}
                  projectsGoals={projectsGoalsState}
                  habitsRoutines={habitsRoutinesState}
                  onToggleHabit={(habitId, dateStr, completed) =>
                    setHabitsRoutinesState((prev) =>
                      completed
                        ? recordHabitCompletion(prev, habitId, dateStr, 'completed')
                        : removeHabitCompletion(prev, habitId, dateStr)
                    )
                  }
                  onStartRoutine={(routineId, dateStr) => {
                    setHabitsRoutinesState((prev) => {
                      const existing = prev.sessions.find(
                        (s) => s.routineId === routineId && s.status === 'in_progress'
                      )
                      if (existing) return prev
                      const newSession = {
                        id: `rses_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
                        routineId,
                        date: dateStr,
                        status: 'in_progress' as const,
                        completedStepIds: [],
                        startedAt: new Date().toISOString(),
                        completedAt: null,
                      }
                      return { ...prev, sessions: [newSession, ...prev.sessions] }
                    })
                    navigate('/routines')
                  }}
                  onOpenRoutines={() => navigate('/routines')}
                  onQuickCaptureParsed={(parsed) => handleCapturedTask(parsed)}
                  onQuickCapture={async (title, priority) => {
                    await createTask({
                      title,
                      description: null,
                      date: todayStr,
                      priority,
                      completed: false,
                      order_index: tasks.filter((t) => t.date === todayStr).length,
                      recurrence: null,
                      reminder_time: null,
                      reminder_enabled: false,
                    })
                  }}
                  onToggleTask={(taskId, completed) => {
                    patchProjectTask(taskId, { completed })
                    void toggleTaskComplete(taskId, completed)
                  }}
                  onRescheduleTask={(taskId, newDate) => {
                    void updateTask(taskId, { date: newDate })
                  }}
                  onFocusTask={(taskId) => {
                    setFocusTaskId(taskId)
                    navigate('/focus')
                  }}
                  onOpenInbox={() => navigate('/inbox')}
                  onOpenCalendar={() => navigate('/calendar')}
                  onOpenWeeklyReview={() => navigate('/insights')}
                  onOpenTimeline={() => {
                    setTimelineOpen(true)
                    navigate('/planner')
                  }}
                  onEnterFocusMode={() => navigate('/focus')}
                  onScheduleTimeBlock={(taskId, dateStr, startMinutes, durationMinutes) => {
                    setTimeBlocks((prev) => {
                      if (prev.some((b) => b.taskId === taskId && b.date === dateStr)) return prev
                      const next = createTimeBlock({
                        taskId,
                        date: dateStr,
                        startMinutes,
                        durationMinutes,
                      })
                      return [...prev, next]
                    })
                  }}
                />
                {(projectsGoalsState.projects.length > 0 || projectsGoalsState.goals.length > 0) && (
                  <div className="px-4 pb-8 sm:px-6 lg:px-8">
                    <div className="max-w-4xl mx-auto space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="rounded-landing-window border border-landing-border-subtle bg-landing-card p-4 space-y-2">
                        <div className="flex items-center justify-between">
                          <h3 className="text-sm font-semibold text-landing-text-primary">Active Projects</h3>
                          <button
                            type="button"
                            onClick={() => navigate('/projects')}
                            className="text-xs font-medium text-landing-text-secondary hover:text-landing-text-primary"
                          >
                            View all
                          </button>
                        </div>
                        <ul className="space-y-1.5 text-xs">
                          {projectsGoalsState.projects
                            .filter((p) => p.status === 'active')
                            .slice(0, 4)
                            .map((p) => {
                              const pr = computeProjectProgress(
                                p,
                                allProjectTasks,
                                projectsGoalsState.taskProjectMap,
                                todayStr
                              )
                              return (
                                <li key={p.id} className="flex items-center justify-between gap-2">
                                  <span className="truncate text-landing-text-primary">{p.name}</span>
                                  <span className="font-landing-mono tabular-nums text-landing-text-tertiary shrink-0">
                                    {pr.completedTasks}/{pr.totalTasks} ({pr.completionPercent}%)
                                  </span>
                                </li>
                              )
                            })}
                        </ul>
                      </div>
                      <div className="rounded-landing-window border border-landing-border-subtle bg-landing-card p-4 space-y-2">
                        <div className="flex items-center justify-between">
                          <h3 className="text-sm font-semibold text-landing-text-primary">Active Goals</h3>
                          <button
                            type="button"
                            onClick={() => navigate('/goals')}
                            className="text-xs font-medium text-landing-text-secondary hover:text-landing-text-primary"
                          >
                            View all
                          </button>
                        </div>
                        <ul className="space-y-1.5 text-xs">
                          {projectsGoalsState.goals
                            .filter((g) => g.status === 'active')
                            .slice(0, 4)
                            .map((g) => (
                              <li key={g.id} className="flex items-center justify-between gap-2">
                                <span className="truncate text-landing-text-primary">{g.title}</span>
                                <span className="font-landing-mono tabular-nums text-landing-text-tertiary shrink-0">
                                  {g.metric ? `${g.metric.current}/${g.metric.target} ${g.metric.unit}` : g.targetDate ?? 'No target date'}
                                </span>
                              </li>
                            ))}
                        </ul>
                      </div>
                    </div>
                    {getUpcomingMilestones(projectsGoalsState, todayStr, 14).length > 0 && (
                      <div className="rounded-landing-window border border-landing-border-subtle bg-landing-card p-4 space-y-2">
                        <h3 className="text-sm font-semibold text-landing-text-primary">Upcoming Milestones (14 days)</h3>
                        <ul className="space-y-1.5 text-xs">
                          {getUpcomingMilestones(projectsGoalsState, todayStr, 14)
                            .slice(0, 5)
                            .map((item) => (
                              <li key={item.milestone.id} className="flex items-center justify-between gap-2">
                                <span className="truncate text-landing-text-primary">
                                  {item.milestone.title} <span className="text-landing-text-tertiary">· {item.projectName}</span>
                                </span>
                                <span className="font-landing-mono tabular-nums text-landing-text-tertiary shrink-0">
                                  {item.milestone.targetDate}
                                </span>
                              </li>
                            ))}
                        </ul>
                      </div>
                    )}
                    </div>
                  </div>
                )}
                {(() => {
                  const todayScheduledHabits = habitsRoutinesState.habits.filter((h) =>
                    isHabitScheduledOnDate(h, todayStr)
                  )
                  const todayScheduledRoutines = habitsRoutinesState.routines.filter((rt) =>
                    isRoutineScheduledOnDate(rt, todayStr)
                  )
                  if (todayScheduledHabits.length === 0 && todayScheduledRoutines.length === 0) {
                    return null
                  }
                  const doneCount = todayScheduledHabits.filter((h) =>
                    habitsRoutinesState.records.some(
                      (r) => r.habitId === h.id && r.date === todayStr && r.status === 'completed'
                    )
                  ).length
                  const nextRoutine = todayScheduledRoutines[0] ?? null
                  return (
                    <div className="px-4 pb-8 sm:px-6 lg:px-8">
                      <div className="max-w-4xl mx-auto">
                        <div className="rounded-landing-window border border-landing-border-subtle bg-landing-card p-4 space-y-3">
                          <div className="flex items-center justify-between gap-2">
                            <h3 className="text-sm font-semibold text-landing-text-primary">
                              Today&apos;s Habits &amp; Routines
                            </h3>
                            <button
                              type="button"
                              onClick={() => navigate('/routines')}
                              className="text-xs font-medium text-landing-text-secondary hover:text-landing-text-primary"
                            >
                              Open Routines
                            </button>
                          </div>
                          {todayScheduledHabits.length > 0 && (
                            <div className="space-y-1.5">
                              <div className="text-[11px] font-landing-mono tabular-nums text-landing-text-tertiary">
                                {doneCount}/{todayScheduledHabits.length} habits completed today
                              </div>
                              <ul className="space-y-1 text-xs">
                                {todayScheduledHabits.slice(0, 4).map((h) => {
                                  const isDone = habitsRoutinesState.records.some(
                                    (r) => r.habitId === h.id && r.date === todayStr && r.status === 'completed'
                                  )
                                  return (
                                    <li key={h.id} className="flex items-center justify-between gap-2">
                                      <span className={`truncate ${isDone ? 'line-through text-landing-text-tertiary' : 'text-landing-text-primary'}`}>
                                        {h.name}
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setHabitsRoutinesState((prev) =>
                                            isDone
                                              ? removeHabitCompletion(prev, h.id, todayStr)
                                              : recordHabitCompletion(prev, h.id, todayStr, 'completed')
                                          )
                                        }
                                        className="shrink-0 text-[11px] px-2 py-0.5 rounded border border-landing-border-subtle hover:border-landing-border-strong text-landing-text-secondary"
                                      >
                                        {isDone ? 'Undo' : 'Complete'}
                                      </button>
                                    </li>
                                  )
                                })}
                              </ul>
                            </div>
                          )}
                          {nextRoutine && (
                            <div className="flex items-center justify-between gap-2 pt-2 border-t border-landing-border-subtle text-xs">
                              <span className="text-landing-text-secondary truncate">
                                Next routine: <span className="font-medium text-landing-text-primary">{nextRoutine.name}</span>
                              </span>
                              <button
                                type="button"
                                onClick={() => navigate('/routines')}
                                className="shrink-0 font-medium text-landing-text-primary hover:underline"
                              >
                                Start
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  )
                })()}
              </div>
            )}

            {destination === 'knowledge' && (
              <div className="flex-1 flex flex-col overflow-hidden">
                <KnowledgeHubView
                  state={knowledgeState}
                  onChangeState={handleKnowledgeStateChange}
                  tasks={reminderTasks}
                  projects={projectsGoalsState.projects}
                  goals={projectsGoalsState.goals}
                  initialNoteId={initialKnowledgeNoteId}
                  onNavigateTask={() => {
                    navigate('/planner')
                  }}
                  onNavigateProject={() => {
                    navigate('/projects')
                  }}
                  onNavigateGoal={() => {
                    navigate('/goals')
                  }}
                  onOpenQuickCapture={() => {
                    setQuickCaptureProjectId(null)
                    setQuickCaptureOpen(true)
                  }}
                  onCreateTaskFromNote={(note) => {
                    pendingNoteLinkIdRef.current = note.id
                    setEditingTask(null)
                    setIsModalOpen(true)
                  }}
                />
              </div>
            )}

            {destination === 'projects' && (
              <div className="flex-1 flex flex-col">
                {projectTasksTruncated && (
                  <div
                    role="status"
                    className="mx-4 mt-4 sm:mx-6 lg:mx-8 rounded-landing-control border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 px-3 py-2 text-xs text-amber-800 dark:text-amber-200"
                  >
                    Showing progress for the first 500 of {projectTasksMappedCount} linked project tasks. Counts may be incomplete.
                  </div>
                )}
                <ProjectsView
                  state={projectsGoalsState}
                  knowledgeState={knowledgeState}
                  onChangeKnowledgeState={handleKnowledgeStateChange}
                  onOpenKnowledgeNote={(noteId) => {
                    setInitialKnowledgeNoteId(noteId)
                    navigate('/knowledge')
                  }}
                  onOpenQuickCapture={(projectId) => {
                    setQuickCaptureProjectId(projectId)
                    setQuickCaptureOpen(true)
                  }}
                  initialProjectId={focusedProjectId ?? (filterProject && filterProject !== '__unassigned__' ? filterProject : null)}
                  onMoveToToday={handleMoveToToday}
                  onEditTask={handleTaskEdit}
                  onChangeState={setProjectsGoalsState}
                  allTasks={allProjectTasks}
                  todayStr={todayStr}
                  onCreateTask={async (title, date, priority) => {
                    const res = await createTask({
                      title,
                      description: null,
                      date,
                      priority,
                      completed: false,
                      order_index: tasks.filter((t) => t.date === date).length,
                      recurrence: null,
                      reminder_time: null,
                      reminder_enabled: false,
                    })
                    return res.data?.id ?? null
                  }}
                  onToggleTask={(taskId, completed) => {
                    patchProjectTask(taskId, { completed })
                    void toggleTaskComplete(taskId, completed)
                  }}
                  onFocusTask={(taskId) => {
                    setFocusTaskId(taskId)
                    navigate('/focus')
                  }}
                  onOpenGoal={(goalId) => {
                    setFocusedGoalId(goalId)
                    navigate('/goals')
                  }}
                />
              </div>
            )}

            {destination === 'goals' && (
              <GoalsView
                state={projectsGoalsState}
                knowledgeState={knowledgeState}
                onChangeKnowledgeState={handleKnowledgeStateChange}
                onOpenKnowledgeNote={(noteId) => {
                  setInitialKnowledgeNoteId(noteId)
                  navigate('/knowledge')
                }}
                onChangeState={setProjectsGoalsState}
                allTasks={allProjectTasks}
                todayStr={todayStr}
                initialGoalId={focusedGoalId}
                onOpenProjects={() => {
                  setFocusedProjectId(null)
                  navigate('/projects')
                }}
                onOpenProject={(projectId) => {
                  setFocusedProjectId(projectId)
                  navigate('/projects')
                }}
                onFocusTask={(taskId) => {
                  setFocusTaskId(taskId)
                  navigate('/focus')
                }}
              />
            )}

            {destination === 'routines' && (
              <RoutinesView
                state={habitsRoutinesState}
                todayStr={todayStr}
                onChangeState={setHabitsRoutinesState}
                onStartFocusStep={(stepTitle, durationMinutes) => {
                  const safeDuration =
                    typeof durationMinutes === 'number' && Number.isFinite(durationMinutes) && durationMinutes > 0
                      ? Math.round(durationMinutes)
                      : 25
                  setRoutineFocusContext({
                    title: stepTitle.trim() || 'Routine Focus Step',
                    durationMinutes: safeDuration,
                  })
                  navigate('/focus')
                }}
              />
            )}

            {destination === 'activity' && (
              <ActivityTimelineView
                events={buildUnifiedActivityTimeline({
                  tasks: [...tasksWithSyncedTags, ...todayTasksWithSyncedTags, ...overdueTasksWithSyncedTags],
                  focusHistory: focusHistorySnapshot,
                  habitsRoutines: habitsRoutinesState,
                  projectsGoals: projectsGoalsState,
                })}
                todayStr={todayStr}
                onNavigateRoute={(route) => navigate(route)}
              />
            )}

            {destination === 'calendar' && (
              <UnifiedCalendarView
                input={{
                  tasks: [...tasksWithSyncedTags, ...todayTasksWithSyncedTags, ...overdueTasksWithSyncedTags],
                  timeBlocks,
                  estimates: taskEstimates,
                  habitsRoutines: habitsRoutinesState,
                  projectsGoals: projectsGoalsState,
                  workPreferences: loadWorkPreferences(
                    typeof localStorage !== 'undefined' ? localStorage : null,
                    getWorkPreferencesStorageKey(user?.id)
                  ),
                  dailyCapacityMinutes,
                  todayStr,
                }}
                onNavigateRoute={(route) => navigate(route)}
                onFocusTask={(taskId) => {
                  setFocusTaskId(taskId)
                  navigate('/focus')
                }}
                onToggleTask={(taskId, completed) => {
                  patchProjectTask(taskId, { completed })
                  void toggleTaskComplete(taskId, completed)
                }}
                onRescheduleTask={(taskId, newDate) => {
                  void updateTask(taskId, { date: newDate })
                }}
                onCreateTimeBlock={(taskId, dateStr, startMinutes, durationMinutes) => {
                  setTimeBlocks((prev) => {
                    if (prev.some((b) => b.taskId === taskId && b.date === dateStr)) return prev
                    const next = createTimeBlock({
                      taskId,
                      date: dateStr,
                      startMinutes,
                      durationMinutes,
                    })
                    return next ? [...prev, next] : prev
                  })
                }}
                onUpdateTimeBlock={(blockId, patch) => {
                  setTimeBlocks((prev) => updateTimeBlock(prev, blockId, patch))
                }}
                onDeleteTimeBlock={(blockId) => {
                  setTimeBlocks((prev) => deleteTimeBlock(prev, blockId))
                }}
                onOpenTimeline={() => {
                  setTimelineOpen(true)
                  navigate('/planner')
                }}
              />
            )}

            {destination === 'inbox' && (
              <InboxModal
                variant="page"
                isOpen
                onClose={() => navigate('/planner')}
                tasks={[...tasksWithSyncedTags, ...todayTasksWithSyncedTags, ...overdueTasksWithSyncedTags]}
                todayStr={todayStr}
                onCaptureParsed={(parsed) => handleCapturedTask(parsed, { markInbox: true })}
                untriagedIds={inboxTriageIds}
                onMarkTriaged={(taskId) => setInboxTriageIds((prev) => markTaskTriaged(prev, taskId))}
                projects={projectsGoalsState.projects}
                taskProjectMap={projectsGoalsState.taskProjectMap}
                onAssignProject={(taskId, projectId) =>
                  setProjectsGoalsState((prev) => assignTaskToProject(prev, taskId, projectId))
                }
                onCapture={async (title, priority) => {
                  await createTask({
                    title,
                    description: null,
                    date: todayStr,
                    priority,
                    completed: false,
                    order_index: tasks.filter((t) => t.date === todayStr).length,
                    recurrence: null,
                    reminder_time: null,
                    reminder_enabled: false,
                  })
                }}
                onUpdateTask={(taskId, patch) => {
                  void updateTask(taskId, patch)
                }}
                onToggleTask={(taskId, completed) => {
                  void toggleTaskComplete(taskId, completed)
                }}
                onEditTask={(task) => {
                  handleTaskEdit(task)
                }}
                onFocusTask={(taskId) => {
                  setFocusTaskId(taskId)
                  navigate('/focus')
                }}
              />
            )}

            {destination === 'focus' && (
              <FocusMode
                variant="page"
                tasks={todayTasksWithSyncedTags}
                tasksLoading={todayLoading}
                pinnedTask={
                  focusTaskId
                    ? (tasksWithSyncedTags.find((t) => t.id === focusTaskId) ??
                        todayTasksWithSyncedTags.find((t) => t.id === focusTaskId) ??
                        overdueTasksWithSyncedTags.find((t) => t.id === focusTaskId) ??
                        allProjectTasks.find((t) => t.id === focusTaskId) ??
                        null)
                    : null
                }
                onToggleSubtask={handleToggleSubtask}
                userId={user?.id}
                initialTaskId={focusTaskId}
                durations={routineFocusContext ? { workSeconds: routineFocusContext.durationMinutes * 60, breakSeconds: 5 * 60 } : undefined}
                routineStepTitle={routineFocusContext?.title ?? null}
                estimates={taskEstimates}
                onClose={() => {
                  setFocusTaskId(null)
                  setRoutineFocusContext(null)
                  navigate('/planner')
                }}
                onToggle={(taskId) => {
                  const target =
                    tasksWithSyncedTags.find((t) => t.id === taskId) ??
                    todayTasksWithSyncedTags.find((t) => t.id === taskId) ??
                    overdueTasksWithSyncedTags.find((t) => t.id === taskId) ??
                    allProjectTasks.find((t) => t.id === taskId)
                  if (target) {
                    patchProjectTask(taskId, { completed: !target.completed })
                    return toggleTaskComplete(taskId, !target.completed)
                  }
                }}
                onFocusSessionRecorded={() => setFocusVersion((v) => v + 1)}
              />
            )}

            {destination === 'insights' && (
              <div className="flex-1 flex flex-col">
                <WeeklyReviewModal
                  variant="page"
                  isOpen
                  onClose={() => navigate('/planner')}
                  tasks={insightsWeekTasks}
                  overdueTasks={overdueTasksWithSyncedTags}
                  focusHistory={focusHistorySnapshot}
                  weekStart={insightsWeekStart}
                  onPrevWeek={() => setInsightsWeekStart((prev) => addDays(prev, -7))}
                  onNextWeek={() => setInsightsWeekStart((prev) => addDays(prev, 7))}
                  onCurrentWeek={() => setInsightsWeekStart(startOfWeek(new Date(), { weekStartsOn: 1 }))}
                  todayStr={todayStr}
                  onRescheduleTask={(taskId, newDate) => {
                    void updateTask(taskId, { date: newDate })
                  }}
                  onFocusTask={(taskId) => {
                    setFocusTaskId(taskId)
                    navigate('/focus')
                  }}
                  onJumpToNextWeek={(nextMondayStr) => {
                    setWeekStart(parseISO(nextMondayStr))
                    setViewMode('week')
                    navigate('/planner')
                  }}
                />
                {(projectsGoalsState.projects.length > 0 || projectsGoalsState.goals.length > 0) && (
                  <div className="px-4 pb-8 sm:px-6 lg:px-8">
                    <div className="max-w-4xl mx-auto rounded-landing-window border border-landing-border-subtle bg-landing-card p-4 sm:p-5 space-y-3">
                      <h3 className="text-sm font-semibold text-landing-text-primary">
                        Projects &amp; Goals Summary
                      </h3>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                        <div>
                          <div className="text-landing-text-tertiary">Projects Completed</div>
                          <div className="text-base font-semibold tabular-nums">
                            {projectsGoalsState.projects.filter((p) => p.status === 'completed').length}/
                            {projectsGoalsState.projects.length}
                          </div>
                        </div>
                        <div>
                          <div className="text-landing-text-tertiary">Milestones Done</div>
                          <div className="text-base font-semibold tabular-nums">
                            {projectsGoalsState.projects.reduce(
                              (sum, p) => sum + p.milestones.filter((m) => m.completed).length,
                              0
                            )}
                            /
                            {projectsGoalsState.projects.reduce((sum, p) => sum + p.milestones.length, 0)}
                          </div>
                        </div>
                        <div>
                          <div className="text-landing-text-tertiary">Active Goals</div>
                          <div className="text-base font-semibold tabular-nums">
                            {projectsGoalsState.goals.filter((g) => g.status === 'active').length}
                          </div>
                        </div>
                        <div>
                          <div className="text-landing-text-tertiary">Overdue Project Tasks</div>
                          <div className="text-base font-semibold tabular-nums">
                            {allProjectTasks.filter(
                              (t) =>
                                !t.completed &&
                                Boolean(t.date) &&
                                t.date < todayStr &&
                                Boolean(projectsGoalsState.taskProjectMap[t.id])
                            ).length}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
                <SmartPlanningPanel
                  tasks={allProjectTasks}
                  timeBlocks={timeBlocks}
                  estimates={taskEstimates}
                  focusHistory={focusHistorySnapshot}
                  todayStr={todayStr}
                  weekStart={weekStart}
                  dailyCapacityMinutes={dailyCapacityMinutes}
                  taskProjectMap={projectsGoalsState.taskProjectMap}
                  projects={projectsGoalsState.projects}
                  goals={projectsGoalsState.goals}
                  workPreferences={loadWorkPreferences(
                    typeof localStorage !== 'undefined' ? localStorage : null,
                    getWorkPreferencesStorageKey(user?.id)
                  )}
                  onAcceptSuggestion={(s) => {
                    const block = createTimeBlock({
                      taskId: s.taskId,
                      date: s.date,
                      startMinutes: s.startMinutes,
                      durationMinutes: s.durationMinutes,
                    })
                    if (block) {
                      setTimeBlocks((prev) => [...prev, block])
                      toast.showSuccess(`Scheduled "${s.taskTitle}" on ${s.date}.`)
                    }
                  }}
                  onFocusTask={(taskId) => {
                    setFocusTaskId(taskId)
                    navigate('/focus')
                  }}
                />
                {(() => {
                  const weekDates: string[] = []
                  for (let i = 0; i < 7; i++) {
                    weekDates.push(format(addDays(insightsWeekStart, i), 'yyyy-MM-dd'))
                  }
                  const pva = computePlannedVsActual(
                    insightsWeekTasks,
                    timeBlocks,
                    taskEstimates,
                    focusHistorySnapshot,
                    weekDates
                  )
                  const intelObs = computeProductivityObservations({
                    tasks: insightsWeekTasks,
                    overdueTasks: overdueTasksWithSyncedTags,
                    timeBlocks,
                    estimates: taskEstimates,
                    focusHistory: focusHistorySnapshot,
                    habitsRoutines: habitsRoutinesState,
                    projectsGoals: projectsGoalsState,
                    workPreferences: loadWorkPreferences(
                      typeof localStorage !== 'undefined' ? localStorage : null,
                      getWorkPreferencesStorageKey(user?.id)
                    ),
                    dailyCapacityMinutes,
                    weekStartStr: insightsWeekBounds.weekStartStr,
                    todayStr,
                  })
                  return (
                    <div className="px-4 pb-6 sm:px-6 lg:px-8">
                      <div className="max-w-4xl mx-auto space-y-4">
                        <div className="rounded-landing-window border border-landing-border-subtle bg-landing-card p-4 sm:p-5 space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <h3 className="text-sm font-semibold text-landing-text-primary">
                              Planned vs Actual (This Week)
                            </h3>
                            <button
                              type="button"
                              onClick={() => navigate('/activity')}
                              className="text-xs font-medium text-landing-text-secondary hover:text-landing-text-primary hover:underline"
                            >
                              View Activity Timeline
                            </button>
                          </div>
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                            <div className="rounded-landing-control bg-landing-inset border border-landing-border-subtle p-2.5">
                              <div className="text-[10px] font-landing-mono uppercase text-landing-text-tertiary">Scheduled</div>
                              <div className="text-sm font-semibold font-landing-mono tabular-nums text-landing-text-primary mt-0.5">{pva.scheduledMinutes}m</div>
                            </div>
                            <div className="rounded-landing-control bg-landing-inset border border-landing-border-subtle p-2.5">
                              <div className="text-[10px] font-landing-mono uppercase text-landing-text-tertiary">Est. Unblocked</div>
                              <div className="text-sm font-semibold font-landing-mono tabular-nums text-landing-text-primary mt-0.5">{pva.estimatedUnblockedMinutes}m</div>
                            </div>
                            <div className="rounded-landing-control bg-landing-inset border border-landing-border-subtle p-2.5">
                              <div className="text-[10px] font-landing-mono uppercase text-landing-text-tertiary">Recorded Focus</div>
                              <div className="text-sm font-semibold font-landing-mono tabular-nums text-landing-text-primary mt-0.5">{pva.recordedFocusMinutes}m</div>
                            </div>
                            <div className="rounded-landing-control bg-landing-inset border border-landing-border-subtle p-2.5">
                              <div className="text-[10px] font-landing-mono uppercase text-landing-text-tertiary">Unscheduled Done</div>
                              <div className="text-sm font-semibold font-landing-mono tabular-nums text-landing-text-primary mt-0.5">{pva.completedUnscheduledCount}</div>
                            </div>
                          </div>
                          <p className="text-[11px] text-landing-text-tertiary">{pva.dataLimitation}</p>
                        </div>

                        {intelObs.length > 0 && (
                          <div className="rounded-landing-window border border-landing-border-subtle bg-landing-card p-4 sm:p-5 space-y-2.5">
                            <h3 className="text-sm font-semibold text-landing-text-primary">
                              Intelligence Observations
                            </h3>
                            <ul className="space-y-2 text-xs">
                              {intelObs.map((obs) => (
                                <li
                                  key={obs.id}
                                  className="flex flex-wrap items-start justify-between gap-2 rounded-landing-control bg-landing-inset border border-landing-border-subtle px-3 py-2"
                                >
                                  <div className="min-w-0 flex-1">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span className="font-medium text-landing-text-primary">{obs.title}</span>
                                      <span className="text-[10px] font-landing-mono uppercase px-1.5 py-0.5 rounded border border-landing-border-subtle text-landing-text-tertiary">
                                        {obs.strength}
                                      </span>
                                    </div>
                                    <p className="text-landing-text-secondary mt-0.5">{obs.explanation}</p>
                                  </div>
                                  {obs.actionRoute && obs.actionLabel && (
                                    <button
                                      type="button"
                                      onClick={() => navigate(obs.actionRoute!)}
                                      className="shrink-0 text-[11px] font-medium text-landing-text-primary hover:underline"
                                    >
                                      {obs.actionLabel}
                                    </button>
                                  )}
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>
                    </div>
                  )
                })()}
                {(() => {
                  const habitInsights = computeWeeklyHabitInsights(
                    habitsRoutinesState,
                    format(weekStart, 'yyyy-MM-dd'),
                    todayStr
                  )
                  if (habitInsights.activeHabitCount === 0 && habitInsights.weeklyRoutineSessions === 0) {
                    return null
                  }
                  return (
                    <div className="px-4 pb-10 sm:px-6 lg:px-8">
                      <div className="max-w-4xl mx-auto">
                        <div className="rounded-landing-window border border-landing-border-subtle bg-landing-card p-4 sm:p-5 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <h3 className="text-sm font-semibold text-landing-text-primary">
                              Habits &amp; Routines Consistency
                            </h3>
                            <span className="text-xs font-landing-mono tabular-nums text-landing-text-secondary">
                              {habitInsights.weeklyCompletionRate !== null
                                ? `${habitInsights.weeklyCompletionRate}% (${habitInsights.weeklyCompletedCount}/${habitInsights.weeklyScheduledCount})`
                                : `${habitInsights.weeklyRoutineSessions} sessions`}
                            </span>
                          </div>
                          {habitInsights.observations.length > 0 && (
                            <ul className="space-y-1 text-xs text-landing-text-secondary">
                              {habitInsights.observations.map((obs) => (
                                <li key={obs} className="flex items-start gap-2">
                                  <span aria-hidden="true" className="text-landing-text-tertiary">•</span>
                                  <span>{obs}</span>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      </div>
                    </div>
                  )
                })()}
              </div>
            )}

            {destination === 'templates' && (
              <TemplateLibraryModal
                variant="page"
                templates={taskTemplates}
                defaultTargetDate={todayStr}
                existingTasks={tasks}
                availableTags={allTags}
                onSaveTemplate={(tpl) => setTaskTemplates((prev) => upsertTaskTemplate(prev, tpl))}
                onDeleteTemplate={(id) => setTaskTemplates((prev) => deleteTaskTemplate(prev, id))}
                onInstantiate={handleInstantiateTemplate}
                onClose={() => navigate('/planner')}
              />
            )}
          </Suspense>

          {isModalOpen && (
            <Suspense fallback={null}>
              <TaskModal
          knowledgeState={knowledgeState}
          onChangeKnowledgeState={handleKnowledgeStateChange}
          onOpenKnowledgeNote={(noteId) => {
            setInitialKnowledgeNoteId(noteId)
            navigate('/knowledge')
          }}
                isOpen={isModalOpen}
                onClose={() => {
                  setIsModalOpen(false)
                  setEditingTask(null)
                  setDefaultDate('')
                  pendingNoteLinkIdRef.current = null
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
                  pendingNoteLinkIdRef.current = null
                  setFocusTaskId(taskId)
                  navigate('/focus')
                }}
                task={editingTask}
                defaultDate={defaultDate}
                defaultTime={defaultTime}
                existingSubtasks={taskSubtasks}
                projects={projectsGoalsState.projects}
                projectId={editingTask ? projectsGoalsState.taskProjectMap[editingTask.id] ?? null : null}
                onProjectChange={
                  editingTask
                    ? (nextProjectId) =>
                        setProjectsGoalsState((prev) =>
                          assignTaskToProject(prev, editingTask.id, nextProjectId)
                        )
                    : undefined
                }
              />
            </Suspense>
          )}
          {commandPaletteOpen && (
            <Suspense fallback={null}>
              <GlobalCommandPalette
                isOpen={commandPaletteOpen}
                onClose={() => setCommandPaletteOpen(false)}
                commands={commandPaletteItems}
                userId={user?.id}
              />
            </Suspense>
          )}
        </div>
      {notificationCenterElement}
      <QuickCaptureNoteModal
      isOpen={quickCaptureOpen}
      onClose={() => {
        setQuickCaptureOpen(false)
        setQuickCaptureProjectId(null)
      }}
      defaultProjectId={quickCaptureProjectId}
      state={knowledgeState}
      onChangeState={handleKnowledgeStateChange}
      tasks={reminderTasks}
      projects={projectsGoalsState.projects}
      goals={projectsGoalsState.goals}
      onCreated={() => toast.showSuccess('Note saved to Knowledge Hub')}
    />
    </AppShell>
    )
  }

  return (
    <AppShell
      activeDestination={activeDestination}
      onNavigate={handleShellNavigate}
      onOpenCommandPalette={() => setCommandPaletteOpen(true)}
      onOpenNotifications={() => setNotificationCenterOpen(true)}
      onOpenQuickCapture={() => setQuickCaptureOpen(true)}
      unreadNotificationCount={
        generateNotifications({
          tasks: reminderTasks,
          timeBlocks,
          projectsGoalsState,
          prefs: loadWorkPreferences(typeof window !== 'undefined' ? window.localStorage : null, getWorkPreferencesStorageKey(user?.id)),
          state: notificationState,
        }).filter((n) => !n.isDismissed && !n.isRead).length
      }
      inboxCount={tasks.filter((t) => !t.completed).length}
      overdueCount={overdueTasks.filter((t) => !t.completed && t.date < todayStr).length}
      userId={user?.id}
    >
    <div className="h-[100dvh] flex flex-col overflow-hidden bg-landing-canvas text-landing-text-primary font-landing-sans antialiased">
      {/* Skip link for keyboard navigation */}
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>
      
      <NetworkStatus />
      
      {/* Top Nav */}
      <motion.header
        initial={{ opacity: 0, y: -20 }}
        animate={{ opacity: 1, y: 0 }}
        className="border-b border-landing-border-subtle bg-landing-card px-3 sm:px-4 md:px-6 py-2 md:py-4 flex-shrink-0"
      >
        <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-2 md:gap-3 mb-2 md:mb-4">
          <div className="flex flex-wrap items-center justify-between w-full lg:w-auto gap-2 sm:gap-3">
            <h1 className="text-xl md:text-2xl font-bold tracking-tight text-landing-text-primary">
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
              className="inline-flex items-center gap-1.5 px-3 min-h-[36px] md:min-h-0 py-1.5 rounded-landing-control text-xs font-medium bg-black text-white hover:bg-gray-800 dark:bg-white dark:text-black dark:hover:bg-gray-200 active:scale-[0.98] transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white shadow-landing-sm"
            >
              <span className="material-symbols-outlined text-sm" aria-hidden="true">add</span>
              <span>New Task</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setQuickCaptureProjectId(null)
                setQuickCaptureOpen(true)
              }}
              data-testid="planner-quick-capture-btn"
              aria-label="Quick capture note"
              className="inline-flex items-center gap-1 px-2.5 min-h-[36px] md:min-h-0 py-1.5 rounded-landing-control text-xs font-medium border border-landing-border-subtle bg-landing-inset text-landing-text-primary hover:border-landing-border-default transition-all"
            >
              <span>+ Quick Note</span>
            </button>
            {import.meta.env.DEV && isDemoModeAllowed() && isDemoUser(user) && (
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-landing-badge text-xs bg-landing-inset text-landing-text-secondary border border-landing-border-subtle">
                <span className="font-medium">Demo Mode</span>
                <button
                  type="button"
                  onClick={() => {
                    resetDemoData()
                    handleKnowledgeStateChange({ schemaVersion: 1, notes: [], collections: [] })
                    refetch({ background: true })
                    setFocusVersion((v) => v + 1)
                    toast.showInfo('Demo data reset to defaults.')
                  }}
                  className="underline hover:no-underline font-medium text-landing-text-primary"
                >
                  Reset
                </button>
              </div>
            )}

            {/* Unified Date Navigation */}
            <div data-tour="week-navigation" className="flex flex-wrap sm:flex-nowrap items-center gap-1 min-w-0 max-w-full bg-landing-inset rounded-landing-control p-1 border border-landing-border-subtle">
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
                className="min-h-[34px] min-w-[34px] sm:min-h-0 sm:min-w-0 p-1 inline-flex items-center justify-center rounded-landing-badge text-landing-text-secondary hover:text-landing-text-primary hover:bg-landing-card transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white"
              >
                <span className="material-symbols-outlined text-base" aria-hidden="true">chevron_left</span>
              </button>
              <span
                data-testid="planner-period-label"
                className="px-2 text-xs font-medium font-landing-mono text-landing-text-primary whitespace-nowrap"
              >
                {viewMode === 'day'
                  ? format(weekStart, 'EEE, MMM d, yyyy')
                  : viewMode === 'week'
                  ? `${format(startOfWeek(weekStart, { weekStartsOn: 1 }), 'MMM d')} – ${format(endOfWeek(weekStart, { weekStartsOn: 1 }), 'MMM d, yyyy')}`
                  : format(weekStart, 'MMMM yyyy')}
              </span>
              <div className="relative inline-flex items-center justify-center w-8 h-8 sm:w-7 sm:h-7 shrink-0 overflow-hidden rounded-landing-badge border border-transparent hover:border-landing-border-default text-landing-text-secondary hover:text-landing-text-primary transition-colors">
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="pointer-events-none shrink-0"
                  aria-hidden="true"
                >
                  <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
                  <line x1="16" y1="2" x2="16" y2="6" />
                  <line x1="8" y1="2" x2="8" y2="6" />
                  <line x1="3" y1="10" x2="21" y2="10" />
                </svg>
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
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white rounded-landing-badge"
                />
              </div>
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
                className="min-h-[34px] min-w-[34px] sm:min-h-0 sm:min-w-0 p-1 inline-flex items-center justify-center rounded-landing-badge text-landing-text-secondary hover:text-landing-text-primary hover:bg-landing-card transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white"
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
                    className={`ml-0.5 px-2.5 sm:px-2 min-h-[34px] sm:min-h-0 py-1 text-xs font-medium rounded-landing-badge transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white ${
                      isCurrentPeriod
                        ? 'bg-landing-card text-landing-text-primary shadow-landing-sm'
                        : 'text-landing-text-secondary hover:text-landing-text-primary hover:bg-landing-card'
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
              className="flex items-center gap-1 bg-landing-inset rounded-landing-control p-1 border border-landing-border-subtle"
            >
              <button
                type="button"
                onClick={() => setViewMode('day')}
                aria-pressed={viewMode === 'day'}
                className={`flex items-center gap-1.5 px-2.5 min-h-[34px] md:min-h-0 py-1 text-xs font-medium rounded-landing-badge transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white ${
                  viewMode === 'day'
                    ? 'bg-landing-card text-landing-text-primary shadow-landing-sm'
                    : 'text-landing-text-secondary hover:text-landing-text-primary'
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
                className={`flex items-center gap-1.5 px-2.5 min-h-[34px] md:min-h-0 py-1 text-xs font-medium rounded-landing-badge transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white ${
                  viewMode === 'week'
                    ? 'bg-landing-card text-landing-text-primary shadow-landing-sm'
                    : 'text-landing-text-secondary hover:text-landing-text-primary'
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
                className={`flex items-center gap-1.5 px-2.5 min-h-[34px] md:min-h-0 py-1 text-xs font-medium rounded-landing-badge transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white ${
                  viewMode === 'month'
                    ? 'bg-landing-card text-landing-text-primary shadow-landing-sm'
                    : 'text-landing-text-secondary hover:text-landing-text-primary'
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
              className={`px-2.5 min-h-[34px] md:min-h-0 py-1.5 rounded-landing-control text-xs font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white ${
                dailyPlanOpen
                  ? 'bg-black text-white dark:bg-white dark:text-black'
                  : 'bg-landing-inset text-landing-text-primary border border-landing-border-subtle hover:border-landing-border-default'
              }`}
            >
              Plan{dailyPlan.totalPendingCount > 0 ? ` (${dailyPlan.totalPendingCount})` : ''}
            </button>

            <button
              type="button"
              onClick={() => setWeeklyReviewOpen(true)}
              aria-expanded={weeklyReviewOpen}
              aria-haspopup="dialog"
              aria-label="Open weekly review"
              title="Weekly Review"
              className="px-2.5 min-h-[34px] md:min-h-0 py-1.5 rounded-landing-control text-xs font-medium bg-landing-inset text-landing-text-primary border border-landing-border-subtle hover:border-landing-border-default transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white"
            >
              Review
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
        <div className="flex flex-col md:flex-row items-stretch md:items-center gap-2 md:gap-2.5">
          <div className="flex items-center gap-2 md:flex-1 md:min-w-0">
            <div className="flex-1 min-w-0" data-tour="quick-add">
              <QuickAddTask
                defaultDate={viewMode === 'day' ? format(weekStart, 'yyyy-MM-dd') : undefined}
                projects={projectsGoalsState.projects}
                defaultProjectId={filterProject && filterProject !== '__unassigned__' ? filterProject : null}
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
                    reminder_enabled: Boolean(reminderTime),
                    recurrence: null,
                    recurrence_parent_id: null,
                    priority: parsed.priority || 'medium',
                  })

                  if (result.error) {
                    toast.showError('Failed to create task')
                    return false
                  } else {
                    const createdId = (result as { data?: { id?: string } }).data?.id
                    if (createdId && parsed.durationMinutes) {
                      const mins = parsed.durationMinutes
                      setTaskEstimates((prev) => setTaskEstimate(prev, createdId, mins))
                    }
                    if (createdId && parsed.projectId) {
                      setProjectsGoalsState((prev) => assignTaskToProject(prev, createdId, parsed.projectId!))
                    }
                    toast.showSuccess('Task created successfully')
                    return true
                  }
                }}
              />
            </div>
            <button
              type="button"
              onClick={() => setMobileFiltersOpen((prev) => !prev)}
              aria-expanded={mobileFiltersOpen}
              aria-label="Toggle search and filters"
              title="Search & Filters"
              className={`md:hidden inline-flex items-center gap-1 px-2.5 min-h-[38px] rounded-landing-control border text-xs font-medium transition-colors flex-shrink-0 ${
                mobileFiltersOpen
                  ? 'bg-black text-white border-black dark:bg-white dark:text-black dark:border-white'
                  : 'bg-landing-card text-landing-text-secondary border-landing-border-default hover:text-landing-text-primary'
              }`}
            >
              <span className="material-symbols-outlined text-base" aria-hidden="true">tune</span>
              <span>Filters</span>
            </button>
          </div>

          {/* Search */}
          <div className={`${mobileFiltersOpen ? 'block' : 'hidden'} md:block relative w-full md:w-72 lg:w-80 flex-shrink-0`}>
            <span
              className="material-symbols-outlined text-lg text-gray-400 pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            >
              search
            </span>
            <input
              ref={searchInputRef}
              type="text"
              placeholder={`Search tasks... (${typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent) ? '⌘K' : 'Ctrl+K'} or /)`}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              aria-label="Search tasks"
              className="w-full pl-9 pr-9 py-2 text-sm border border-landing-border-default
                         rounded-landing-control bg-landing-card text-landing-text-primary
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
                className="absolute right-2 top-1/2 -translate-y-1/2 min-w-[32px] min-h-[32px] inline-flex items-center justify-center p-1 text-landing-text-muted hover:text-landing-text-primary rounded-landing-control focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white"
              >
                <span className="material-symbols-outlined text-base" aria-hidden="true">close</span>
              </button>
            )}
          </div>
        </div>

        {/* Saved Views Strip */}
        <div className="hidden md:flex items-center gap-1.5 mt-2">
          <label htmlFor="planner-saved-views" className="text-[11px] font-landing-mono uppercase tracking-wider text-landing-text-tertiary">
            View:
          </label>
          <select
            id="planner-saved-views"
            aria-label="Saved views"
            value={activeSavedViewId}
            onChange={(e) => {
              const sv = savedViews.find((v) => v.id === e.target.value)
              if (sv) applySavedView(sv)
              else setActiveSavedViewId('')
            }}
            className="px-2 py-1 text-xs rounded-landing-control border border-landing-border-subtle bg-landing-inset text-landing-text-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white"
          >
            <option value="">Select saved view...</option>
            {savedViews.map((sv) => (
              <option key={sv.id} value={sv.id}>
                {sv.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => {
              const name = window.prompt('Save current view as:')
              if (!name || !name.trim()) return
              setSavedViews((prev) =>
                upsertSavedView(prev, {
                  id: `custom_${Date.now()}`,
                  name: name.trim(),
                  filterPriority: filterPriority === 'none' ? 'all' : filterPriority,
                  filterStatus,
                  showTodayOnly,
                  showOverdueOnly,
                  filterProject: filterProject ?? 'all',
                  filterTag,
                  showCompleted,
                  sortByPriority,
                  viewMode,
                })
              )
            }}
            aria-label="Create saved view"
            title="Save current view"
            className="px-2 py-1 text-xs rounded-landing-control border border-dashed border-landing-border text-landing-text-secondary hover:text-landing-text-primary transition-colors"
          >
            + Pin
          </button>
        </div>

        {/* Quick Filters */}
        <div className={`${mobileFiltersOpen ? 'flex' : 'hidden'} md:flex flex-wrap items-center justify-between gap-2.5 mt-2 md:mt-3 pt-2 md:pt-3 border-t border-landing-border-subtle`}>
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
              <option value="none">No priority</option>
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
                  setViewMode('day')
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
            {projectsGoalsState.projects.length > 0 && (
              <select
                value={filterProject ?? ''}
                onChange={(e) => setFilterProject(e.target.value || null)}
                className="px-3 py-1.5 text-xs rounded bg-gray-100 dark:bg-gray-900 border border-gray-300 dark:border-gray-700
                         text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-800 transition-all"
                aria-label="Filter by project"
              >
                <option value="">All Projects</option>
                <option value="__unassigned__">Unassigned</option>
                {projectsGoalsState.projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            )}
            {(filterPriority !== 'all' ||
              filterStatus !== 'all' ||
              filterTag !== null ||
              filterProject !== null ||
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
                  setFilterProject(null)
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
            filterProject !== null ||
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
                onClick={clearAllFilters}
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
          <div className="h-full overflow-y-auto p-4 sm:p-6">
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
            onFocusTask={(taskId) => {
              setFocusTaskId(taskId)
              setFocusMode(true)
            }}
            sortByPriority={sortByPriority}
            workPreferences={loadWorkPreferences(window.localStorage, getWorkPreferencesStorageKey(user?.id))}
            timeBlocks={timeBlocks}
            knownTasks={deduplicateTasks([
              ...tasksWithSyncedTags,
              ...todayTasksWithSyncedTags,
              ...overdueTasksWithSyncedTags,
            ])}
            onDeleteTimeBlock={(blockId) => setTimeBlocks((prev) => deleteTimeBlock(prev, blockId))}
            getTaskContext={getTaskContext}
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
            getTaskContext={getTaskContext}
            timeBlocks={timeBlocks}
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
          knowledgeState={knowledgeState}
          onChangeKnowledgeState={handleKnowledgeStateChange}
          onOpenKnowledgeNote={(noteId) => {
            setInitialKnowledgeNoteId(noteId)
            navigate('/knowledge')
          }}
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
          projects={projectsGoalsState.projects}
          projectId={editingTask ? projectsGoalsState.taskProjectMap[editingTask.id] ?? null : null}
          onProjectChange={
            editingTask
              ? (nextProjectId) =>
                  setProjectsGoalsState((prev) =>
                    assignTaskToProject(prev, editingTask.id, nextProjectId)
                  )
              : undefined
          }
          {...(() => {
            if (!editingTask) return {}
            const allKnownTasks = deduplicateTasks([
              ...tasksWithSyncedTags,
              ...todayTasksWithSyncedTags,
              ...overdueTasksWithSyncedTags,
              ...allProjectTasks,
            ])
            const tasksById = new Map(allKnownTasks.map((t) => [t.id, t]))
            const depStatus = getTaskDependencyStatus(projectsGoalsState, editingTask.id, tasksById)
            const dependencyPrereqs = depStatus.prerequisiteIds
              .map((pid) => tasksById.get(pid))
              .filter((t): t is Task => Boolean(t))
              .map((t) => ({ id: t.id, title: t.title, completed: t.completed }))
            const availableDependencyCandidates = allKnownTasks
              .filter((t) => t.id !== editingTask.id && !depStatus.prerequisiteIds.includes(t.id))
              .map((t) => ({ id: t.id, title: t.title }))
            return {
              dependencyPrereqs,
              availableDependencyCandidates,
              onAddDependency: (prereqId: string) => {
                const res = addTaskDependency(projectsGoalsState, editingTask.id, prereqId)
                if (res.ok) setProjectsGoalsState(res.state)
                return res.ok ? { ok: true as const } : { ok: false as const, reason: res.reason }
              },
              onRemoveDependency: (prereqId: string) => {
                setProjectsGoalsState((prev) => removeTaskDependency(prev, editingTask.id, prereqId))
              },
            }
          })()}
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
            unscheduledCandidates={Array.from(
              new Map(
                [
                  ...dailyPlan.recommendations.map((r) => r.task),
                  ...todayTasksWithSyncedTags,
                  ...overdueTasksWithSyncedTags,
                  ...tasksWithSyncedTags,
                ].map((t) => [t.id, t])
              ).values()
            )}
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
            availableTags={allTags}
            onSaveTemplate={(tpl) => setTaskTemplates((prev) => upsertTaskTemplate(prev, tpl))}
            onDeleteTemplate={(id) => setTaskTemplates((prev) => deleteTaskTemplate(prev, id))}
            onInstantiate={handleInstantiateTemplate}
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

      {/* Command Center / Overview Modal */}
      {commandCenterOpen && (
        <Suspense fallback={null}>
          <CommandCenterModal
            isOpen={commandCenterOpen}
            onClose={() => setCommandCenterOpen(false)}
            projectsGoals={projectsGoalsState}
            habitsRoutines={habitsRoutinesState}
            onToggleHabit={(habitId, dateStr, completed) =>
              setHabitsRoutinesState((prev) =>
                completed
                  ? recordHabitCompletion(prev, habitId, dateStr, 'completed')
                  : removeHabitCompletion(prev, habitId, dateStr)
              )
            }
            onOpenRoutines={() => navigate('/routines')}
            tasks={tasksWithSyncedTags}
            todayTasks={todayTasksWithSyncedTags}
            overdueTasks={overdueTasksWithSyncedTags}
            focusHistory={loadFocusHistory(
              typeof window !== 'undefined' ? window.localStorage : null,
              getFocusHistoryStorageKey(user?.id)
            )}
            todayStr={todayStr}
            weekStart={weekStart}
            userId={user?.id ?? null}
            onQuickCapture={async (title, priority) => {
              await createTask({
                title,
                description: null,
                date: todayStr,
                priority,
                completed: false,
                order_index: tasks.filter((t) => t.date === todayStr).length,
                recurrence: null,
                reminder_time: null,
                reminder_enabled: false,
              })
            }}
            onToggleTask={(taskId, completed) => {
              void toggleTaskComplete(taskId, completed)
            }}
            onRescheduleTask={(taskId, newDate) => {
              void updateTask(taskId, { date: newDate })
            }}
            onFocusTask={(taskId) => {
              setFocusTaskId(taskId)
              setFocusMode(true)
            }}
            onOpenInbox={() => setInboxOpen(true)}
            onOpenWeeklyReview={() => setWeeklyReviewOpen(true)}
            onOpenTimeline={() => setTimelineOpen(true)}
            onEnterFocusMode={() => setFocusMode(true)}
          />
        </Suspense>
      )}

      {/* Inbox & Triage Modal */}
      {inboxOpen && (
        <Suspense fallback={null}>
          <InboxModal
            isOpen={inboxOpen}
            onClose={() => setInboxOpen(false)}
            tasks={[...tasksWithSyncedTags, ...todayTasksWithSyncedTags, ...overdueTasksWithSyncedTags]}
            todayStr={todayStr}
            onCapture={async (title, priority) => {
              await createTask({
                title,
                description: null,
                date: todayStr,
                priority,
                completed: false,
                order_index: tasks.filter((t) => t.date === todayStr).length,
                recurrence: null,
                reminder_time: null,
                reminder_enabled: false,
              })
            }}
            onUpdateTask={(taskId, patch) => {
              void updateTask(taskId, patch)
            }}
            onToggleTask={(taskId, completed) => {
              void toggleTaskComplete(taskId, completed)
            }}
            onEditTask={(task) => handleTaskEdit(task)}
            onFocusTask={(taskId) => {
              setFocusTaskId(taskId)
              setFocusMode(true)
            }}
          />
        </Suspense>
      )}

      {/* Weekly Review Modal */}
      {weeklyReviewOpen && (
        <Suspense fallback={null}>
          <WeeklyReviewModal
            isOpen={weeklyReviewOpen}
            onClose={() => setWeeklyReviewOpen(false)}
            tasks={tasksWithSyncedTags}
            overdueTasks={overdueTasksWithSyncedTags}
            focusHistory={loadFocusHistory(
              typeof window !== 'undefined' ? window.localStorage : null,
              getFocusHistoryStorageKey(user?.id)
            )}
            weekStart={weekStart}
            todayStr={todayStr}
            onRescheduleTask={(taskId, newDate) => {
              void updateTask(taskId, { date: newDate })
            }}
            onFocusTask={(taskId) => {
              setFocusTaskId(taskId)
              setFocusMode(true)
            }}
            onJumpToNextWeek={(nextMondayStr) => {
              setWeekStart(parseISO(nextMondayStr))
              setViewMode('week')
            }}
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
      {commandPaletteOpen && (
        <Suspense fallback={null}>
          <GlobalCommandPalette
            isOpen={commandPaletteOpen}
            onClose={() => setCommandPaletteOpen(false)}
            commands={commandPaletteItems}
            userId={user?.id}
          />
        </Suspense>
      )}
      {showOnboarding && (
        <OnboardingTour
          isOpen={showOnboarding}
          onComplete={() => {
            setShowOnboarding(false)
            if (user?.id) {
              localStorage.setItem(`wkly_onboarding_seen_${user.id}`, 'true')
              scheduleWorkspaceCategorySync(user.id, 'onboarding_state', { seen: true })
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
      {offlineStorageError && (
        <div
          role="alert"
          className="fixed bottom-4 right-4 bg-landing-card text-rose-700 dark:text-rose-300 border border-rose-300 dark:border-rose-800 px-4 py-2.5 rounded-landing-control shadow-landing-elevated z-50 text-xs max-w-sm"
        >
          {offlineStorageError}
        </div>
      )}
      {isOnline && failedCount > 0 && (
        <div
          role="alert"
          className="fixed bottom-4 left-1/2 -translate-x-1/2 bg-landing-card text-landing-text-primary border border-rose-300 dark:border-rose-800 px-4 py-2.5 rounded-landing-control shadow-landing-elevated z-40 flex flex-col gap-2 max-w-[92vw] w-auto sm:min-w-[360px]"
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
    {notificationCenterElement}
    <QuickCaptureNoteModal
      isOpen={quickCaptureOpen}
      onClose={() => {
        setQuickCaptureOpen(false)
        setQuickCaptureProjectId(null)
      }}
      defaultProjectId={quickCaptureProjectId}
      state={knowledgeState}
      onChangeState={handleKnowledgeStateChange}
      tasks={reminderTasks}
      projects={projectsGoalsState.projects}
      goals={projectsGoalsState.goals}
      onCreated={() => toast.showSuccess('Note saved to Knowledge Hub')}
    />
    </AppShell>
  )
}
