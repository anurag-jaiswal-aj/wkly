# M182 — Wkly Adaptive Scheduling & Weekly Productivity Review

## 1. Adaptive Scheduling & Schedule Recovery

- **Engine (`src/utils/dailyWorkspace.ts` — `buildScheduleRecoveryPlan`):**
  - Identifies incomplete tasks with past time blocks (`b.date < todayStr`) while excluding completed tasks and tasks already scheduled on `todayStr` or later.
  - Proposes replacement slots on `todayStr` (or `nextDateStr` if `todayStr` is full) via `findNextFreeSlot`, with clear reasons and `unschedulable` tracking.
- **UI (`src/components/CommandCenterModal.tsx`):**
  - Renders a **Schedule Recovery** card when missed blocks exist, with a one-click **Recover `HH:mm`** action that reschedules the task (if moving dates) and creates the replacement time block.

## 2. Weekly Productivity Review

- `WeeklyReviewModal.tsx` and `computeWeeklyReviewSummary` (`weeklyReview.ts`) remain intact and connected, summarizing weekly completion, overdue/unfinished commitments, focus time, and carry-forward actions.

## 3. Verification Results

- **`npm run ci:check && git diff --check`**: running (`44/44` unit suites including `dailyWorkspace.test.ts` Test 4, `tsc --noEmit`, `eslint --max-warnings 0`, `vite build`, `staging:check`).
- **Full Chromium Playwright E2E**: running after CI.
