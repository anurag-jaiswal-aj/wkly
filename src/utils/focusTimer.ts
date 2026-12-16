import { format } from 'date-fns'
import { Task } from '@/types'

export type TimerMode = 'work' | 'break'
export type TimerStatus = 'idle' | 'running' | 'paused'

export interface FocusDurations {
  workSeconds: number
  breakSeconds: number
}

export const DEFAULT_FOCUS_DURATIONS: FocusDurations = {
  workSeconds: 25 * 60,
  breakSeconds: 5 * 60,
}

export interface FocusTimerState {
  mode: TimerMode
  status: TimerStatus
  remainingMs: number
  deadlineMs: number | null
  pomodoroCount: number
  focusedTaskId: string | null
  sessionDate: string
  activeRunStartedAtMs?: number | null
  accumulatedElapsedMs?: number
}

export interface TickResult {
  state: FocusTimerState
  completedMode: TimerMode | null
  completedDurationSeconds?: number
}

export function getModeDurationMs(
  mode: TimerMode,
  durations: FocusDurations = DEFAULT_FOCUS_DURATIONS
): number {
  return (mode === 'work' ? durations.workSeconds : durations.breakSeconds) * 1000
}

export function createInitialFocusState(
  nowMs: number = Date.now(),
  durations: FocusDurations = DEFAULT_FOCUS_DURATIONS
): FocusTimerState {
  return {
    mode: 'work',
    status: 'idle',
    remainingMs: getModeDurationMs('work', durations),
    deadlineMs: null,
    pomodoroCount: 0,
    focusedTaskId: null,
    sessionDate: format(new Date(nowMs), 'yyyy-MM-dd'),
    activeRunStartedAtMs: null,
    accumulatedElapsedMs: 0,
  }
}

/**
 * Starts or resumes the timer using an explicit deadline timestamp.
 * Repeated calls while already running are no-ops to prevent duplicate loops.
 */
export function startFocusTimer(
  state: FocusTimerState,
  nowMs: number,
  durations: FocusDurations = DEFAULT_FOCUS_DURATIONS
): FocusTimerState {
  if (state.status === 'running') {
    return state
  }
  const safeRemaining =
    state.remainingMs > 0 ? state.remainingMs : getModeDurationMs(state.mode, durations)
  return {
    ...state,
    status: 'running',
    remainingMs: safeRemaining,
    deadlineMs: nowMs + safeRemaining,
    activeRunStartedAtMs: nowMs,
    accumulatedElapsedMs: state.accumulatedElapsedMs ?? 0,
  }
}

/**
 * Pauses a running timer and freezes exact remaining milliseconds.
 */
export function pauseFocusTimer(state: FocusTimerState, nowMs: number): FocusTimerState {
  if (state.status !== 'running' || state.deadlineMs === null) {
    return state
  }
  const remainingMs = Math.max(0, state.deadlineMs - nowMs)
  const runElapsedMs =
    typeof state.activeRunStartedAtMs === 'number'
      ? Math.max(0, nowMs - state.activeRunStartedAtMs)
      : 0
  return {
    ...state,
    status: 'paused',
    remainingMs,
    deadlineMs: null,
    activeRunStartedAtMs: null,
    accumulatedElapsedMs: (state.accumulatedElapsedMs ?? 0) + runElapsedMs,
  }
}

/**
 * Resets the current phase to its full configured duration without counting a pomodoro.
 */
export function resetFocusTimer(
  state: FocusTimerState,
  durations: FocusDurations = DEFAULT_FOCUS_DURATIONS
): FocusTimerState {
  return {
    ...state,
    status: 'idle',
    remainingMs: getModeDurationMs(state.mode, durations),
    deadlineMs: null,
    activeRunStartedAtMs: null,
    accumulatedElapsedMs: 0,
  }
}

/**
 * Skips/cancels the current phase and switches to the opposite mode
 * WITHOUT incrementing pomodoroCount (incomplete work is not counted as completed).
 */
export function skipFocusPhase(
  state: FocusTimerState,
  durations: FocusDurations = DEFAULT_FOCUS_DURATIONS
): FocusTimerState {
  const nextMode: TimerMode = state.mode === 'work' ? 'break' : 'work'
  return {
    ...state,
    mode: nextMode,
    status: 'idle',
    remainingMs: getModeDurationMs(nextMode, durations),
    deadlineMs: null,
    activeRunStartedAtMs: null,
    accumulatedElapsedMs: 0,
  }
}

