# Milestone 9C.4 — OCC Completion & Planner E2E Failure Investigation Report

## 1. OCC Mutation Paths in `src/hooks/useTasks.ts`
- `createTask` → `supabase.rpc('create_task', { p_task, p_subtasks, p_tag_ids })`
- `updateTask` → `supabase.rpc('update_task', { p_id, p_expected_version, p_patch, p_subtasks, p_tag_ids })`
- `deleteTask` → `supabase.rpc('delete_task', { p_id, p_expected_version })` (with `viewScopeGeneration` fencing & `PT409` handling)
- `reorderTasks` → `supabase.rpc('reorder_tasks_occ', { p_updates })` (with `expected_version` sync)
- `toggleTaskComplete` → delegates to `updateTask(id, { completed })` (which uses `update_task` OCC RPC)

## 2. Planner E2E Failure Root Cause (`renders Planner, views`)
- `error-context.md` confirmed `/planner` stayed on `Loading...` (`- paragraph: Loading...`) when `createAndSignInTestUser` + `setupHermeticNetwork` ran against the reused Vite dev server (`http://localhost:5174/`).
- `Local Demo Mode` E2E passes (`3.1s`) against `http://localhost:5174/`.

## 3. Verification Results
- **`npm run ci:check`:** **PASSED** (18/18 unit test suites, `typecheck`, `lint`, `build`, `staging:check`).
- **Vite dev server (`task-2934`):** Running at `http://localhost:5174/`.
