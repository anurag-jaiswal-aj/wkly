# Milestone 11B — Demo Isolation, Realtime & Account Lifecycle Hardening Report

## 1. Executive Summary
- **Verdict:** **ACCEPTED** — All seven in-scope Milestone 11A findings (`F-01`, `F-02`, `F-05`, `F-06`, `F-07`, `F-08`, `F-10`) have been implemented and verified.
- **Branch / HEAD:** `chore/e2e-tests` @ `477327b`
- **Verification:** `npm run test:workspace` (**17/17 passed**, `1.2m`) and `npm run ci:check` (**18/18** unit suites, `typecheck`, `lint`, `build`, `staging:check`).

## 2. Implementation Details
1. **F-01 — Demo Mode `reorderTasks` (`src/hooks/useTasks.ts`):** Added a `userId === DEMO_USER_ID && isDemoModeAllowed()` branch after optimistic `setTasks(reorderResult.nextTasks)` that persists via `saveDemoTasks(reorderResult.nextTasks)` without calling `supabase.rpc('reorder_tasks_occ')`.
2. **F-02 — Realtime Subscription Lifecycle (`src/hooks/useTasks.ts`):** Added `userId` to Effect 2's dependency array and skipped subscription setup when `!userId || (userId === DEMO_USER_ID && isDemoModeAllowed())`, ensuring old channels are removed on account switch and Demo Mode never opens a Supabase Realtime channel.
3. **F-05 — Focus Mode Expired-Session History (`src/components/FocusMode.tsx`):** Captured `completedMode` from `loadFocusState` on initial mount and `storageKey` reload, and recorded completed `'work'` sessions via `recordCompletedFocusSession` (with deterministic idempotency key `focus-hydrated-${sessionDate}-${pomodoroCount}`) + `onFocusSessionRecorded?.()` outside state updaters.
4. **F-06 — Demo Mode Recurrence & Subtasks (`src/hooks/useTasks.ts`, `src/pages/Planner.tsx`):**
   - `toggleTaskComplete` in Demo Mode now computes `calculateNextDate` / `calculateNextReminderTime` and spawns the next recurring occurrence if not already present.
   - `Planner.tsx` `handleTaskEdit` skips `supabase.from('subtasks')` in Demo Mode and uses `task.subtasks || []` directly.
5. **F-07 — Real-to-Demo Account Switching (`src/contexts/AuthContext.tsx`):** `signIn` with `DEMO_EMAIL` now clears any active Supabase session (`await supabase.auth.signOut().catch(() => {})`) before calling `setDemoSession()`.
6. **F-08 — Demo Mode Settings Guard (`src/pages/Settings.tsx`):** Guarded `handleEmailUpdate`, `handlePasswordUpdate`, and `handleDeleteAccount` with `isDemoUser(user)` to display an informational toast and prevent Supabase Auth / Edge Function calls.
7. **F-10 — Keyboard Navigation & OCC Conflict Feedback (`src/pages/Planner.tsx`, `src/hooks/useTasks.ts`):**
   - `Ctrl/Cmd + ArrowLeft/Right` now steps by `viewMode` (`addDays(prev, ±1)`, `addWeeks(prev, ±1)`, `addMonths(prev, ±1)`).
   - `toggleTaskComplete` now checks `(error as { code?: string }).code === 'PT409'` and surfaces `'Task was modified elsewhere. Please refresh.'`.

## 3. Files Changed
- `src/hooks/useTasks.ts`
- `src/pages/Planner.tsx`
- `src/contexts/AuthContext.tsx`
- `src/pages/Settings.tsx`
- `src/components/FocusMode.tsx`
- `docs/frontend-audit/MILESTONE_11B_DEMO_REALTIME_ACCOUNT_HARDENING_REPORT.md`

## 4. Deferred 11A Findings (Unchanged)
- `F-03` (Secondary modal accessibility), `F-04` (`TaskCard` contrast), `F-09` (Offline queue executor), `F-11` (Mobile header/MonthView), `F-12` (P3 polish).

## 5. Exact Verification Results
- `npm run test:workspace` → **17 passed, 0 failed** (`1.2m`)
- `npm run ci:check` → **Passed** (`18/18` unit suites, `tsc --noEmit`, `eslint`, `vite build`, `staging:check` 5/5)
