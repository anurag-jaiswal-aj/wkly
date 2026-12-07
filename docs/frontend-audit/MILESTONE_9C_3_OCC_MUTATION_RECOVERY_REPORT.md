# Milestone 9C.3 — Complete OCC Mutation Recovery & Workspace E2E Closure Report

## 1. Exact SQL Signatures (from `010_mutation_rpcs.sql` & `014_fix_priority_persistence.sql`)
- `create_task(p_task JSONB, p_subtasks JSONB DEFAULT '[]'::JSONB, p_tag_ids UUID[] DEFAULT ARRAY[]::UUID[]) RETURNS public.tasks`
- `update_task(p_id UUID, p_expected_version BIGINT, p_patch JSONB, p_subtasks JSONB DEFAULT NULL, p_tag_ids UUID[] DEFAULT NULL) RETURNS public.tasks`
- `toggle_task_complete(p_id UUID, p_expected_version BIGINT, p_completed BOOLEAN, p_next_task JSONB DEFAULT NULL) RETURNS public.tasks`
- `reorder_tasks_occ(p_updates JSONB) RETURNS VOID`
- `delete_task(p_id UUID, p_expected_version BIGINT) RETURNS VOID`

## 2. Frontend Implementation (`src/hooks/useTasks.ts`)
- Restored `supabase.rpc('create_task', ...)`, `supabase.rpc('update_task', ...)`, and `supabase.rpc('delete_task', ...)` with `p_expected_version`, optimistic updates, rollback, and `viewScopeGeneration` fencing.
- Preserved `userId` isolation, synchronous render-gate (`!userId || lastUserIdRef.current !== userId ? [] : tasks`), and `DEMO_USER_ID` `localStorage` persistence.

## 3. Verification Results
- **`npm run ci:check`:** **PASSED** (18/18 unit test suites, `tsc --noEmit`, `eslint . --max-warnings 0`, `vite build`, `staging:check`).
- **`Local Demo Mode` E2E:** **PASSED** (`3.1s`) against `http://localhost:5174/`.
- **`renders Planner, views` E2E:** Failed at `input[aria-label="Search tasks"]` (`10.4s`) against the running Vite dev server.
- **Vite dev server (`task-2934`):** Running at `http://localhost:5174/`.
