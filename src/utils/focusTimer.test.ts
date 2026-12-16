import {
  createInitialFocusState,
  startFocusTimer,
  pauseFocusTimer,
  resetFocusTimer,
  skipFocusPhase,
  tickFocusTimer,
  selectFocusTask,
  reconcileFocusTask,
  getDisplaySeconds,
  formatFocusClock,
  getFocusProgressPercent,
  getFocusStorageKey,
  getFocusHistoryStorageKey,
  loadFocusHistory,
  recordCompletedFocusSession,
  saveFocusState,
  loadFocusState,
  getActiveElapsedMs,
  finishFocusSession,
  summarizeFocusHistory,
  FocusDurations,
  type FocusTimerState,
} from './focusTimer'

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`)
  }
}

function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) {
    throw new Error(`Assertion failed: ${message} (expected ${String(expected)}, got ${String(actual)})`)
  }
}

console.log('=== Focus Mode Deadline Timer & Session Unit Tests ===')

const durations: FocusDurations = { workSeconds: 1500, breakSeconds: 300 }
const t0 = new Date(2026, 11, 5, 10, 0, 0, 0).getTime()

// 1. Start sets running state and exact deadline
let state = createInitialFocusState(t0, durations)
assertEqual(state.status, 'idle', 'Initial status is idle')
assertEqual(formatFocusClock(state.remainingMs), '25:00', 'Initial clock 25:00')
state = startFocusTimer(state, t0, durations)
assertEqual(state.status, 'running', 'Status is running')
assertEqual(state.deadlineMs, t0 + 1_500_000, 'Deadline is t0 + 25m')
console.log('[PASS] 1. Start sets running state and exact deadline')

// 2. Repeated start while running is a no-op
const repeated = startFocusTimer(state, t0 + 5000, durations)
assertEqual(repeated.deadlineMs, state.deadlineMs, 'Repeated start preserves original deadline')
console.log('[PASS] 2. Repeated start prevention')

// 3. Background-time advancement (tab throttled for 10 minutes) computes exact remaining time
const tick10m = tickFocusTimer(state, t0 + 600_000, durations)
assertEqual(tick10m.completedMode, null, 'Not yet completed at 10m')
assertEqual(tick10m.state.remainingMs, 900_000, '15m remaining after 10m background jump')
assertEqual(formatFocusClock(tick10m.state.remainingMs), '15:00', 'Clock displays 15:00')
assertEqual(getFocusProgressPercent(tick10m.state, durations), 40, 'Progress is 40%')
console.log('[PASS] 3. Background-time advancement preserves exact wall-clock remaining time')

// 4. Pause and Resume preserve exact remaining duration
const paused = pauseFocusTimer(tick10m.state, t0 + 605_000)
assertEqual(paused.status, 'paused', 'Paused status')
assertEqual(paused.remainingMs, 895_000, 'Remaining frozen at 895s')
assertEqual(paused.deadlineMs, null, 'Deadline cleared on pause')
const resumed = startFocusTimer(paused, t0 + 700_000, durations)
assertEqual(resumed.status, 'running', 'Resumed status')
assertEqual(resumed.deadlineMs, t0 + 700_000 + 895_000, 'New deadline reflects paused remainingMs')
console.log('[PASS] 4. Pause & Resume preserve remaining duration')

// 5. Reset returns to full duration without counting a pomodoro
const afterReset = resetFocusTimer(resumed, durations)
assertEqual(afterReset.status, 'idle', 'Reset returns to idle')
assertEqual(afterReset.remainingMs, 1_500_000, 'Reset restores 25m')
assertEqual(afterReset.pomodoroCount, 0, 'Reset does not increment pomodoroCount')
console.log('[PASS] 5. Reset restores phase duration without counting pomodoro')

// 6. Skip / Cancel work phase switches to break WITHOUT incrementing pomodoroCount
const skippedToBreak = skipFocusPhase(afterReset, durations)
assertEqual(skippedToBreak.mode, 'break', 'Skip switches work -> break')
assertEqual(skippedToBreak.remainingMs, 300_000, 'Break duration is 5m')
assertEqual(skippedToBreak.pomodoroCount, 0, 'Skipping incomplete work session does not increment pomodoroCount')
const backToWork = skipFocusPhase(skippedToBreak, durations)
assertEqual(backToWork.mode, 'work', 'Skip switches break -> work')
console.log('[PASS] 6. Skipped/cancelled work sessions are not counted as completed pomodoros')

// 7. Completion at exact deadline & duplicate completion prevention
const runningWork = startFocusTimer(backToWork, t0, durations)
const completed = tickFocusTimer(runningWork, t0 + 1_600_000, durations) // 100s past deadline
assertEqual(completed.completedMode, 'work', 'Completed mode is work')
assertEqual(completed.state.mode, 'break', 'Transitions to break')
assertEqual(completed.state.status, 'idle', 'Stops in idle after completion')
assertEqual(completed.state.pomodoroCount, 1, 'pomodoroCount increments to 1')
assertEqual(completed.state.remainingMs, 300_000, 'Next phase initialized to 5m')

const duplicateTick = tickFocusTimer(completed.state, t0 + 1_601_000, durations)
assertEqual(duplicateTick.completedMode, null, 'Duplicate tick does not re-complete')
assertEqual(duplicateTick.state.pomodoroCount, 1, 'pomodoroCount remains 1')
console.log('[PASS] 7. Completion at deadline & duplicate completion prevention')

// 8. Break completion does not increment pomodoroCount
const runningBreak = startFocusTimer(completed.state, t0 + 1_700_000, durations)
const breakDone = tickFocusTimer(runningBreak, t0 + 2_000_000, durations)
assertEqual(breakDone.completedMode, 'break', 'Completed mode is break')
assertEqual(breakDone.state.mode, 'work', 'Transitions back to work')
assertEqual(breakDone.state.pomodoroCount, 1, 'Break completion does not increment pomodoroCount')
console.log('[PASS] 8. Break completion transitions to work without incrementing pomodoroCount')

// 9. Task association & reconciliation on deletion
let withTask = selectFocusTask(breakDone.state, 'task-42')
assertEqual(withTask.focusedTaskId, 'task-42', 'Task associated')
withTask = reconcileFocusTask(withTask, [{ id: 'task-42' }, { id: 'task-99' }])
assertEqual(withTask.focusedTaskId, 'task-42', 'Existing task preserved')
withTask = reconcileFocusTask(withTask, [{ id: 'task-99' }])
assertEqual(withTask.focusedTaskId, null, 'Deleted task cleared cleanly')
console.log('[PASS] 9. Task association & deleted-task reconciliation')

// 10. Persistence success & running-session reconciliation across reopen
const memMap = new Map<string, string>()
const memStorage = {
  getItem: (k: string) => memMap.get(k) ?? null,
  setItem: (k: string, v: string) => {
    memMap.set(k, v)
  },
}
const activeSession = startFocusTimer(selectFocusTask(withTask, 'task-99'), t0 + 2_100_000, durations)
assert(saveFocusState(memStorage, 'k1', activeSession), 'saveFocusState succeeds')
const loadedMid = loadFocusState(memStorage, 'k1', t0 + 2_400_000, durations)
assertEqual(loadedMid.state.status, 'running', 'Running state restored across reopen')
assertEqual(loadedMid.state.remainingMs, 1_200_000, 'Remaining time reconciled against wall clock')
assertEqual(loadedMid.state.focusedTaskId, 'task-99', 'Focused task restored')

// Next day resets pomodoroCount to 0
const nextDay = new Date(2026, 11, 6, 9, 0, 0, 0).getTime()
const loadedNextDay = loadFocusState(memStorage, 'k1', nextDay, durations)
assertEqual(loadedNextDay.state.pomodoroCount, 0, 'New day resets pomodoroCount')
console.log('[PASS] 10. Persistence across reopen and new-day count reset')

// 11. Persistence failure recovery (throwing Storage)
const brokenStorage = {
  getItem: () => {
    throw new Error('QuotaExceeded')
  },
  setItem: () => {
    throw new Error('QuotaExceeded')
  },
}
assertEqual(saveFocusState(brokenStorage, 'k1', activeSession), false, 'Throwing setItem returns false safely')
const fallbackLoad = loadFocusState(brokenStorage, 'k1', t0, durations)
assertEqual(fallbackLoad.state.status, 'idle', 'Throwing getItem falls back to clean initial state')
console.log('[PASS] 11. Storage failure degrades gracefully without throwing')

// 12. Midnight-crossing expired work session is detected on loadFocusState
const lateNightMs = new Date('2026-12-07T23:50:00').getTime()
const midnightRunning = startFocusTimer(createInitialFocusState(lateNightMs, durations), lateNightMs)
const midnightStorageMap = new Map<string, string>()
const midnightStorage = {
  getItem: (k: string) => midnightStorageMap.get(k) ?? null,
  setItem: (k: string, v: string) => {
    midnightStorageMap.set(k, v)
  },
}
saveFocusState(midnightStorage, 'k-midnight', midnightRunning)
const nextDayMs = new Date('2026-12-08T00:15:00').getTime()
const midnightLoaded = loadFocusState(midnightStorage, 'k-midnight', nextDayMs, durations)
assertEqual(midnightLoaded.completedMode, 'work', 'Expired midnight-crossing work session must report completedMode=work')
assertEqual(midnightLoaded.state.pomodoroCount, 0, 'New day resets pomodoroCount to 0')
console.log('[PASS] 12. Midnight-crossing expired work session is detected on loadFocusState')

// 13. Midnight-crossing still-running work session continues across midnight
const lateNightStillRunning = startFocusTimer(
  { ...createInitialFocusState(lateNightMs, durations), pomodoroCount: 3, focusedTaskId: 'task-midnight' },
  lateNightMs
)
saveFocusState(midnightStorage, 'k-midnight-active', lateNightStillRunning)
const justAfterMidnightMs = new Date('2026-12-08T00:05:00').getTime()
const midnightActiveLoaded = loadFocusState(midnightStorage, 'k-midnight-active', justAfterMidnightMs, durations)
assertEqual(midnightActiveLoaded.completedMode, null, 'Active midnight-crossing session is not completed early')
assertEqual(midnightActiveLoaded.state.status, 'running', 'Active midnight-crossing session remains running')
assertEqual(midnightActiveLoaded.state.remainingMs, 10 * 60_000, 'Active midnight-crossing session preserves remaining time')
assertEqual(midnightActiveLoaded.state.pomodoroCount, 0, 'New day resets pomodoroCount to 0')
assertEqual(midnightActiveLoaded.state.focusedTaskId, 'task-midnight', 'Active midnight-crossing session preserves focusedTaskId')
console.log('[PASS] 13. Midnight-crossing active work session continues with reconciled remaining time')

// 14. Session history deduplication, malformed JSON & quota handling
const historyMap = new Map<string, string>()
const historyStorage = {
  getItem: (k: string) => historyMap.get(k) ?? null,
  setItem: (k: string, v: string) => {
    historyMap.set(k, v)
  },
}
const hKey = getFocusHistoryStorageKey('user-1')
const rec1 = { id: 'sess-1', completedAtMs: Date.now(), date: '2026-12-08', durationSeconds: 1500, taskId: 't1' }
assertEqual(recordCompletedFocusSession(historyStorage, hKey, rec1).length, 1, 'Records first session')
assertEqual(recordCompletedFocusSession(historyStorage, hKey, rec1).length, 1, 'Duplicate session id is idempotent')
assertEqual(loadFocusHistory(historyStorage, hKey).length, 1, 'History deduplicates by session id')
historyStorage.setItem(hKey, 'not-json')
assertEqual(loadFocusHistory(historyStorage, hKey).length, 0, 'Corrupted history JSON returns empty array')
assertEqual(recordCompletedFocusSession(brokenStorage, hKey, rec1).length, 1, 'Throwing storage returns in-memory array without throwing')
console.log('[PASS] 14. Session history deduplication and resilience')

// 15. User-scoped storage key isolation
assert(getFocusStorageKey('user-a') !== getFocusStorageKey('user-b'), 'Focus state keys are user-scoped')
assert(getFocusStorageKey(null) !== getFocusStorageKey('user-a'), 'Anon key is isolated from user key')
assert(getFocusHistoryStorageKey('user-a') !== getFocusHistoryStorageKey('user-b'), 'Focus history keys are user-scoped')
assert(getFocusHistoryStorageKey(undefined) !== getFocusHistoryStorageKey('user-a'), 'Anon history key is isolated from user key')
console.log('[PASS] 15. User-scoped storage key isolation')

// 16. loadFocusState corruption & invariant sanitization
const edgeMap = new Map<string, string>()
const edgeStorage = {
  getItem: (k: string) => edgeMap.get(k) ?? null,
  setItem: (k: string, v: string) => {
    edgeMap.set(k, v)
  },
}
edgeStorage.setItem('corrupt', '{bad json')
assertEqual(loadFocusState(edgeStorage, 'corrupt', t0, durations).state.status, 'idle', 'Corrupted JSON falls back to idle')
edgeStorage.setItem('no-deadline', JSON.stringify({
  mode: 'work',
  status: 'running',
  remainingMs: 99999999,
  deadlineMs: null,
  pomodoroCount: -5,
  focusedTaskId: null,
  sessionDate: '2026-12-08',
}))
const sanitized = loadFocusState(edgeStorage, 'no-deadline', new Date('2026-12-08T12:00:00').getTime(), durations)
assertEqual(sanitized.state.status, 'paused', 'Running without deadlineMs degrades to paused')
assertEqual(sanitized.state.remainingMs, 25 * 60_000, 'remainingMs is clamped to mode max')
assertEqual(sanitized.state.pomodoroCount, 0, 'Negative pomodoroCount is clamped to 0')
console.log('[PASS] 16. loadFocusState corruption and invariant sanitization')

// 17. Sub-second ceiling display formatting
assertEqual(getDisplaySeconds(1), 1, '1ms displays as 1s')
assertEqual(formatFocusClock(1), '00:01', '1ms formats as 00:01')
assertEqual(getDisplaySeconds(0), 0, '0ms displays as 0s')
assertEqual(formatFocusClock(0), '00:00', '0ms formats as 00:00')
assertEqual(getDisplaySeconds(-500), 0, 'Negative ms clamps to 0s')
console.log('[PASS] 17. Sub-second ceiling display formatting')

// 18. Running timer crossing midnight rolls over sessionDate and resets pomodoroCount
const preMidnightSession: FocusTimerState = {
  ...startFocusTimer(createInitialFocusState(lateNightMs, durations), lateNightMs),
  pomodoroCount: 4,
}
const afterMidnightRunningTick = tickFocusTimer(preMidnightSession, justAfterMidnightMs, durations)
assertEqual(afterMidnightRunningTick.completedMode, null, 'Running session not completed at 00:05')
assertEqual(afterMidnightRunningTick.state.sessionDate, '2026-12-08', 'tickFocusTimer rolls sessionDate across midnight')
assertEqual(afterMidnightRunningTick.state.pomodoroCount, 0, 'tickFocusTimer resets previous day pomodoroCount after midnight')

const afterMidnightCompleteTick = tickFocusTimer(preMidnightSession, nextDayMs, durations)
assertEqual(afterMidnightCompleteTick.completedMode, 'work', 'Completing after midnight triggers work completion')
assertEqual(afterMidnightCompleteTick.state.pomodoroCount, 1, 'New day work completion starts count at 1')
assertEqual(afterMidnightCompleteTick.state.sessionDate, '2026-12-08', 'sessionDate updated to new day')
console.log('[PASS] 18. Midnight rollover inside tickFocusTimer resets count safely')

// 19. Timestamp-based active elapsed tracking across start/pause/resume and finishFocusSession
const m121StartMs = new Date('2026-12-07T09:00:00Z').getTime()
let tracked = startFocusTimer(createInitialFocusState(m121StartMs, durations), m121StartMs, durations)
assertEqual(getActiveElapsedMs(tracked, m121StartMs + 12_000), 12_000, '12s elapsed while running')
tracked = pauseFocusTimer(tracked, m121StartMs + 12_000)
assertEqual(getActiveElapsedMs(tracked, m121StartMs + 60_000), 12_000, 'Paused time does not accumulate')
tracked = startFocusTimer(tracked, m121StartMs + 60_000, durations)
assertEqual(getActiveElapsedMs(tracked, m121StartMs + 75_000), 27_000, 'Resumed run adds to accumulated elapsed')

const finished = finishFocusSession(tracked, m121StartMs + 75_000, durations)
assertEqual(finished.recordedDurationSeconds, 27, 'finishFocusSession logs 27 actual seconds')
assertEqual(finished.state.status, 'idle', 'finishFocusSession resets timer to idle')
assertEqual(finished.state.pomodoroCount, 0, 'finishFocusSession does not increment pomodoroCount')
assertEqual(getActiveElapsedMs(finished.state, m121StartMs + 80_000), 0, 'Elapsed resets to 0 after finish')
console.log('[PASS] 19. Timestamp-based elapsed tracking & finishFocusSession')

// 20. finishFocusSession ignores < 1s and break mode; reset/skip discard elapsed time
const tooShort = startFocusTimer(createInitialFocusState(m121StartMs, durations), m121StartMs, durations)
assertEqual(finishFocusSession(tooShort, m121StartMs + 500, durations).recordedDurationSeconds, null, '< 1s not logged')
const resetDiscarded = resetFocusTimer(tracked, durations)
assertEqual(getActiveElapsedMs(resetDiscarded, m121StartMs + 80_000), 0, 'resetFocusTimer discards elapsed time')
const breakState = skipFocusPhase(tracked, durations)
assertEqual(breakState.mode, 'break', 'skipFocusPhase switches to break')
assertEqual(getActiveElapsedMs(breakState, m121StartMs + 80_000), 0, 'skipFocusPhase discards elapsed time')
console.log('[PASS] 20. Sub-second guard and reset/skip discard')

// 21. summarizeFocusHistory aggregates today totals and Estimate vs Actual
const summary = summarizeFocusHistory(
  [
    { id: 's1', date: '2026-12-07', durationSeconds: 900, taskId: 't1', completedAtMs: m121StartMs + 1000 },
    { id: 's2', date: '2026-12-07', durationSeconds: 600, taskId: 't1', completedAtMs: m121StartMs + 2000 },
    { id: 's3', date: '2026-12-07', durationSeconds: 300, taskId: null, completedAtMs: m121StartMs + 3000 },
    { id: 's4', date: '2026-12-06', durationSeconds: 1500, taskId: 't1', completedAtMs: m121StartMs - 86400_000 },
  ],
  '2026-12-07',
  { t1: 30 }
)
assertEqual(summary.totalFocusedSecondsToday, 1800, 'Sums only today records')
assertEqual(summary.sessionCountToday, 3, 'Counts 3 sessions today')
assertEqual(summary.focusedSecondsByTask['t1'], 1500, 'Aggregates per-task seconds')
assertEqual(summary.estimatedMinutesForFocusedTasks, 30, 'Sums estimates for focused tasks')
assertEqual(summary.actualMinutesForFocusedTasks, 25, 'Rounds actual minutes for estimated tasks')
console.log('[PASS] 21. summarizeFocusHistory & Estimate vs Actual')

console.log('\nAll 21 focus timer & session accounting tests passed!')
