import { useState, useEffect, useRef, useCallback, useMemo } from 'react'
import { useModalFocusTrap } from '@/hooks/useModalFocusTrap'
import { Task } from '@/types'
import { format, isToday, parseISO } from 'date-fns'
import { sortTasksByPriority } from '@/utils/priorityUtils'
import { motion } from 'framer-motion'
import { Button, Card, Checkbox } from './ui'
import { isEditableElement } from '@/utils/commandPalette'
import {
  DEFAULT_FOCUS_DURATIONS,
  finishFocusSession,
  FocusDurations,
  FocusTimerState,
  formatFocusClock,
  getActiveElapsedMs,
  getFocusHistoryStorageKey,
  getFocusProgressPercent,
  getFocusStorageKey,
  loadFocusHistory,
  loadFocusState,
  pauseFocusTimer,
  reconcileFocusTask,
  recordCompletedFocusSession,
  resetFocusTimer,
  saveFocusState,
  selectFocusTask,
  skipFocusPhase,
  startFocusTimer,
  summarizeFocusHistory,
  tickFocusTimer,
} from '@/utils/focusTimer'
import { formatFocusedDuration } from '@/utils/statsUtils'

interface FocusModeProps {
  tasks: Task[]
  pinnedTask?: Task | null
  tasksLoading?: boolean
  onClose: () => void
  onToggle: (id: string) => Promise<{ error?: unknown } | void> | void
  onToggleSubtask?: (taskId: string, subtaskId: string) => void | Promise<void>
  userId?: string | null
  initialTaskId?: string | null
  durations?: FocusDurations
  estimates?: Record<string, number>
  onFocusSessionRecorded?: () => void
  variant?: 'modal' | 'page'
  routineStepTitle?: string | null
}

