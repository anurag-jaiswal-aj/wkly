# Milestone 9B — Authenticated Stability, Demo Isolation & Routing Repair Report

## 1. Status of Original P1 Issues

| Issue | Status | Root Cause & Resolution |
|---|---|---|
| **1. Demo tag isolation (`TagsContext.tsx`)** | **Fixed and verified** | `TagsProvider` now switches to `createDemoTagAdapter()` when `isDemoModeAllowed() && isDemoUser(user)`, reading/writing `wkly_demo_tags` and `wkly_demo_tasks` in `localStorage` with zero Supabase requests. |
| **2. `Maximum update depth exceeded` (`FocusMode.tsx`)** | **Fixed and verified** | Split `storageKey` reload from `saveFocusState` in `FocusMode.tsx` and guarded `reconcileFocusTask` with `next === prev ? prev : next`. |
| **3. `/planner` → `/settings` client-side routing (`App.tsx`)** | **Fixed and verified (9B.1)** | Removed `v7_startTransition: true` from `<BrowserRouter>` in `src/App.tsx` (which was starving the `/settings` route transition while `Planner` remained mounted). |

## 2. Additional Fixes Applied
- `src/hooks/useTasks.ts`: Added `DEMO_USER_ID` `localStorage` branch to `fetchTasks` and added `userId` to `fetchTasks` `useCallback` dependencies.
- `src/contexts/AuthContext.tsx`: Guarded `onAuthStateChange` with `if (isDemoModeAllowed() && getDemoSession()) return` so Supabase `INITIAL_SESSION` (`null`) does not overwrite the restored demo session on reload.

## 3. Verification Results
- **`npm run ci:check`:** **PASSED** (18/18 unit test suites, `tsc --noEmit`, `eslint . --max-warnings 0`, `vite build`, `staging:check`).
- **`npx playwright test tests/e2e/workspace-preview.spec.ts -g "Local Demo Mode"`:** **1 passed (4.3s)** — verifies login, `/planner`, `Demo Mode` badge, Day/Month/Week views, Focus Mode, StatsPanel, reload persistence, client-side `/planner` → `/settings` (`Account Settings`), `goBack()` to `/planner`, and logout → `/login`.
- **Vite dev server (`task-2934`):** Running at `http://localhost:5174/`.

---

## 4. Milestone 9B.1 Closure
- **Root Cause:** `<BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>` in `src/App.tsx` wrapped route transitions in `React.startTransition`, keeping `Planner` mounted instead of committing `/settings` even after `Settings` was imported eagerly.
- **Fix:** Removed `v7_startTransition: true` from `<BrowserRouter>` in `src/App.tsx`.
- **Outcome:** All three P1 issues from Milestone 9A are now **Fixed and verified**. The application is ready for UI refinement.
