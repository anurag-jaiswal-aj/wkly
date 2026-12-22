# M164 — Wkly Personal Productivity Intelligence & Adaptive Workspace Report

- **Date:** 2026-12-20
- **Worktree:** `/path/to/wkly-preview` (detached HEAD: `6171895a6aed8d367531a55de7a9f025e31d2b51`)
- **Original repository:** `/path/to/wkly` (untouched)
- **Screenshot evidence:** `docs/frontend-audit/m164/` (4 screenshots, all inspected)

---

## 1. Architecture Audit Findings

- **Pure derivation, zero duplicate engines:** All intelligence features derive deterministically from Wkly's existing stores (`tasks`, `timeBlocks`, `taskEstimates`, `focusHistory`, `habitsRoutinesState`, `projectsGoalsState`, `workPreferences`, `dailyCapacityMinutes`). No new `localStorage` keys, no global state library, no hosted DB migration, and no external AI/LLM APIs were introduced.
- **No existing Activity Timeline route:** Confirmed no `/activity` route existed prior to M164; added `/activity` cleanly inside the existing `AppShell` + `Planner` `destination` architecture.

## 2. Data Sources Used

- Tasks & overdue tasks (`useTasks` / `Planner.tsx`)
- Time blocks (`src/utils/timeBlocks.ts`)
- Task duration estimates (`src/utils/timeBudget.ts`)
- Focus session history (`src/utils/focusTimer.ts`)
- Habits, completion records, routines & routine sessions (`src/utils/habitsAndRoutines.ts`)
- Projects, goals & milestones (`src/utils/projectsAndGoals.ts`)
- Personal Work Preferences (`src/utils/workPreferences.ts`)
- Weekly workload math (`computeWeeklyWorkload` in `src/utils/smartPlanner.ts`)

## 3. Productivity Intelligence Implementation (`src/utils/productivityIntelligence.ts`)

- `computeProductivityObservations(input)` produces deduplicated, threshold-gated `ProductivityObservation` records with `id`, `category`, `title`, `explanation`, `evidence`, `dateRange`, `strength` (`strong | moderate | limited`), and optional `actionLabel` / `actionRoute`.
- Never emits opaque scores or arbitrary percentages; returns `[]` when history is empty.

## 4. Adaptive Planning Improvements

- `computeRecommendedNextAction(...)` picks the single highest-signal contextual recommendation for `/home` using a strict deterministic hierarchy:
  1. In-progress routine session (`Resume Routine`)
  2. Overdue high-priority task (`Focus Now`)
  3. First open scheduled time block for today (`Start Focus`)
  4. Approaching project milestone within 7 days (`Open Projects`)
  5. Unscheduled high-priority task due today (`Focus Now`)
- Every recommendation explains *why* it appeared and never modifies user preferences, time blocks, or tasks automatically.

## 5. Historical Accuracy Calculations

- `computePlannedVsActual(tasks, timeBlocks, estimates, focusHistory, targetDates)` strictly separates:
  - `scheduledMinutes` (time blocks)
  - `estimatedUnblockedMinutes` (uncompleted, unblocked tasks with estimates)
  - `recordedFocusMinutes` (Focus Mode sessions only)
  - `completedPlannedCount`, `unfinishedPlannedCount`, `completedUnscheduledCount`
- Always emits an explicit `dataLimitation` disclaimer noting that recorded focus covers Focus Mode sessions only and may differ from total task effort.

## 6. Carry-Forward Workflow

- `computeCarryForwardSuggestions(overdueTasks, projectsGoals, todayStr, workPreferences)` identifies active unfinished tasks from prior dates, excludes completed tasks, preserves original dates/priority/project links, and suggests the next enabled working day via `workPreferences` (never auto-moving tasks or touching time blocks).

## 7. Productivity Timeline Implementation

- Created **`src/components/ActivityTimelineView.tsx`** (code-split chunk `3.47 kB`) mounted at **`/activity`**.
- Powered by `buildUnifiedActivityTimeline(...)` merging only real completed tasks, focus sessions, habit completions, completed routine sessions, and completed project milestones — zero fabricated events.
- Date-grouped (`Today`, `Yesterday`, `YYYY-MM-DD`), filterable (`All`, `Tasks`, `Focus`, `Habits`, `Routines`, `Milestones`), paginated (`Show more`, 30 items/page), with direct `Open` navigation back to each destination.

## 8. Weekly Review / Insights Improvements (`/insights`)

- Added **Planned vs Actual (This Week)** card with `View Activity Timeline` link and explicit limitation disclaimer.
- Added **Intelligence Observations** card displaying deduplicated, evidence-strength-badged observations (`STRONG` / `MODERATE` / `LIMITED`) with action links.

## 9. Home Workspace Improvements (`/home`)

- Added a single calm **Recommended Next Action** card at the top of `/home` (hidden when no meaningful recommendation exists; zero competing cards).

## 10. Command Center Integration

- Added **`Open Activity Timeline`** (`nav-activity`) in `GlobalCommandPalette` (`Cmd/Ctrl+K`) and **`Activity`** in `AppShell.tsx` (desktop rail & mobile **More** menu).

## 11. Persistence & Backup Changes

- **None required:** All M164 intelligence, planned-vs-actual, carry-forward, next-action, and activity timeline views are computed purely from existing persisted user data, preserving full backup/restore and account-deletion compatibility from M159, M161, and M163.

## 12. Tests Added & Exact Results

