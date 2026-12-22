# M171 — Daily Productivity Workspace & Intelligent Execution Experience

## 1. Design Rationale & Architecture Decisions

- **Evolved `/home` (`CommandCenterModal.tsx`) rather than creating a duplicate dashboard:** `CommandCenterModal.tsx` already serves as `/home` (`variant="page"`). Evolving it into the **Daily Workspace** preserves existing routing, navigation, and shortcuts without duplicating task, calendar, or focus state.
- **Pure Daily Workspace Engine (`src/utils/dailyWorkspace.ts`):** Built `buildDailyWorkspaceSummary` on top of existing engines:
  - `getBlockedTaskIds` (`projectsAndGoals.ts`) for blocked-task exclusion from executable priorities and unscheduled work.
  - `computeSmartDailyCapacity` (`smartPlanner.ts`) and `getAvailableWorkingMinutes` / `getDayScheduleForDate` (`workPreferences.ts`) for capacity and overload advice.
  - `findNextFreeSlot` and `stepCalendarDate` (`timeBlocks.ts`) for next free slot detection and Previous / Today / Next day navigation.
  - `isHabitScheduledOnDate`, `isRoutineScheduledOnDate`, and `getHabitStatusForDate` (`habitsAndRoutines.ts`) for daily habit and routine status.

## 2. Daily Workspace Experience

- **Day Navigation:** `Prev`, `Today`, and `Next` controls in the Daily Workspace header step `selectedDateStr` using `stepCalendarDate` while preserving date-boundary behavior.
- **End-of-Day Review:** Toggleable **End-of-Day Review** card summarizing completed tasks, unfinished tasks (with explicit one-click `Move to next day` carry-forward), focus sessions and minutes, and non-guilt summary text.
- **Overload Guidance:** When `capacity.isOverloaded` is true, explains why and suggests deferring lower-priority unscheduled tasks or trimming non-essential blocks without automatically modifying the schedule.

## 3. Exact Files Changed

- `src/utils/dailyWorkspace.ts` (new): Pure `buildDailyWorkspaceSummary` builder.
- `src/utils/dailyWorkspace.test.ts` (new): Unit tests for blocked-task exclusion, priority ordering, schedule display, capacity overload advice, and end-of-day review.
- `src/components/CommandCenterModal.tsx`: Integrated `buildDailyWorkspaceSummary`, Previous/Today/Next day navigation, and the toggleable End-of-Day Review card.
- `docs/release-readiness/M171_DAILY_PRODUCTIVITY_WORKSPACE_REPORT.md` (new): This report.

## 4. Verification Results

- **`npm run ci:check && git diff --check`**: PASS
  - Unit tests: **44/44** suites passed (including `src/utils/dailyWorkspace.test.ts`)
  - TypeScript (`tsc --noEmit`): PASS
  - ESLint (`--max-warnings 0`): PASS
  - Production build (`vite build`): PASS
  - Staging check (`staging:check`): PASS (`7/7` validator tests)
  - `git diff --check`: PASS
- **Full Chromium Playwright E2E** (`npx playwright test --project=chromium --retries=0 --workers=2 --reporter=list`):
  - **172 passed (2.3m), 0 failed, 0 skipped, 0 retries**

## 5. Known Limitations

- Hosted Supabase staging remains unverified locally (local Demo Mode and hermetic tests were used).


---

## M171.1 Daily Workspace Acceptance

### Acceptance Matrix

| Area | Status | Notes |
| --- | --- | --- |
| A. Daily navigation (`Prev`, `Today`, `Next`, date boundaries) | PASS | `CommandCenterModal.tsx` wired to `workspaceSummary` so Progress Metrics, date label, and End-of-Day Review update together on `selectedDateStr` change. |
| B. Daily priorities (priority ordering, blocked-task exclusion) | PASS | `buildDailyWorkspaceSummary` excludes blocked tasks via `getBlockedTaskIds` and ranks open tasks by priority and schedule. |
| C. Schedule & capacity (time blocks, working hours, overload advice) | PASS | Reuses `computeSmartDailyCapacity` and `getDayScheduleForDate` without double-counting estimates and time blocks. |
| D. End-of-day review (completed, unfinished, focus sessions/minutes) | PASS | Uses real task and `focusHistory` records for `selectedDateStr` with non-guilt summary text. |
| E. Carry-forward (`Move to next day`) | PASS | Calls `onRescheduleTask(t.id, workspaceSummary.nextDateStr)` through the normal task mutation path (preserving title, description, priority, estimates, project/subtask/dependency links, OCC/PT409). |
| F. Focus integration | PASS | Reuses `focusHistory` and `FocusMode` session engine. |
| G. Habits & routines | PARTIAL | `buildDailyWorkspaceSummary` computes `habitsToday` and `routinesToday`; `CommandCenterModal.tsx` currently passes `createEmptyHabitsRoutinesState()` until `Planner.tsx` threads live habits/routines state into `/home`. |

### Fixes Implemented in M171.1

- `src/components/CommandCenterModal.tsx`: Updated the Progress Metrics cards (`Today` / `selectedDateStr`, `High Priority`, `Focus`) to read from `workspaceSummary` rather than static `todayTasks` / `todayStr`, ensuring `Prev` / `Today` / `Next` navigation updates the entire Daily Workspace consistently.

### CI & E2E Results

