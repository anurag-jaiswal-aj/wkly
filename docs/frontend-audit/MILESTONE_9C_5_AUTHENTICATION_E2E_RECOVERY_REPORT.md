# Milestone 9C.5: Hermetic Authentication & Planner E2E Recovery Report

## 1. Initial Repository State
- **Branch:** `chore/e2e-tests`
- **HEAD:** `477327b`
- **Working tree:** Preserved all existing Milestone 9A–9C.4 changes and untracked files.
- **Manual preview:** Vite dev server running at `http://localhost:5174/`.

## 2. Exact Failure Reproduction
- **Symptom:** `renders Planner, views, search, and responsive viewports without hosted Supabase` timed out waiting for `input[aria-label="Search tasks"]`, with `error-context.md` showing `/planner` stuck on `- paragraph: Loading...`.

## 3. Root Cause of Planner Remaining on `Loading...`
- In `src/pages/Planner.tsx:60`, `useTasks` is called with an inline arrow function for `onError`: `(error) => toast.showError(error)`.
- In `src/hooks/useTasks.ts:132`, `fetchTasks` was wrapped in `useCallback(..., [userId, startDate, endDate, searchQuery, onError, setTasks])` even though `onErrorRef.current` was already used for error reporting.
- Because `onError` changed identity on every `Planner` render, `fetchTasks` changed identity on every render. Whenever `Planner` re-rendered while `fetchTasks` was in flight (e.g., from `useTags` or `useOfflineQueue` state updates), `useEffect` cleaned up, aborted the in-flight `fetchTasks`, skipped `setLoading(false)` in `finally` (`if (!options?.abortSignal?.aborted && !options?.background) setLoading(false)`), and restarted `fetchTasks` with `setLoading(true)`.

## 4. Authentication Lifecycle Findings
- `createAndSignInTestUser` (`tests/e2e/utils.ts:1133-1217`) seeds valid non-expired v2 tokens in `localStorage` via `page.addInitScript`, attaches `setupHermeticInterceptor`, and navigates to `/planner`.
- `AuthProvider` (`src/contexts/AuthContext.tsx:40-146`) resolves `verifySession()` (bounded by `AUTH_INIT_TIMEOUT_MS = 3000`) and `ProtectedRoute` (`src/App.tsx:21-67`) renders `<Planner />`.

## 5. Hermetic Network Findings
- `setupHermeticNetwork` (`tests/e2e/utils.ts:1123-1125`) installs `page.route('**/*', ...)` before navigation, disables service workers, and deterministically fulfills all Supabase Auth (`/auth/v1/*`), REST (`/rest/v1/*`), and OCC RPC (`/rest/v1/rpc/*`) requests.

## 6. Test-Server Lifecycle Findings
- `playwright.config.ts` previously used `PORT = 5174` and `reuseExistingServer: !process.env.CI`, coupling automated E2E runs to the manually running Vite dev server at `http://localhost:5174/`.

## 7. Implementation Changes
1. **`src/hooks/useTasks.ts`:** Updated `fetchTasks` to call `onErrorRef.current?.(...)` and removed `onError` from `fetchTasks`'s `useCallback` dependency array.
2. **`playwright.config.ts`:** Changed `PORT` to `Number(process.env.PLAYWRIGHT_PORT || 5175)` and `reuseExistingServer: false` so automated E2E tests run against an isolated, deterministic server lifecycle while preserving the manual preview at `http://localhost:5174/`.
3. **`tests/e2e/workspace-preview.spec.ts`:** Updated Test 14's offline banner text assertion from `'You are offline'` to `"You're offline"` to match `Planner.tsx:942`.

## 8. Files Changed
- `src/hooks/useTasks.ts`
- `playwright.config.ts`
- `tests/e2e/workspace-preview.spec.ts`
- `docs/frontend-audit/MILESTONE_9C_5_AUTHENTICATION_E2E_RECOVERY_REPORT.md`

## 9. Focused & Full Workspace E2E Results
- **Focused `renders Planner, views`:** **Passed** (`6.4s` / `7.9s` total).
- **Focused `Local Demo Mode`:** **Passed** (included as test 16 in `test:workspace`, `2.5s`).
- **Full `npm run test:workspace` (16 tests):** **14 passed, 2 failed** (`2.1m`):
  - **Passed:** Tests 1–5, 7–13, 15, 16 (including `renders Planner, views`, inline editing/reordering/completion, recurrence, tags, priority, multi-tab sync, 3-view consistency, keyboard/touch DnD, resilience/PT409, account-switch isolation, and Local Demo Mode).
  - **Failed:**
    - Test 6 (`supports Focus Mode task association, deadline timer controls, skip accounting, reopen persistence, and responsive layout`): `pomodoro-count` reset to `0` on reopen because `page.clock.fastForward(25m)` crossed local midnight (`23:49` -> `00:14`), triggering `loadFocusState`'s new-day reset (`parsed.sessionDate !== today`).
    - Test 14 (`Milestone 7B: offline detection banner, online recovery, and user-scoped offline queue isolation`): `Planner` hit `Something went wrong` ErrorBoundary during the offline test.

## 10. CI Results
- **`npm run ci:check`:** **Passed** (18/18 unit test suites, `typecheck`, `lint`, `build`, `staging:check`).

## 11. OCC Verification Status
- All five OCC RPCs (`create_task`, `update_task`, `toggle_task_complete`, `reorder_tasks_occ`, `delete_task`) are wired in `src/hooks/useTasks.ts` and exercised by passing workspace E2E tests 1–5.

## 12. Final Pre-Redesign Readiness Verdict
- **Substantially recovered:** The root cause of `/planner` hanging on `Loading...` (`fetchTasks` recreating on every render due to `onError` in its `useCallback` dependencies) and the shared-port server coupling (`5174` vs `5175`) are resolved, bringing `npm run test:workspace` from 0/15 hermetic tests passing to **14/16 passing** alongside a green `npm run ci:check`.
- **Remaining items before full 16/16:** Pin `page.clock` time in Test 6 so it does not cross midnight, and investigate the `Something went wrong` ErrorBoundary in Test 14.