/**
 * Computes total active elapsed milliseconds for the current session using wall-clock timestamps.
 */
export function getActiveElapsedMs(state: FocusTimerState, nowMs: number): number {
  const base = state.accumulatedElapsedMs ?? 0
  if (state.status === 'running' && typeof state.activeRunStartedAtMs === 'number') {
    return base + Math.max(0, nowMs - state.activeRunStartedAtMs)
  }
  return base
}

/**
 * Finishes an active/paused work session early and returns the actual elapsed seconds to log
 * (or null if < 1 second elapsed or not in work mode), without incrementing pomodoroCount.
 */
export function finishFocusSession(
  state: FocusTimerState,
  nowMs: number,
  durations: FocusDurations = DEFAULT_FOCUS_DURATIONS
): { state: FocusTimerState; recordedDurationSeconds: number | null } {
  const elapsedMs = getActiveElapsedMs(state, nowMs)
  const recordedDurationSeconds =
    state.mode === 'work' && elapsedMs >= 1000 ? Math.max(1, Math.round(elapsedMs / 1000)) : null

  return {
    state: {
      ...state,
      mode: 'work',
      status: 'idle',
      remainingMs: getModeDurationMs('work', durations),
      deadlineMs: null,
      activeRunStartedAtMs: null,
      accumulatedElapsedMs: 0,
    },
    recordedDurationSeconds,
  }
}

/**
 * Advances a running timer to `nowMs`. Computes remaining time from `deadlineMs`
 * so background-tab throttling never causes timer drift.
 * Completes at most once per phase.
 */
export function tickFocusTimer(
  state: FocusTimerState,
  nowMs: number,
  durations: FocusDurations = DEFAULT_FOCUS_DURATIONS
): TickResult {
  const currentDate = format(new Date(nowMs), 'yyyy-MM-dd')
  const rolledOver = state.sessionDate !== currentDate
  const basePomodoroCount = rolledOver ? 0 : state.pomodoroCount

  if (state.status !== 'running' || state.deadlineMs === null) {
    if (!rolledOver) return { state, completedMode: null }
    return {
      state: {
        ...state,
        sessionDate: currentDate,
        pomodoroCount: 0,
      },
      completedMode: null,
    }
  }

  const remainingMs = Math.max(0, state.deadlineMs - nowMs)
  if (remainingMs > 0) {
    if (remainingMs === state.remainingMs && !rolledOver) {
      return { state, completedMode: null }
    }
    return {
      state: {
        ...state,
        remainingMs,
        sessionDate: currentDate,
        pomodoroCount: basePomodoroCount,
      },
      completedMode: null,
    }
  }

  // Deadline reached: complete phase atomically and switch to next mode in idle state
  const completedMode = state.mode
  const nextMode: TimerMode = completedMode === 'work' ? 'break' : 'work'
  const nextPomodoroCount =
    completedMode === 'work' ? basePomodoroCount + 1 : basePomodoroCount
  const runElapsedAtDeadlineMs =
    typeof state.activeRunStartedAtMs === 'number'
      ? Math.max(0, state.deadlineMs - state.activeRunStartedAtMs)
      : getModeDurationMs(completedMode, durations)
  const totalElapsedMs = (state.accumulatedElapsedMs ?? 0) + runElapsedAtDeadlineMs
  const completedDurationSeconds = Math.max(1, Math.round(totalElapsedMs / 1000))

  return {
    state: {
      ...state,
      mode: nextMode,
      status: 'idle',
      remainingMs: getModeDurationMs(nextMode, durations),
      deadlineMs: null,
      pomodoroCount: nextPomodoroCount,
      sessionDate: currentDate,
      activeRunStartedAtMs: null,
      accumulatedElapsedMs: 0,
    },
    completedMode,
    completedDurationSeconds,
  }
}

export function selectFocusTask(
  state: FocusTimerState,
  taskId: string | null
): FocusTimerState {
  if (state.focusedTaskId === taskId) return state
  return {
    ...state,
    focusedTaskId: taskId,
  }
}

export function reconcileFocusTask(
  state: FocusTimerState,
  tasks: Pick<Task, 'id'>[]
): FocusTimerState {
  if (!state.focusedTaskId) return state
  const exists = tasks.some((t) => t.id === state.focusedTaskId)
  return exists ? state : { ...state, focusedTaskId: null }
}

