# Milestone 9C — Pre-Redesign Regression Gate

## Verdict: **BLOCKED** (for full `test:workspace` parity; `ci:check` and `Local Demo Mode` E2E pass)

## 1. Exact Commands & Results
- **`npm run ci:check`:** **PASSED**
  - `test:unit`: 18/18 suites passed.
  - `typecheck`: `tsc --noEmit` passed (0 errors).
  - `lint`: `eslint . --max-warnings 0` passed (0 errors, 0 warnings).
  - `build`: `tsc && vite build` passed.
  - `staging:check`: `validate-hosted-verification.mjs` + 5/5 `hostedVerificationValidator.test.mjs` passed.
- **`npx playwright test tests/e2e/workspace-preview.spec.ts -g "Local Demo Mode"`:** **1 passed (4.3s)**
  - Verifies Demo Mode login, `/planner`, `Demo Mode` badge, Day/Month/Week views, Focus Mode, StatsPanel, reload persistence, client-side `/planner` → `/settings` (`Account Settings`), `goBack()` to `/planner`, and logout → `/login`.
- **`npm run test:workspace`:** **FAILED / TIMED OUT**
  - Tests 1 and 2 timed out at `45.1s` because `src/hooks/useTasks.ts` was reverted to `477327b` during Milestone 9A/9B, removing the OCC RPC (`create_task`, `update_task`, `delete_task`, `toggle_task_complete`, `reorder_tasks_occ`) wiring that `tests/e2e/utils.ts` mocks.

## 2. Three P1 Regression Results
1. **Demo tag isolation (`TagsContext.tsx`):** **Verified** — `createDemoTagAdapter()` persists tags in `localStorage` with zero Supabase requests.
2. **`FocusMode.tsx` update-depth warnings:** **Verified** — `storageKey` reload and `saveFocusState` are separated and `reconcileFocusTask` is guarded.
3. **`/planner` → `/settings` client-side navigation (`App.tsx`):** **Verified** — removing `v7_startTransition: true` from `<BrowserRouter>` allows `/settings` to render immediately without reload.

## 3. Next Action
- Restore `src/hooks/useTasks.ts` OCC RPC wiring (or align `test:workspace` mocks) before proceeding to Milestone 10 UI refinement.
- **Vite dev server (`task-2934`)** remains running at `http://localhost:5174/`.
