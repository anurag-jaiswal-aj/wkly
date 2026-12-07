# Milestone 11A — Authenticated Product-Wide Quality Audit & Release Roadmap

## 1. Executive Summary
- **Overall Release-Readiness Verdict:** **CONDITIONALLY READY** (for local/hermetic quality) — **NOT VERIFIED** for hosted Supabase release gates.
- **Local Verification:** `npm run test:workspace` passed **17/17** (`1.4m`), `npm run ci:check` passed (**18/18** unit suites, `typecheck`, `lint`, `build`, `staging:check`).
- **Key Strengths:** OCC mutation contracts (`create_task`, `update_task`, `toggle_task_complete`, `reorder_tasks_occ`, `delete_task`), user-scoped local persistence (`wkly_offline_queue_${userId}`, `wkly_focus_history_${userId}`), Demo Mode production exclusion, `prefers-reduced-motion` support, and 5-viewport visual consistency across Planner, Focus Mode, Statistics, and Settings.
- **Key Gaps:** Demo Mode `reorderTasks` lacks a local persistence branch (**P1**), `useTasks.ts` Realtime subscription lacks `userId` in its dependency array (**P1**), secondary modals (`KeyboardShortcutsModal`, `TaskHistoryModal`, `OnboardingTour`) lack `role="dialog"` / `aria-modal="true"` (**P1**), `TaskCard` secondary icon/text contrast is below WCAG AA (**P1**), and hosted Supabase checks (Migration 015, RLS, Auth, Realtime, Edge Function `delete-account`) remain **NOT VERIFIED**.

---

## 2. Repository State & Audit Scope
- **Repository:** `/Users/anurag/Developer/wkly`
- **Branch / HEAD:** `chore/e2e-tests` @ `477327b`
- **Scope:** Authenticated application shell, Planner (Day/Week/Month, TaskModal, OCC, Realtime, Offline), Focus Mode, Statistics, Settings, Demo Mode, Accessibility, and Responsive behavior (`1440×900`, `1024×768`, `768×1024`, `375×812`, `320×700`).
- **Out of Scope:** Public landing page (`src/pages/Landing.tsx`, `src/components/landing/*`), hosted Supabase operations, and schema changes.

---

## 3. Feature Coverage Matrix

| Feature Area | Local Automated Coverage | Status | Notes |
|---|---|---|---|
| Planner (Day/Week/Month, Search, Filters) | `workspace-preview.spec.ts` (Tests 1–5, 9–12), `calendarGrid.test.ts` | **PASS** | `Ctrl/Cmd+Arrow` always steps 7 days (P2) |
| Task CRUD, Subtasks, Tags, Priority, Recurrence | `workspace-preview.spec.ts` (Tests 2–5, 10–11), `taskModalAndMutation.test.ts`, `tagStore.test.ts` | **PASS** | `DayView` `+` ignores `time` arg (P3) |
| OCC Mutations (`create_task`, `update_task`, `toggle_task_complete`, `reorder_tasks_occ`, `delete_task`) | `workspace-preview.spec.ts` (Tests 1–5, 13), `taskRollback.test.ts` | **PASS** | `PT409` toast missing on `toggleTaskComplete` (P2) |
| Focus Mode (Timer, Task Association, Persistence) | `focusTimer.test.ts` (11/11), `workspace-preview.spec.ts` (Tests 6–8, 17) | **PASS** | Expired work session while unmounted drops history (P2) |
| Statistics (`StatsPanel`, `statsUtils`) | `statsUtils.test.ts` (8/8), `workspace-preview.spec.ts` (Tests 8, 17) | **PASS** | Accessible `role="list"` chart, 5-viewport verified |
| Settings & Account Navigation | `auth.spec.ts`, `workspace-preview.spec.ts` (Test 17) | **CONDITIONAL** | Demo user on `/settings` hits Supabase errors (P2); live mutations unverified |
| Demo Mode & Production Isolation | `demoMode.test.ts`, `workspace-preview.spec.ts` (Test 17), `vite.config.ts` | **CONDITIONAL** | `reorderTasks` calls Supabase in Demo Mode (P1) |
| Offline Queue & Realtime | `offlineQueue.test.ts`, `realtimeTasks.test.ts`, `workspace-preview.spec.ts` (Tests 9, 15) | **CONDITIONAL** | `useOfflineQueue` uses no-op executor in `Planner.tsx` (P2); Realtime missing `userId` dep (P1) |

---

## 4. Prioritized Defect & Product-Gap Register

