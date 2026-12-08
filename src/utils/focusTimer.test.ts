import {
  createInitialFocusState,
  startFocusTimer,
  pauseFocusTimer,
  resetFocusTimer,
  skipFocusPhase,
  tickFocusTimer,
  selectFocusTask,
  reconcileFocusTask,
  formatFocusClock,
  getFocusProgressPercent,
  saveFocusState,
  loadFocusState,
  FocusDurations,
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

console.log('\nAll 12 focus timer & session accounting tests passed!')