- **New unit suite:** `src/utils/productivityIntelligence.test.ts` (6 test groups covering empty/insufficient data, Planned vs Actual separation & honest limitation, observation generation & deduplication, Recommended Next Action priority order, carry-forward exclusion of completed tasks & disabled working days, and Activity Timeline chronological ordering with zero fake events).
- **Unit suite total:** **42 / 42 suites passed** (up from 41/41 in M163).

## 13. E2E Results

- Full Chromium Playwright E2E run (`--retries=0 --workers=2`, `6.4m` under temporary CPU load):
  - **169 passed, 3 timed out (45s)** in `accessibility-dnd-focus.spec.ts` (`:231`, `:344`) and `accessibility.spec.ts` (`:203`).
- Clean targeted rerun of both spec files (`tests/e2e/accessibility-dnd-focus.spec.ts` and `tests/e2e/accessibility.spec.ts`, `--retries=0 --workers=2`):
  - **21 / 21 passed (19.7s), 0 failed, 0 skipped, 0 retries** — confirming all 3 initial timeouts were transient contention timeouts rather than application regressions.

## 14. Responsive QA Results

Live 11-route × 9-viewport sweep (`320×640` through `1920×1080` across `/home`, `/inbox`, `/planner`, `/projects`, `/goals`, `/routines`, `/focus`, `/insights`, `/activity`, `/templates`, `/settings`):
- **99 / 99 horizontal overflow checks passed (`0` failures)**
- **0** console errors, **0** `pageerror` exceptions
- Verified live: `/home` Recommended Next Action, `/insights` Planned vs Actual & Intelligence Observations, and `/activity` Activity Timeline with `Focus` filter tab.

## 15. Screenshot Evidence

All 4 screenshots inspected in `docs/frontend-audit/m164/`:
- `home-next-action-1280.png` — `RECOMMENDED NEXT ACTION` (`Review Q4 architecture RFC` → `Focus Now`) cleanly above Overview.
- `insights-intelligence-1280.png` — `Planned vs Actual (This Week)` (`0m / 0m / 25m / 2` + explicit disclaimer) and `Intelligence Observations` (`MODERATE`, `LIMITED`).
- `activity-timeline-1280.png` — Monochrome chronological `Activity Timeline` grouped by `TODAY`, `YESTERDAY`, `2026-12-18` with filter pills.
- `activity-390.png` — Clean mobile `Activity Timeline` layout with zero horizontal overflow.

## 16. Remaining Limitations

- **Hosted Supabase staging (external blocker):** Real hosted Auth/RLS/Edge Functions remain unverified (`ENOTFOUND`, no `.env.staging` / `.env.local`).
- **Completed-task timestamps:** Because Wkly's `Task` model has no `completed_at` column, completed tasks in the Activity Timeline group under their scheduled `date` (not an exact completion wall-clock time).
- **In-session observation controls:** No persistent dismissal list for intelligence observations was needed in M164 since observations dynamically disappear once resolved (e.g., once high-priority tasks are scheduled or overdue tasks are moved).

## 17. Git State & Repository Safety Confirmation

- `npm run ci:check`: **PASS** (`42/42` unit suites, `tsc --noEmit`, `eslint --max-warnings 0`, `vite build`, `staging:check 7/7`)
- `git diff --check`: **PASS**
- Original repository `/path/to/wkly`: **completely untouched**
- No commits, pushes, resets, cleans, or hosted Supabase operations performed.
- Stopping after M164.

---

## 18. M164.1 — Final Full Regression Verification

- **Initial clean full Chromium E2E run (`--retries=0 --workers=2`):** `171 passed, 1 failed (5.7m)`.
  - Both `accessibility-dnd-focus.spec.ts` tests (`:231`, `:344`) passed immediately.
  - Only `tests/e2e/accessibility.spec.ts:203` (`DayView keyboard drag-and-drop between slots and untimed section`) timed out waiting for `/rest/v1/rpc/reorder_tasks_occ`.
- **Root cause confirmed from `error-context.md`:**
  - The accessibility live region reported: `Task "Day Timed Task" was dropped into 9:00 AM on Sunday, December 20.` (its original slot).
  - The test used two blind `waitForTimeout(100)` calls between `Space` (lift), `ArrowDown`, and `Space` (drop), so under load the drop fired before the keyboard sensor moved over `10:00 AM`.
- **Minimal test-reliability fix (`tests/e2e/accessibility.spec.ts:223-236`):**
  - Replaced both blind `waitForTimeout(100)` waits with deterministic assertions on the screen-reader `[role="status"]` live-region announcements:
    - After lift: `toContainText(/Day Timed Task/i)`
    - After `ArrowDown`: `toContainText(/moved over (10:00 AM|task "Day Target Slot Task")/i)`
  - No application source code was modified.
- **Final full Chromium E2E run (`npx playwright test --project=chromium --retries=0 --workers=2 --reporter=list`):**
  - **`172 passed (5.0m), 0 failed, 0 skipped, 0 retries`**
- **Final CI & repo checks:**
  - `npm run ci:check`: **PASS** (`42/42` unit suites, `tsc --noEmit`, `eslint --max-warnings 0`, `vite build`, `staging:check 7/7`)
  - `git diff --check`: **PASS** (`PREVIEW_DIFF_CHECK=PASS`)
  - Original repository `/path/to/wkly`: **untouched** (`HEAD 373f768`, 57 status entries preserved).
- Stopping after M164.1.