| ID | Area | Sev | Type | Status | Evidence | Recommended Fix | Effort |
|---|---|---|---|---|---|---|---|
| **F-01** | Demo Mode / `useTasks.ts` | **P1** | Defect | Confirmed | `src/hooks/useTasks.ts:563-649` (`reorderTasks` has no `DEMO_USER_ID` branch, calls `supabase.rpc('reorder_tasks_occ')`) | Add `DEMO_USER_ID` branch saving `reorderResult.nextTasks` via `saveDemoTasks` | S |
| **F-02** | Realtime / `useTasks.ts` | **P1** | Reliability | Confirmed | `src/hooks/useTasks.ts:209-313` (Effect 2 dep array `[setTasks, fetchTaskTags, fetchTaskSubtasks]` omits `userId`) | Add `userId` to deps; skip when `!userId` or Demo Mode | S |
| **F-03** | A11y / Secondary Modals | **P1** | Accessibility | Confirmed | `KeyboardShortcutsModal.tsx:27-49`, `TaskHistoryModal.tsx`, `OnboardingTour.tsx` lack `role="dialog"`, `aria-modal="true"`, close `aria-label` | Add dialog semantics, `aria-labelledby`, Escape, focus trap | M |
| **F-04** | A11y / Contrast | **P1** | Accessibility | Confirmed | `TaskCard.tsx:80,193,206` (`text-gray-400` + `opacity-60` on white = ~2.54:1); `DayColumn.tsx:57` | Upgrade to `text-gray-600 dark:text-gray-400`, remove `opacity-60` | S |
| **F-05** | Focus Mode / History | **P2** | Defect | Confirmed | `FocusMode.tsx:45,118` discards `completedMode` from `loadFocusState` | Record completed `'work'` session on hydration when `completedMode === 'work'` | S |
| **F-06** | Demo Mode / Recurrence & Subtasks | **P2** | Defect | Confirmed | `useTasks.ts:488-495` (no next-occurrence spawn); `Planner.tsx:128-139` (`handleTaskEdit` queries `subtasks` table) | Mirror recurrence spawn in Demo Mode; skip `subtasks` query in Demo Mode | S |
| **F-07** | Auth / Account Switching | **P2** | Security/State | Confirmed | `AuthContext.tsx:174-184` (`signIn` with `DEMO_EMAIL` does not sign out existing real Supabase session) | Call `await supabase.auth.signOut()` before `setDemoSession()` | S |
| **F-08** | Settings / Demo Mode | **P2** | Usability | Confirmed | `Settings.tsx:40,70,87` calls Supabase Auth/Edge Function for demo users | Guard `/settings` mutation forms with `isDemoUser(user)` notice | S |
| **F-09** | Offline Queue / `Planner.tsx` | **P2** | Reliability | Confirmed | `Planner.tsx:49` calls `useOfflineQueue(user?.id)` without an `executor` | Wire real Supabase replay executor or document as detection-only | M |
| **F-10** | Planner / Keyboard & OCC | **P2** | Usability | Confirmed | `Planner.tsx:204-215` (`Ctrl/Cmd+Arrow` always steps 7 days); `useTasks.ts:536-541` (`toggleTaskComplete` omits `PT409` check) | Step by `viewMode` (1d/1w/1m); surface `PT409` conflict message | S |
| **F-11** | Responsive / Mobile | **P2** | Responsive | Confirmed | `Planner.tsx:387-620` (header takes ~35–45% height at 320px); `MonthView.tsx:325` (`min-w-[600px]` horizontal scroll) | Collapse secondary header icons into mobile overflow menu | M |
| **F-12** | Polish / Minor | **P3** | Enhancement | Confirmed | `Planner.tsx:144-153` (`DayView` `+` ignores `time`); `hasSeenOnboarding` not user-scoped; `AuthContext.tsx:203-221` (`isPasswordRecovery` not reset in `signOut` `finally`); `FocusMode.tsx:138-169` (side effects in state updater) | Address opportunistically | S |

---

## 5. Hosted Supabase Release Gate Status
- **Migration 015 deployment, account deletion trigger, outbox FK behavior, hosted RLS policies, Auth/Realtime config, and production account lifecycle:** **NOT VERIFIED** (local-only audit; hosted Supabase was not accessed).

---

## 6. Release-Readiness Matrix

| Dimension | Status | Notes |
|---|---|---|
| Functional Completeness | **PASS** | All core Planner, Focus, Stats, Settings workflows verified locally |
| Data Integrity (OCC) | **PASS** | All 5 OCC RPCs wired and tested; minor `PT409` toast gap (F-10) |
| Auth & Account Isolation | **CONDITIONAL** | User-scoped storage verified; Real→Demo switch leaves Supabase token (F-07) |
| Offline & Realtime Reliability | **CONDITIONAL** | Realtime missing `userId` dep (F-02); offline queue executor stubbed (F-09) |
| Accessibility | **CONDITIONAL** | Landmarks/Focus/Stats strong; secondary modals & `TaskCard` contrast need fixes (F-03, F-04) |
| Responsive Quality | **PASS** | 15/15 Milestone 10B screenshots + WeekView verified across 5 viewports |
| Visual Consistency | **PASS** | Monochrome neutral design system consistent |
| Test Coverage & CI | **PASS** | `17/17` workspace E2E, `18/18` unit suites, `typecheck`, `lint`, `build`, `staging:check` |
| Production / Demo Isolation | **CONDITIONAL** | Production bundle excludes demo UI; `reorderTasks` leaks in dev Demo Mode (F-01) |
| Hosted Supabase Readiness | **NOT VERIFIED** | Separate hosted verification gate required |

---

## 7. Proposed Implementation Roadmap
1. **Milestone 11B — Demo Isolation, Realtime & Account-Switch Hardening (P1/P2):** Fix `F-01`, `F-02`, `F-05`, `F-06`, `F-07`, `F-08`, `F-10`. *(Effort: M, Low Risk)*
2. **Milestone 11C — Accessibility & Mobile Ergonomics Closure (P1/P2):** Fix `F-03`, `F-04`, `F-11`. *(Effort: M, Low Risk)*
3. **Milestone 11D — Offline Replay & Hosted Supabase Verification Gate:** Fix `F-09` and execute hosted Supabase verification checklist. *(Effort: M, Medium Risk)*

---

## 8. Exact Test Commands & Outcomes
- `npm run test:workspace` → **17 passed, 0 failed** (`1.4m`)
- `npm run ci:check` → **Passed** (`18/18` unit suites, `tsc --noEmit`, `eslint`, `vite build`, `staging:check` 5/5)