export default function FocusMode({
  tasks,
  pinnedTask = null,
  tasksLoading = false,
  onClose,
  onToggle,
  onToggleSubtask,
  userId,
  initialTaskId,
  durations = DEFAULT_FOCUS_DURATIONS,
  estimates = {},
  onFocusSessionRecorded,
  variant = 'modal',
  routineStepTitle = null,
}: FocusModeProps) {
  const [retainedPinnedTask, setRetainedPinnedTask] = useState<Task | null>(pinnedTask)
  useEffect(() => {
    if (pinnedTask) {
      setRetainedPinnedTask(pinnedTask)
    } else if (!initialTaskId) {
      setRetainedPinnedTask(null)
    }
  }, [pinnedTask, initialTaskId])

  const effectivePinnedTask = useMemo(() => {
    const candidate = pinnedTask ?? retainedPinnedTask
    if (!candidate) return null
    return tasks.find((t) => t.id === candidate.id) ?? candidate
  }, [pinnedTask, retainedPinnedTask, tasks])

  const availableTasks = useMemo(
    () =>
      effectivePinnedTask && !tasks.some((t) => t.id === effectivePinnedTask.id)
        ? [effectivePinnedTask, ...tasks]
        : tasks,
    [effectivePinnedTask, tasks]
  )
  const [togglingSubtaskId, setTogglingSubtaskId] = useState<string | null>(null)
  const storageKey = getFocusStorageKey(userId)
  const storageKeyRef = useRef(storageKey)
  storageKeyRef.current = storageKey
  const hydratedCompletedRef = useRef<{ completedMode: 'work' | 'break' | null; state: FocusTimerState } | null>(null)
  const [timerBundle, setTimerBundle] = useState<{ ownerKey: string; state: FocusTimerState }>(() => {
    const storage = typeof window !== 'undefined' ? window.localStorage : null
    const { state, completedMode } = loadFocusState(storage, storageKey, Date.now(), durations)
    const reconciled = tasksLoading ? state : reconcileFocusTask(state, availableTasks)
    const initialState =
      initialTaskId && availableTasks.some((t) => t.id === initialTaskId)
        ? selectFocusTask(reconciled, initialTaskId)
        : reconciled
    if (completedMode === 'work') {
      hydratedCompletedRef.current = { completedMode, state: initialState }
    }
    return { ownerKey: storageKey, state: initialState }
  })
  const timerState = timerBundle.state
  const setTimerState = useCallback(
    (action: FocusTimerState | ((prev: FocusTimerState) => FocusTimerState)) => {
      setTimerBundle((prev) => ({
        ownerKey: storageKeyRef.current,
        state: typeof action === 'function' ? action(prev.state) : action,
      }))
    },
    []
  )
  const [statusAnnouncement, setStatusAnnouncement] = useState<string>('')
  const closeButtonRef = useRef<HTMLButtonElement>(null)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose
  const audioCtxRef = useRef<AudioContext | null>(null)
  const soundTimeoutRef = useRef<number | null>(null)

  const playSound = useCallback(() => {
    try {
      const AudioCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      if (!AudioCtor) return
      const audioContext = new AudioCtor()
      audioCtxRef.current = audioContext
      const oscillator = audioContext.createOscillator()
      const gainNode = audioContext.createGain()

      oscillator.connect(gainNode)
      gainNode.connect(audioContext.destination)

      oscillator.frequency.value = 800
      oscillator.type = 'sine'
      gainNode.gain.setValueAtTime(0.3, audioContext.currentTime)
      gainNode.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + 0.2)

      oscillator.start(audioContext.currentTime)
      soundTimeoutRef.current = window.setTimeout(() => {
        try {
          oscillator.stop()
          void audioContext.close()
        } catch {
          // Ignore cleanup errors
        }
      }, 200)
    } catch {
      // Audio playback is best-effort and must never interrupt timer state transitions
    }
  }, [])

  // Cleanup audio resources on unmount
  useEffect(() => {
    return () => {
      if (soundTimeoutRef.current !== null) {
        window.clearTimeout(soundTimeoutRef.current)
      }
      if (audioCtxRef.current) {
        void audioCtxRef.current.close().catch(() => {})
      }
    }
  }, [])

  const prevStorageKeyRef = useRef(storageKey)

  // Record any work session that expired while FocusMode was unmounted
  useEffect(() => {
    const pending = hydratedCompletedRef.current
    if (!pending || pending.completedMode !== 'work') return
    hydratedCompletedRef.current = null
    const storage = typeof window !== 'undefined' ? window.localStorage : null
    const durationSeconds = durations.workSeconds
    recordCompletedFocusSession(storage, getFocusHistoryStorageKey(userId), {
      id: `focus-hydrated-${pending.state.sessionDate}-${pending.state.deadlineMs ?? pending.state.pomodoroCount}`,
      date: pending.state.sessionDate,
      completedAtMs: Date.now(),
      durationSeconds,
      taskId: pending.state.focusedTaskId,
    })
    onFocusSessionRecorded?.()
  }, [durations.workSeconds, onFocusSessionRecorded, userId])

  // Reload timer state if userId/storageKey changes while mounted (prevents cross-user leakage)
  useEffect(() => {
    if (prevStorageKeyRef.current !== storageKey) {
      prevStorageKeyRef.current = storageKey
      const storage = typeof window !== 'undefined' ? window.localStorage : null
      const { state, completedMode } = loadFocusState(storage, storageKey, Date.now(), durations)
      const reconciled = tasksLoading ? state : reconcileFocusTask(state, availableTasks)
      setTimerBundle({ ownerKey: storageKey, state: reconciled })
      if (completedMode === 'work') {
        recordCompletedFocusSession(storage, getFocusHistoryStorageKey(userId), {
          id: `focus-hydrated-${reconciled.sessionDate}-${reconciled.pomodoroCount}`,
          date: reconciled.sessionDate,
          completedAtMs: Date.now(),
          durationSeconds: durations.workSeconds,
          taskId: reconciled.focusedTaskId,
        })
        onFocusSessionRecorded?.()
      }
    }
  }, [storageKey, durations, availableTasks, tasksLoading, userId, onFocusSessionRecorded])

  // Persist timer state changes only for the owning user/storageKey
  useEffect(() => {
    if (timerBundle.ownerKey !== storageKey) return
    const storage = typeof window !== 'undefined' ? window.localStorage : null
    saveFocusState(storage, storageKey, timerBundle.state)
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('wkly-focus-state-updated', { detail: { userId } }))
    }
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        const bc = new BroadcastChannel('wkly-focus-sync')
        bc.postMessage({ type: 'focus-state-updated', userId })
        bc.close()
      } catch {
        // Ignore BroadcastChannel errors
      }
    }
  }, [storageKey, timerBundle, userId])

  // Clear focusedTaskId if the associated task is deleted (wait until todayTasks finishes loading)
  useEffect(() => {
    if (tasksLoading) return
    setTimerBundle((prev) => {
      if (prev.ownerKey !== storageKeyRef.current) return prev
      const next = reconcileFocusTask(prev.state, availableTasks)
      return next === prev.state ? prev : { ownerKey: prev.ownerKey, state: next }
    })
  }, [availableTasks, tasksLoading])

  const [, setFocusHistoryTick] = useState(0)

  const [pendingCompletion, setPendingCompletion] = useState<{
    completedMode: 'work' | 'break'
    sessionId: string
    nowMs: number
    focusedTaskId: string | null
    durationSeconds: number
  } | null>(null)
  const timerStateRef = useRef(timerState)
  timerStateRef.current = timerState

  const advanceTimer = useCallback(() => {
    const prev = timerStateRef.current
    const nowMs = Date.now()
    const {
      state: next,
      completedMode,
      completedDurationSeconds,
    } = tickFocusTimer(prev, nowMs, durations)
    if (next !== prev) {
      setTimerState(next)
    }
    if (completedMode) {
      setPendingCompletion({
        completedMode,
        sessionId: `focus-${prev.deadlineMs ?? nowMs}`,
        nowMs,
        focusedTaskId: prev.focusedTaskId,
        durationSeconds: completedDurationSeconds ?? durations.workSeconds,
      })
    }
  }, [durations, setTimerState])

  useEffect(() => {
    if (!pendingCompletion) return
    const { completedMode, sessionId, nowMs, focusedTaskId, durationSeconds } = pendingCompletion
    setPendingCompletion(null)

    if (completedMode === 'work') {
      const storage = typeof window !== 'undefined' ? window.localStorage : null
      const historyKey = getFocusHistoryStorageKey(userId)
      recordCompletedFocusSession(storage, historyKey, {
        id: sessionId,
        date: format(new Date(nowMs), 'yyyy-MM-dd'),
        durationSeconds,
        taskId: focusedTaskId,
        completedAtMs: nowMs,
      })
      if (typeof BroadcastChannel !== 'undefined') {
        try {
          const ch = new BroadcastChannel('wkly-focus-sync')
          ch.postMessage({ type: 'focus-history-updated', userId: userId ?? null })
          ch.close()
        } catch {
          // Ignore BroadcastChannel errors
        }
      }
      setFocusHistoryTick((t) => t + 1)
      onFocusSessionRecorded?.()
      playSound()
      setStatusAnnouncement('Work session completed. Ready for break.')
    } else if (completedMode === 'break') {
      playSound()
      setStatusAnnouncement('Break completed. Ready for next work session.')
    }
  }, [pendingCompletion, playSound, userId, onFocusSessionRecorded])

  // Single interval only while running (no timeLeft dependency churn)
  useEffect(() => {
    if (timerState.status !== 'running') return
    const interval = window.setInterval(advanceTimer, 250)
    return () => window.clearInterval(interval)
  }, [timerState.status, advanceTimer])

  // Reconcile immediately when returning from a throttled background tab
  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        advanceTimer()
      }
    }
    document.addEventListener('visibilitychange', handleVisibility)
    return () => document.removeEventListener('visibilitychange', handleVisibility)
  }, [advanceTimer])

  // Keyboard shortcuts for Focus Mode timer (Space: Start/Pause, R: Reset, S: Skip)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return
      if (isEditableElement(document.activeElement)) return
      const key = e.key.toLowerCase()
      if (e.code === 'Space' || key === ' ') {
        const active = document.activeElement
        if (active instanceof HTMLElement && active.closest('button, a, select, [role="button"], [role="checkbox"], [role="switch"], [role="menuitem"]')) {
          return
        }
        e.preventDefault()
        const now = Date.now()
        setTimerState((prev) =>
          prev.status === 'running' ? pauseFocusTimer(prev, now) : startFocusTimer(prev, now)
        )
      } else if (key === 'r') {
        e.preventDefault()
        setTimerState((prev) => resetFocusTimer(prev, durations))
      } else if (key === 's') {
        e.preventDefault()
        setTimerState((prev) => skipFocusPhase(prev, durations))
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [durations, setTimerState])

  const todayTasks = availableTasks.filter((task) => isToday(parseISO(task.date)))
  const pinnedNonTodayTask =
    effectivePinnedTask && !isToday(parseISO(effectivePinnedTask.date))
      ? effectivePinnedTask
      : null
  const visibleTasks = pinnedNonTodayTask ? [pinnedNonTodayTask, ...todayTasks] : todayTasks
  const pendingTasks = visibleTasks.filter((t) => !t.completed)
  const completedTasks = visibleTasks.filter((t) => t.completed)
  const focusedTask = visibleTasks.find((t) => t.id === timerState.focusedTaskId) || null

  const toggleTimer = () => {
    const now = Date.now()
    if (timerState.status === 'running') {
      setTimerState((prev) => pauseFocusTimer(prev, now))
      setStatusAnnouncement('Timer paused.')
    } else {
      setTimerState((prev) => startFocusTimer(prev, now, durations))
      setStatusAnnouncement(
        timerState.mode === 'work' ? 'Work session started.' : 'Break timer started.'
      )
    }
  }

  const resetTimer = () => {
    setTimerState((prev) => resetFocusTimer(prev, durations))
    setStatusAnnouncement('Timer reset.')
  }

  const skipTimer = () => {
    setTimerState((prev) => skipFocusPhase(prev, durations))
    setStatusAnnouncement(
      timerState.mode === 'work'
        ? 'Work session skipped without counting. Switched to break.'
        : 'Break skipped. Switched to work session.'
    )
  }

  const finishSession = () => {
    const nowMs = Date.now()
    const prev = timerStateRef.current
    const { state: next, recordedDurationSeconds } = finishFocusSession(prev, nowMs, durations)
    setTimerState(next)
    if (recordedDurationSeconds !== null) {
      const storage = typeof window !== 'undefined' ? window.localStorage : null
      const historyKey = getFocusHistoryStorageKey(userId)
      recordCompletedFocusSession(storage, historyKey, {
        id: `focus-finish-${nowMs}`,
        date: format(new Date(nowMs), 'yyyy-MM-dd'),
        durationSeconds: recordedDurationSeconds,
        taskId: prev.focusedTaskId,
        completedAtMs: nowMs,
      })
      if (typeof BroadcastChannel !== 'undefined') {
        try {
          const ch = new BroadcastChannel('wkly-focus-sync')
          ch.postMessage({ type: 'focus-history-updated', userId: userId ?? null })
          ch.close()
        } catch {
          // Ignore BroadcastChannel errors
        }
      }
      setFocusHistoryTick((t) => t + 1)
      onFocusSessionRecorded?.()
      setStatusAnnouncement(
        `Focus session logged (${formatFocusedDuration(recordedDurationSeconds)}).`
      )
    } else {
      setStatusAnnouncement('Focus session discarded.')
    }
  }

  const todayStr = format(new Date(), 'yyyy-MM-dd')
  const focusSummary = summarizeFocusHistory(
    loadFocusHistory(
      typeof window !== 'undefined' ? window.localStorage : null,
      getFocusHistoryStorageKey(userId)
    ),
    todayStr,
    estimates
  )

  const canFinishAndLog =
    timerState.mode === 'work' &&
    timerState.status !== 'idle' &&
    getActiveElapsedMs(timerState, Date.now()) >= 1000

  const progress = getFocusProgressPercent(timerState, durations)
  const isRunning = timerState.status === 'running'

  const isPage = variant === 'page'
  const dialogRef = useRef<HTMLDivElement>(null)
  useModalFocusTrap(!isPage, dialogRef, onClose, closeButtonRef)

  return (
    <motion.div
      ref={dialogRef}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      role={isPage ? undefined : 'dialog'}
      aria-modal={isPage ? undefined : true}
      aria-labelledby="focus-mode-title"
      className={
        isPage
          ? 'flex-1 bg-white dark:bg-black overflow-y-auto'
          : 'fixed inset-0 z-50 bg-white dark:bg-black overflow-y-auto'
      }
    >
      <div className="max-w-4xl mx-auto p-4 sm:p-8">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 mb-8 sm:mb-12">
          <div>
            <h1 id="focus-mode-title" className="text-2xl sm:text-3xl font-light tracking-tight">
              Focus Mode
            </h1>
            <p className="text-sm text-gray-500 mt-1">
              {format(new Date(), 'EEEE, MMMM d')}
            </p>
          </div>
          {!isPage && (
            <button
              ref={closeButtonRef}
              type="button"
              onClick={onClose}
              aria-label="Exit Focus Mode"
              className="p-2.5 sm:p-3 rounded-full hover:bg-gray-100 dark:hover:bg-gray-900 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white"
              title="Exit Focus Mode (ESC)"
            >
              <svg
                className="w-5 h-5"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                aria-hidden="true"
              >
                <path d="M18 6L6 18M6 6l12 12" />
              </svg>
            </button>
          )}
        </div>

        {/* Live Region for Timer Announcements */}
        <div role="status" aria-live="polite" className="sr-only">
          {statusAnnouncement}
        </div>

        {/* Pomodoro Timer */}
        <Card padding="none" className="p-5 sm:p-8 mb-8 text-center">
          <div className="mb-4">
            <span className="inline-block px-3 py-1 rounded-full text-xs font-medium bg-gray-100 dark:bg-gray-900 text-gray-900 dark:text-gray-100">
              {timerState.mode === 'work' ? 'Work Session' : 'Break Time'}
            </span>
            {focusedTask && (
              <div className="mt-2 max-w-md mx-auto">
                <p className="text-xs text-gray-600 dark:text-gray-300 truncate">
                  Focusing on: <span className="font-medium">{focusedTask.title}</span>
                </p>
                {focusedTask.subtasks && focusedTask.subtasks.length > 0 && (
                  <div
                    className="mt-2 text-left bg-gray-50 dark:bg-gray-900/60 border border-gray-200 dark:border-gray-800 rounded-lg p-2.5"
                    data-testid="focus-subtask-checklist"
                  >
                    <div className="text-[11px] font-medium text-gray-500 dark:text-gray-400 mb-1.5">
                      Checklist ({focusedTask.subtasks.filter((s) => s.completed).length}/{focusedTask.subtasks.length})
                    </div>
                    <ul className="space-y-1 max-h-28 overflow-y-auto">
                      {focusedTask.subtasks.map((sub) => (
                        <li key={sub.id}>
                          <button
                            type="button"
                            role="checkbox"
                            aria-checked={sub.completed}
                            aria-label={`${sub.completed ? 'Reopen' : 'Complete'} subtask: ${sub.title}`}
                            disabled={!onToggleSubtask || togglingSubtaskId === sub.id}
                            onClick={async () => {
                              if (!onToggleSubtask || togglingSubtaskId === sub.id) return
                              setTogglingSubtaskId(sub.id)
                              try {
                                await onToggleSubtask(focusedTask.id, sub.id)
                              } finally {
                                setTogglingSubtaskId(null)
                              }
                            }}
                            className={`w-full flex items-center gap-1.5 text-left text-xs min-h-[36px] sm:min-h-0 py-1.5 px-1.5 rounded-landing-control hover:bg-landing-inset transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white disabled:opacity-60 disabled:cursor-not-allowed ${
                              sub.completed ? 'line-through text-landing-text-muted' : 'text-landing-text-primary'
                            }`}
                          >
                            <span className="material-symbols-outlined text-[14px] flex-shrink-0" aria-hidden="true">
                              {sub.completed ? 'check_box' : 'check_box_outline_blank'}
                            </span>
                            <span className="truncate">{sub.title}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="mb-3 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-gray-100 dark:bg-gray-900 border border-gray-200 dark:border-gray-800 text-[11px] font-mono text-gray-600 dark:text-gray-300 max-w-full">
            <span className="uppercase">{timerState.mode === 'work' ? 'Work' : 'Break'}</span>
            <span>·</span>
            <span className="truncate">{focusedTask ? focusedTask.title : 'Free Focus'}</span>
          </div>

          <div
            role="timer"
            aria-label="Focus timer remaining"
            className="text-5xl sm:text-7xl font-light tracking-tight mb-4 font-landing-mono tabular-nums text-landing-text-primary"
          >
            {formatFocusClock(timerState.remainingMs)}
          </div>

          <div className="text-xs text-gray-500 mb-6" data-testid="pomodoro-count">
            {timerState.pomodoroCount}{' '}
            {timerState.pomodoroCount === 1 ? 'pomodoro' : 'pomodoros'} completed today
          </div>

          {(focusSummary.totalFocusedSecondsToday > 0 ||
            (focusedTask && typeof estimates[focusedTask.id] === 'number')) && (
            <div
              className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-gray-600 dark:text-gray-400 mb-5 tabular-nums"
              data-testid="focus-execution-summary"
            >
              {focusSummary.totalFocusedSecondsToday > 0 && (
                <span>
                  Focused today: {formatFocusedDuration(focusSummary.totalFocusedSecondsToday)}
                </span>
              )}
              {focusedTask && typeof estimates[focusedTask.id] === 'number' && (
                <span>
                  Est: {formatFocusedDuration(estimates[focusedTask.id] * 60)} · Actual:{' '}
                  {formatFocusedDuration(focusSummary.focusedSecondsByTask[focusedTask.id] ?? 0)}
                </span>
              )}
            </div>
          )}

          {routineStepTitle && (
            <div
              className="mb-4 inline-flex items-center gap-1.5 rounded-full border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800/70 px-3 py-1 text-xs font-medium text-neutral-700 dark:text-neutral-200"
              data-testid="focus-routine-step-pill"
            >
              <span>Routine: {routineStepTitle}</span>
            </div>
          )}

          {/* Progress Bar */}
          <div
            role="progressbar"
            aria-label="Session progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progress}
            className="w-full max-w-md mx-auto h-2 bg-gray-200 dark:bg-gray-800 rounded-full overflow-hidden mb-6"
          >
            <motion.div
              className="h-full bg-gray-900 dark:bg-gray-100"
              initial={{ width: 0 }}
              animate={{ width: `${progress}%` }}
              transition={{ duration: 0.25 }}
            />
          </div>

          {/* Timer Controls */}
          <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={toggleTimer}
              aria-pressed={isRunning}
              className="px-6 sm:px-8 py-2.5 sm:py-3 rounded-lg bg-black dark:bg-white text-white dark:text-black font-medium hover:opacity-90 transition-opacity focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white"
            >
              {isRunning ? 'Pause' : timerState.status === 'paused' ? 'Resume' : 'Start'}
            </button>
            <button
              type="button"
              onClick={resetTimer}
              className="px-4 sm:px-6 py-2.5 sm:py-3 rounded-lg border border-gray-300 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-900 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white"
            >
              Reset
            </button>
            <button
              type="button"
              onClick={skipTimer}
              className="px-4 sm:px-6 py-2.5 sm:py-3 rounded-lg border border-gray-300 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-900 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white"
            >
              Skip
            </button>
            {canFinishAndLog && (
              <button
                type="button"
                onClick={finishSession}
                className="px-4 sm:px-6 py-2.5 sm:py-3 rounded-lg border border-gray-900 dark:border-gray-100 text-gray-900 dark:text-gray-100 font-medium hover:bg-gray-100 dark:hover:bg-gray-900 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white"
              >
                Finish &amp; Log
              </button>
            )}
          </div>
          <p className="mt-3 text-[11px] font-mono text-gray-500 dark:text-gray-400">
            Space: Start / Pause · R: Reset · S: Skip
          </p>
        </Card>

        {/* Today's Progress */}
        <div className="grid grid-cols-3 gap-2 sm:gap-4 mb-8">
          <Card padding="none" className="p-3 sm:p-4 text-center">
            <div className="text-2xl sm:text-3xl font-semibold font-landing-mono tabular-nums text-landing-text-primary mb-1">{visibleTasks.length}</div>
            <div className="text-[11px] sm:text-xs font-landing-mono text-landing-text-tertiary uppercase tracking-normal sm:tracking-wider">
              Total<span className="hidden sm:inline"> Tasks</span>
            </div>
          </Card>
          <Card padding="none" className="p-3 sm:p-4 text-center">
            <div className="text-2xl sm:text-3xl font-semibold font-landing-mono tabular-nums text-landing-text-primary mb-1">{completedTasks.length}</div>
            <div className="text-[11px] sm:text-xs font-landing-mono text-landing-text-tertiary uppercase tracking-normal sm:tracking-wider">
              Completed
            </div>
          </Card>
          <Card padding="none" className="p-3 sm:p-4 text-center">
            <div className="text-2xl sm:text-3xl font-semibold font-landing-mono tabular-nums text-landing-text-primary mb-1">{pendingTasks.length}</div>
            <div className="text-[11px] sm:text-xs font-landing-mono text-landing-text-tertiary uppercase tracking-normal sm:tracking-wider">
              Remaining
            </div>
          </Card>
        </div>

        {/* Today's Tasks */}
        <Card padding="none" className="p-4 sm:p-6">
          <h2 className="text-lg font-semibold tracking-tight text-landing-text-primary mb-4">Today's Tasks</h2>

          {visibleTasks.length === 0 ? (
            tasksLoading ? (
              <div role="status" className="text-center py-12 text-landing-text-secondary">
                <p className="text-sm">Loading today's tasks...</p>
              </div>
            ) : (
              <div className="text-center py-12 text-landing-text-secondary">
                <p className="text-sm">No tasks scheduled for today</p>
                <p className="text-xs mt-1 text-landing-text-tertiary">Enjoy your free time or add tasks in the planner</p>
                <Button
                  variant="secondary"
                  size="xs"
                  onClick={onClose}
                  className="mt-4 min-h-[36px] sm:min-h-0"
                >
                  Back to Planner
                </Button>
              </div>
            )
          ) : (
            <div className="space-y-6">
              {/* Pending Tasks */}
              {pendingTasks.length > 0 && (
                <div>
                  <h3 className="text-xs uppercase tracking-wider text-gray-500 mb-3 font-medium">
                    To Do ({pendingTasks.length})
                  </h3>
                  <div className="space-y-2">
                    {pendingTasks.map((task) => {
                      const isFocused = timerState.focusedTaskId === task.id
                      return (
                        <div
                          key={task.id}
                          className={`flex items-center gap-3 p-3 sm:p-4 rounded-lg border transition-colors ${
                            isFocused
                              ? 'bg-gray-100 dark:bg-gray-900 border-black dark:border-white'
                              : 'bg-gray-50 dark:bg-gray-950 border-gray-200 dark:border-gray-800 hover:bg-gray-100 dark:hover:bg-gray-900'
                          }`}
                        >
                          <Checkbox
                            checked={false}
                            onCheckedChange={async () => {
                              const result = await onToggle(task.id)
                              const failed = Boolean(
                                result && typeof result === 'object' && 'error' in result && result.error
                              )
                              if (failed) return
                              setRetainedPinnedTask((prev) =>
                                prev && prev.id === task.id ? { ...prev, completed: true } : prev
                              )
                              if (isFocused) {
                                const remainingPending = sortTasksByPriority(
                                  pendingTasks.filter((t) => t.id !== task.id)
                                )
                                const nextTask = remainingPending[0] || null
                                setTimerState((prev) => ({
                                  ...prev,
                                  focusedTaskId: nextTask ? nextTask.id : null,
                                }))
                                setStatusAnnouncement(
                                  nextTask
                                    ? `Completed "${task.title}". Focusing next on "${nextTask.title}".`
                                    : `Completed "${task.title}". All tasks complete.`
                                )
                              }
                            }}
                            aria-label={`Mark "${task.title}" as complete`}
                          />
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2">
                              {task.priority && (
                                <span
                                  aria-label={`Priority: ${task.priority}`}
                                  title={`Priority: ${task.priority}`}
                                  className={`text-xs font-bold px-1.5 py-0.5 rounded flex-shrink-0 ${
                                    task.priority === 'high'
                                      ? 'bg-black dark:bg-white text-white dark:text-black'
                                      : task.priority === 'medium'
                                      ? 'bg-gray-600 dark:bg-gray-400 text-white dark:text-black'
                                      : 'bg-gray-300 dark:bg-gray-700 text-gray-700 dark:text-gray-300'
                                  }`}
                                >
                                  {task.priority === 'high'
                                    ? '!!!'
                                    : task.priority === 'medium'
                                    ? '!!'
                                    : '!'}
                                </span>
                              )}
                              <span className="font-medium break-words min-w-0">{task.title}</span>
                            </div>
                            {task.description && (
                              <p className="text-xs text-gray-500 mt-1 break-words">
                                {task.description}
                              </p>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setTimerState((prev) =>
                                selectFocusTask(prev, isFocused ? null : task.id)
                              )
                              setStatusAnnouncement(
                                isFocused
                                  ? `Cleared focus task "${task.title}".`
                                  : `Now focusing on "${task.title}".`
                              )
                            }}
                            aria-pressed={isFocused}
                            aria-label={
                              isFocused
                                ? `Clear focus task ${task.title}`
                                : `Focus on ${task.title}`
                            }
                            className={`min-h-[36px] px-3 py-1.5 text-xs rounded border transition-colors flex-shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white ${
                              isFocused
                                ? 'bg-black dark:bg-white text-white dark:text-black border-black dark:border-white'
                                : 'border-gray-300 dark:border-gray-700 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-800'
                            }`}
                          >
                            {isFocused ? 'Focusing' : 'Focus'}
                          </button>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}

              {/* Completed Tasks */}
              {completedTasks.length > 0 && (
                <div>
                  <h3 className="text-xs uppercase tracking-wider text-gray-500 mb-3 font-medium">
                    Completed ({completedTasks.length})
                  </h3>
                  <div className="space-y-2">
                    {completedTasks.map((task) => (
                      <div
                        key={task.id}
                        className="flex items-center gap-3 p-3 sm:p-4 rounded-lg bg-gray-50 dark:bg-gray-950 border border-gray-200 dark:border-gray-800"
                      >
                        <Checkbox
                          checked={true}
                          onCheckedChange={async () => {
                            const result = await onToggle(task.id)
                            const failed = Boolean(
                              result && typeof result === 'object' && 'error' in result && result.error
                            )
                            if (failed) return
                            setRetainedPinnedTask((prev) =>
                              prev && prev.id === task.id ? { ...prev, completed: false } : prev
                            )
                          }}
                          aria-label={`Mark "${task.title}" as incomplete`}
                        />
                        <span className="flex-1 min-w-0 line-through text-gray-500 break-words">
                          {task.title}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </Card>
      </div>
    </motion.div>
  )
}
