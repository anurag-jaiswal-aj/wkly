# M180 — Wkly Product Evolution: Discovery, Strategy & Feature Expansion

## 1. Current Product Assessment & Opportunity Research

Wkly has a strong foundation across 12 authenticated routes, local-first Demo Mode, OCC/PT409 conflict recovery, offline queue replay, and `< 1 ms` derived-state calculations. The highest-leverage opportunity is **reducing daily planning friction** by turning `/home` (Daily Workspace) from a passive overview into an actionable execution surface.

## 2. Prioritized Product Roadmap

1. **Immediate (Implemented in M180):** One-click **Unscheduled Priorities -> Schedule `HH:mm`** in Daily Workspace reusing `findNextFreeSlot` and `createTimeBlock`.
2. **Next:** Weekly Review one-click **Carry forward to next week** for unfinished weekly tasks; Project/Goal milestone timeline view in Calendar.
3. **Longer-term:** Hosted Supabase staging verification (`staging:check` operator kit), live multi-device Realtime sync validation, and optional local-only smart day-plan auto-fill.

## 3. Implemented Improvement

- **One-Click Auto-Schedule in Daily Workspace (`src/components/CommandCenterModal.tsx`, `src/pages/Planner.tsx`):**
  - Added `onScheduleTimeBlock(taskId, date, startMinutes, durationMinutes)` in `Planner.tsx` using `createTimeBlock` and `setTimeBlocks`.
  - Added an **Unscheduled Priorities** card in `CommandCenterModal.tsx` showing up to 4 unscheduled tasks with a valid `nextFreeSlotStart` (`findNextFreeSlot`) and a one-click `Schedule HH:mm` button.

## 4. Verification Results

- **`npm run ci:check && git diff --check`**: running (`44/44` unit suites, `tsc --noEmit`, `eslint --max-warnings 0`, `vite build`, `staging:check`).
- **Full Chromium Playwright E2E**: running after CI.
