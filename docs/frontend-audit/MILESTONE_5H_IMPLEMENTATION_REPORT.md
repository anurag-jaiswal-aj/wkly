# Milestone 5H — Focus Mode and Pomodoro Reliability Implementation Report

## 1. Existing Focus Mode Architecture & Timer State-Transition Map

Three independent read-only audits inspected `src/components/FocusMode.tsx`, `src/pages/Planner.tsx`, `src/components/StatsPanel.tsx`, `supabase/migrations/`, and `tests/e2e/`.

### Confirmed Defects
1. **Decrementing `setInterval` with `[timeLeft]` effect churn (`FocusMode.tsx:29-54`)**:
   - No deadline/elapsed-time math (`Date.now()`); background-tab throttling caused timer drift (~59s lost per minute when throttled to 1/min).
   - `timeLeft` in `useEffect` dependencies tore down and recreated `setInterval` every second.
   - Rapid ticks could decrement `0` to `-1`, freezing the timer at `-1:-1` without firing completion.
   - `setIsRunning(false)` ran after `playSound()`; an `AudioContext` exception could leave `isRunning = true` on the next phase.
2. **Skipped work sessions counted as completed Pomodoros (`FocusMode.tsx:89`)**:
   - `skipTimer` incremented `pomodoroCount` when `timerMode === 'work'` even though the work session was incomplete.
3. **Ephemeral session state & missing task association**:
   - Closing `FocusMode` unmounted it (`Planner.tsx:842`) and discarded `timerMode`, `timeLeft`, `isRunning`, and `pomodoroCount`.
   - No active-task association existed on the timer.
4. **Accessibility & mobile layout gaps**:
   - Lacked `role="dialog"`, `aria-modal="true"`, `aria-labelledby`, `aria-label` on close button, `role="timer"`, `role="status"` live region, `role="progressbar"` attributes, `aria-label` on priority badges, and responsive padding/button wrapping on `375px` viewports.

### Timer State-Transition Map (`src/utils/focusTimer.ts`)
- **States:** `status: 'idle' | 'running' | 'paused'`, `mode: 'work' | 'break'`, `remainingMs`, `deadlineMs`, `pomodoroCount`, `focusedTaskId`, `sessionDate`.
- **Transitions:**
  - `START(nowMs)` (`idle | paused -> running`): Sets `deadlineMs = nowMs + remainingMs`. No-op if already `running` (prevents duplicate loops).
  - `PAUSE(nowMs)` (`running -> paused`): Freezes `remainingMs = Math.max(0, deadlineMs - nowMs)`, clears `deadlineMs`.
  - `TICK(nowMs)` (`running`): Computes `Math.max(0, deadlineMs - nowMs)`. At `0`, completes atomically: increments `pomodoroCount` **only** if `mode === 'work'`, switches `mode` (`work <-> break`), sets `status = 'idle'`, clears `deadlineMs`, and initializes next `remainingMs`. Duplicate ticks in `idle` are no-ops.
  - `RESET()`: Sets `status = 'idle'`, `deadlineMs = null`, `remainingMs = getModeDurationMs(mode)` without incrementing `pomodoroCount`.
  - `SKIP()`: Switches `mode` (`work <-> break`), sets `status = 'idle'`, `deadlineMs = null` **without** incrementing `pomodoroCount`.
  - `SELECT_TASK(taskId | null)` / `reconcileFocusTask(tasks)`: Associates a task and clears `focusedTaskId` if the task is deleted.

---

## 2. Implementation Details & Files Modified

- `src/utils/focusTimer.ts` *(new)*: Pure deadline-based timer state machine, formatting/progress helpers, and `localStorage` persistence (`saveFocusState` / `loadFocusState`, scoped by `userId`, reconciling running deadlines across close/reopen and resetting `pomodoroCount` on a new calendar day without auto-completing stale prior-day sessions).
- `src/components/FocusMode.tsx`:
  - Replaced decrementing `[timeLeft]` `setInterval` with `focusTimer.ts` state machine, a single `250ms` interval only while `status === 'running'`, and a `visibilitychange` listener for immediate background-tab reconciliation.
  - Wrapped `playSound()` in `try/catch` and closed `AudioContext` cleanly on timeout/unmount.
  - Added per-task **Focus / Focusing** association button and `"Focusing on: <title>"` indicator.
  - Added `role="dialog"`, `aria-modal="true"`, `aria-labelledby`, `aria-label="Exit Focus Mode"`, `role="timer"`, `role="status" aria-live="polite"`, `role="progressbar"`, `aria-label` on priority badges, focus restoration on unmount, and responsive `p-4 sm:p-8` / `text-5xl sm:text-7xl` / `flex-wrap`.
- `src/pages/Planner.tsx`: Added `type="button"` on the Focus Mode trigger and passed `userId={user?.id}` to `FocusMode`.

---

## 3. Verification Summary

### A. Deterministic Unit Tests (`src/utils/focusTimer.test.ts`, Suite 3/17)
- `bash ./scripts/run-unit-tests.sh focusTimer`: **1 / 1 suite passed** (11 / 11 assertions):
  1. Start sets running state & exact deadline.
  2. Repeated start while running is a no-op.
  3. Background-time advancement (10m jump) preserves exact remaining time (15:00, 40%).
  4. Pause & Resume preserve remaining duration.
  5. Reset restores duration without counting pomodoro.
  6. Skip/cancel work session switches to break without counting pomodoro.
  7. Completion at exact deadline & duplicate completion prevention.
  8. Break completion transitions to work without incrementing `pomodoroCount`.
  9. Task association & deleted-task reconciliation.
  10. `localStorage` persistence across reopen & new-day `pomodoroCount` reset.
  11. `Storage` error recovery (`QuotaExceeded`) degrades safely without throwing.

### B. Browser E2E & Responsive Verification (`tests/e2e/workspace-preview.spec.ts`, Playwright `page.clock`)
- `npm run test:workspace`: **6 passed (38.0s)**:
  - Verified Focus Mode dialog semantics, task association (`Deep Focus Spec`), Start + 60s clock advance (`24:00`), Pause/Resume/Reset (`25:00`), Skip work session (`0 pomodoros`), full 25m work completion via deterministic clock (`1 pomodoro completed today`), close/reopen persistence, and zero horizontal overflow at `1440x900` and `375x812`.
- Screenshots saved under `docs/frontend-audit/milestone-5h/`:
  - `focus-mode-desktop-1440.png`
  - `focus-mode-mobile-375.png`

### C. Initial Failures & Fixes
1. `focusTimer.test.ts` Test 10 caught that `loadFocusState` auto-completed a stale running session from a prior day (`sessionDate !== today`) onto today's `pomodoroCount`; fixed by returning a fresh initial state for the new day (preserving `focusedTaskId`).
2. Playwright `getByText('Work Session')` matched both the `sr-only` live region and the badge; scoped with `{ exact: true }`.

### D. Full CI Gate
- `npm run ci:check`: **Passed** (exit `0` — 17 / 17 unit suites, `typecheck`, `lint`, `build`, `staging:check`).

### E. Persistence Limitations & Next Workstream
- **Persistence scope:** Focus timer state and daily `pomodoroCount` are persisted per-browser in `localStorage` (`wkly_focus_state_<userId>`), not in Supabase tables (`StatsPanel.tsx` remains task-completion-only, and hosted Supabase was not accessed).
- **Recommended next workstream:** If cross-device Pomodoro history and `StatsPanel` focus-minute charts are desired, add a dedicated `focus_sessions` table + RLS + RPCs in a future database milestone.