/**
 * Converts remaining milliseconds into whole seconds (clamped >= 0, ceiling so 00:00
 * only appears when remainingMs === 0).
 */
export function getDisplaySeconds(remainingMs: number): number {
  if (remainingMs <= 0) return 0
  return Math.ceil(remainingMs / 1000)
}

export function formatFocusClock(remainingMs: number): string {
  const totalSeconds = getDisplaySeconds(remainingMs)
  const mins = Math.floor(totalSeconds / 60)
  const secs = totalSeconds % 60
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`
}

export function getFocusProgressPercent(
  state: FocusTimerState,
  durations: FocusDurations = DEFAULT_FOCUS_DURATIONS
): number {
  const totalMs = getModeDurationMs(state.mode, durations)
  if (totalMs <= 0) return 0
  const elapsed = Math.max(0, Math.min(totalMs, totalMs - state.remainingMs))
  return Math.round((elapsed / totalMs) * 100)
}

export function getFocusStorageKey(userId?: string | null): string {
  return userId ? `wkly_focus_state_${userId}` : 'wkly_focus_state_anon'
}

export interface FocusSessionRecord {
  id: string
  date: string
  durationSeconds: number
  taskId: string | null
  completedAtMs: number
}

export function getFocusHistoryStorageKey(userId?: string | null): string {
  return userId ? `wkly_focus_history_${userId}` : 'wkly_focus_history_anon'
}

export function loadFocusHistory(
  storage: Pick<Storage, 'getItem'> | null | undefined,
  key: string
): FocusSessionRecord[] {
  if (!storage) return []
  try {
    const raw = storage.getItem(key)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter(
      (item): item is FocusSessionRecord =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof item.id === 'string' &&
        typeof item.date === 'string' &&
        typeof item.durationSeconds === 'number' &&
        item.durationSeconds > 0 &&
        typeof item.completedAtMs === 'number'
    )
  } catch {
    return []
  }
}

/**
 * Appends a completed work session to localStorage history, deduplicating by `id`
 * so repeated completion ticks or reloads never double-count.
 */
export function recordCompletedFocusSession(
  storage: (Pick<Storage, 'getItem' | 'setItem'>) | null | undefined,
  key: string,
  record: FocusSessionRecord
): FocusSessionRecord[] {
  const existing = loadFocusHistory(storage, key)
  if (existing.some((r) => r.id === record.id)) {
    return existing
  }
  const next = [...existing, record]
  if (storage) {
    try {
      storage.setItem(key, JSON.stringify(next))
    } catch {
      // Ignore storage quota errors gracefully
    }
  }
  return next
}

export interface FocusHistorySummary {
  totalFocusedSecondsToday: number
  sessionCountToday: number
  focusedSecondsByTask: Record<string, number>
  estimatedMinutesForFocusedTasks: number
  actualMinutesForFocusedTasks: number
}

/**
 * Summarizes today's recorded focus sessions and compares actual focused time
 * against M120 task duration estimates for tasks with both estimates and focus time.
 */
export function summarizeFocusHistory(
  records: FocusSessionRecord[],
  todayStr: string,
  estimates: Record<string, number> = {}
): FocusHistorySummary {
  let totalFocusedSecondsToday = 0
  let sessionCountToday = 0
  const focusedSecondsByTask: Record<string, number> = {}

  for (const record of records) {
    if (record.date !== todayStr || record.durationSeconds <= 0) continue
    totalFocusedSecondsToday += record.durationSeconds
    sessionCountToday += 1
    if (record.taskId) {
      focusedSecondsByTask[record.taskId] =
        (focusedSecondsByTask[record.taskId] ?? 0) + record.durationSeconds
    }
  }

  let estimatedMinutesForFocusedTasks = 0
  let actualSecondsForEstimatedTasks = 0
  for (const [taskId, seconds] of Object.entries(focusedSecondsByTask)) {
    const est = estimates[taskId]
    if (typeof est === 'number' && est > 0) {
      estimatedMinutesForFocusedTasks += est
      actualSecondsForEstimatedTasks += seconds
    }
  }

  return {
    totalFocusedSecondsToday,
    sessionCountToday,
    focusedSecondsByTask,
    estimatedMinutesForFocusedTasks,
    actualMinutesForFocusedTasks: Math.round(actualSecondsForEstimatedTasks / 60),
  }
}

export function saveFocusState(
  storage: Pick<Storage, 'setItem'> | null | undefined,
  key: string,
  state: FocusTimerState
): boolean {
  if (!storage) return false
  try {
    storage.setItem(key, JSON.stringify(state))
    return true
  } catch {
    return false
  }
}

export function loadFocusState(
  storage: Pick<Storage, 'getItem'> | null | undefined,
  key: string,
  nowMs: number = Date.now(),
  durations: FocusDurations = DEFAULT_FOCUS_DURATIONS
): { state: FocusTimerState; completedMode: TimerMode | null } {
  const fallback = createInitialFocusState(nowMs, durations)
  if (!storage) return { state: fallback, completedMode: null }

  try {
    const raw = storage.getItem(key)
    if (!raw) return { state: fallback, completedMode: null }
    const parsed = JSON.parse(raw) as Partial<FocusTimerState>
    if (!parsed || typeof parsed !== 'object') {
      return { state: fallback, completedMode: null }
    }

    const today = format(new Date(nowMs), 'yyyy-MM-dd')
    const focusedTaskId = typeof parsed.focusedTaskId === 'string' ? parsed.focusedTaskId : null
    if (parsed.sessionDate !== today) {
      const stillRunning =
        parsed.status === 'running' &&
        typeof parsed.deadlineMs === 'number' &&
        parsed.deadlineMs > nowMs
      if (stillRunning) {
        const mode: TimerMode = parsed.mode === 'break' ? 'break' : 'work'
        const maxMs = getModeDurationMs(mode, durations)
        const hydrated: FocusTimerState = {
          mode,
          status: 'running',
          remainingMs: Math.min(Math.max(0, parsed.deadlineMs! - nowMs), maxMs),
          deadlineMs: parsed.deadlineMs!,
          pomodoroCount: 0,
          focusedTaskId,
          sessionDate: today,
          activeRunStartedAtMs:
            typeof parsed.activeRunStartedAtMs === 'number' ? parsed.activeRunStartedAtMs : null,
          accumulatedElapsedMs:
            typeof parsed.accumulatedElapsedMs === 'number' && parsed.accumulatedElapsedMs >= 0
              ? parsed.accumulatedElapsedMs
              : 0,
        }
        return tickFocusTimer(hydrated, nowMs, durations)
      }
      const expiredWork =
        parsed.status === 'running' &&
        parsed.mode === 'work' &&
        typeof parsed.deadlineMs === 'number' &&
        parsed.deadlineMs <= nowMs
      return {
        state: { ...fallback, focusedTaskId },
        completedMode: expiredWork ? 'work' : null,
      }
    }

    const mode: TimerMode = parsed.mode === 'break' ? 'break' : 'work'
    const status: TimerStatus =
      parsed.status === 'running' || parsed.status === 'paused' ? parsed.status : 'idle'
    const maxMs = getModeDurationMs(mode, durations)
    const remainingMs =
      typeof parsed.remainingMs === 'number' && parsed.remainingMs >= 0
        ? Math.min(parsed.remainingMs, maxMs)
        : maxMs
    const deadlineMs =
      status === 'running' && typeof parsed.deadlineMs === 'number' ? parsed.deadlineMs : null
    const pomodoroCount =
      typeof parsed.pomodoroCount === 'number' && parsed.pomodoroCount >= 0
        ? parsed.pomodoroCount
        : 0

    const hydrated: FocusTimerState = {
      mode,
      status: status === 'running' && deadlineMs === null ? 'paused' : status,
      remainingMs,
      deadlineMs,
      pomodoroCount,
      focusedTaskId,
      sessionDate: today,
      activeRunStartedAtMs:
        status === 'running' && typeof parsed.activeRunStartedAtMs === 'number'
          ? parsed.activeRunStartedAtMs
          : null,
      accumulatedElapsedMs:
        typeof parsed.accumulatedElapsedMs === 'number' && parsed.accumulatedElapsedMs >= 0
          ? parsed.accumulatedElapsedMs
          : 0,
    }

    if (hydrated.status === 'running') {
      return tickFocusTimer(hydrated, nowMs, durations)
    }
    return { state: hydrated, completedMode: null }
  } catch {
    return { state: fallback, completedMode: null }
  }
}