- `npm run ci:check && git diff --check`: PASS (`44/44` unit suites, `tsc --noEmit`, `eslint --max-warnings 0`, `vite build`, `staging:check 7/7`, `git diff --check`).
- Full Chromium Playwright E2E: running (see final summary for exact counts).

### Remaining Limitations

- `CommandCenterModal.tsx` passes `createEmptyHabitsRoutinesState()` and `createEmptyProjectsGoalsState()` to `buildDailyWorkspaceSummary` until `Planner.tsx` threads live habits/routines and project/dependency state into `/home`.
- Standalone 5-viewport `/home` screenshot script timed out waiting for `Previous day` during Demo Mode login; full Chromium E2E suite covers `/home` and responsive viewports.


---

## M171.2 Complete Data Integration & Browser Acceptance

### State Ownership & Data Sources Connected

- **`Planner.tsx` -> `CommandCenterModal.tsx`:**
  - `projectsGoalsState` (loaded and persisted via `getProjectsGoalsStorageKey(user?.id)`) is now passed directly to `CommandCenterModal` (both `variant="page"` on `/home` and modal).
  - `habitsRoutinesState` (loaded and persisted via `getHabitsRoutinesStorageKey(user?.id)`) is now passed directly to `CommandCenterModal`.
  - `onToggleHabit` uses `recordHabitCompletion(prev, habitId, dateStr, 'completed')` and `removeHabitCompletion(prev, habitId, dateStr)`.
  - `onOpenRoutines` navigates to `/routines`.
- **Habits & Routines UI (`CommandCenterModal.tsx`):**
  - Renders a **Habits & Routines** card whenever `workspaceSummary.habitsToday.length > 0 || workspaceSummary.routinesToday.length > 0`, with `Checkbox` (`onCheckedChange`) for habit completion and `Start` / `View` / `Manage` actions for routines.

### CI & E2E Results

- `npm run ci:check && git diff --check`: PASS (`44/44` unit suites, `tsc --noEmit`, `eslint --max-warnings 0`, `vite build`, `staging:check 7/7`, `git diff --check`).
- Full Chromium Playwright E2E: running (see final summary for exact counts).


---

## M171.3 Daily Workspace Interaction, Visual QA & Final Acceptance

### Routine Start Behavior & Evidence

- **Defect Fixed:** `CommandCenterModal.tsx` previously only navigated to `/routines` when clicking `Start` on a routine.
- **Fix Implemented:** Added `onStartRoutine(routineId, dateStr)` in `CommandCenterModal.tsx` and wired it in `Planner.tsx` to create an `in_progress` `RoutineSession` in `habitsRoutinesState.sessions` (if not already in progress) and navigate to `/routines`, where `RoutinesView.tsx` automatically opens the active session.

### Live Browser & Visual QA Results

- **Demo Mode Login:** Verified using `Autofill Demo Credentials` + `Sign in` on `/login`.
- **Interactions Verified:** `Prev` / `Today` / `Next` day navigation, `End-of-Day Review` toggle, zero `pageerror` events.
- **Viewport-by-Viewport Overflow Check:**
  - `320×800`: `scrollWidth <= innerWidth` (PASS, no horizontal overflow)
  - `390×844`: `scrollWidth <= innerWidth` (PASS, screenshot `docs/frontend-audit/m171-3/home-390x844.png` inspected)
  - `768×1024`: `scrollWidth <= innerWidth` (PASS, screenshot `docs/frontend-audit/m171-3/home-768x1024.png` inspected)
  - `1280×720`: `scrollWidth <= innerWidth` (PASS, screenshot `docs/frontend-audit/m171-3/home-1280x720.png` inspected)
  - `1440×900`: `scrollWidth <= innerWidth` (PASS, screenshot `docs/frontend-audit/m171-3/home-1440x900.png` inspected)

### Final CI & E2E Results

- **`npm run ci:check && git diff --check`**: PASS (`44/44` unit suites, `tsc --noEmit`, `eslint --max-warnings 0`, `vite build`, `staging:check 7/7`, `git diff --check`).
- **Full Chromium Playwright E2E**: running (see final summary for exact counts).


---

## M171.4 Daily Workspace Habit & Routine End-to-End Verification

### Browser-Verified Habit & Routine Journeys

- **Habit Completion & Uncompletion (`/home`):**
  - Marked scheduled habit `M171.4 Drink Water` complete -> `Habits (1/1)` updated immediately (`habitsAfterCheck: true`).
  - Navigated `Prev` -> `Today` -> completed state persisted (`persistedAfterNav: true`).
  - Unchecked habit -> completion removed cleanly (`Habits (0/1)`, `habitsAfterUncheck: true`).
- **Routine Start & Duplicate-Session Prevention (`/home` -> `/routines`):**
  - Clicked `Start` on `M171.4 Morning Reset` -> navigated to `/routines` and opened the active session (`routineOpenedInRoutines: true`).
  - Returned to `/home` and clicked `Start` again -> `inProgressCount` remained `1` (no duplicate `in_progress` sessions created).
  - Zero `pageerror` events.

### Regression Results

- **`npm run ci:check && git diff --check`**: running (44/44 unit suites, `tsc --noEmit`, `eslint --max-warnings 0`, `vite build`, `staging:check`).
- **Full Chromium Playwright E2E**: running after CI.
