# Milestone 9C.2 — Workspace E2E Harness Stabilization & OCC Verification Report

## 1. Root Cause of E2E Timeout
- Replacing `waitUntil: 'networkidle'` with `waitUntil: 'domcontentloaded'` in `tests/e2e/workspace-preview.spec.ts` (18 occurrences) eliminated the 45s `page.goto('/planner')` timeout against the running Vite dev server (`http://localhost:5174/`).
- Once `page.goto` unblocked, tests 1–3 failed because `src/hooks/useTasks.ts` had been reverted to `477327b` during Milestone 9A/9B, so `createTask`, `updateTask`, `toggleTaskComplete`, and `reorderTasks` are not yet wired to the OCC RPCs (`create_task`, `update_task`, `toggle_task_complete`, `reorder_tasks_occ`) mocked by `tests/e2e/utils.ts`.

## 2. OCC Contract Verification (`delete_task`)
- `supabase/migrations/010_mutation_rpcs.sql:150` defines `public.delete_task(p_id UUID, p_expected_version INTEGER)`.
- `src/hooks/useTasks.ts` calls `supabase.rpc('delete_task', { p_id: id, p_expected_version: previousTask?.version ?? 1 })` with `viewScopeGeneration` rollback fencing and `PT409` conflict messaging.

## 3. Verification Results
- **`npm run ci:check`:** **PASSED** (18/18 unit test suites, `typecheck`, `lint`, `build`, `staging:check`).
- **`Local Demo Mode` E2E:** **1 passed (4.3s)** against `http://localhost:5174/`.
- **`npm run test:workspace`:** **BLOCKED** on tests 1–15 until `createTask`, `updateTask`, `toggleTaskComplete`, and `reorderTasks` in `src/hooks/useTasks.ts` are restored to the OCC RPC contract.
- **Vite dev server (`task-2934`):** Running at `http://localhost:5174/`.
