# Milestone 5G — Priority System and Task Triage Implementation Report

## 1. Priority Architecture, Semantics & Confirmed Gaps

Three independent read-only audits traced priority across `src/types/index.ts`, `supabase/migrations/`, `src/hooks/useTasks.ts`, `src/pages/Planner.tsx`, `src/components/TaskModal.tsx`, `TaskCard.tsx`, `DayView.tsx`, `WeekView.tsx`, `MonthView.tsx`, `FocusMode.tsx`, `QuickAddTask.tsx`, and `tests/e2e/`.

### Supported Priority Values & Semantics
- **Values:** `'low' | 'medium' | 'high' | null` (SQL `CHECK (priority IN ('low', 'medium', 'high')) DEFAULT 'medium'` in `002_add_task_columns.sql:7`).
- **Confirmed Gaps:**
  1. **SQL RPCs dropped `priority`:** `010_mutation_rpcs.sql` omitted `priority` in `create_task`, `update_task`, and `toggle_task_complete` (and `013` also omitted `priority` in `toggle_task_complete`), causing created tasks to fall back to `'medium'`, edits to revert on refetch, and recurring spawns to lose priority.
  2. **Clearing priority failed to persist:** `TaskModal.tsx` sent `priority: undefined` when cleared, which `JSON.stringify` stripped from `p_patch`, leaving the previous DB priority intact.
  3. **Recurring `nextTaskPayload` omitted `priority`:** `useTasks.ts:582` omitted `priority` when spawning the next recurring occurrence.
  4. **Accessibility & Triage gaps:** `TaskModal` priority toggle buttons lacked `aria-pressed` and `role="group"`; `Planner` had no priority sorting/triage mode (`sortTasks` only sorted by `order_index -> created_at -> id`).

---

## 2. Prioritization & Implementation Details

Fixing SQL + frontend priority persistence/clearing and adding deterministic **Sort: Priority** triage across Planner and all calendar views delivers end-to-end reliability and immediate triage utility without breaking existing defaults or drag-and-drop ordering.

### Files Modified & Created
- `supabase/migrations/014_fix_priority_persistence.sql` *(new)*:
  - Updates `create_task`, `update_task`, and `toggle_task_complete` (preserving `013` root-parent & idempotency logic) to persist `'low' | 'medium' | 'high' | NULL` while defaulting omitted `priority` on `create_task` to `'medium'` and inheriting `v_existing.priority` on recurring spawn when omitted.
- `src/types/index.ts`: Updated `Task.priority` to `'low' | 'medium' | 'high' | null`.
- `src/utils/priorityUtils.ts` *(new)*: Added `normalizePriority`, `getPriorityRank`, `matchesPriorityFilter`, and `sortTasksByPriority` (`high -> medium -> low -> none`, deterministic tie-break by `order_index`, `created_at`, `id`).
- `src/components/TaskModal.tsx`: Sends `priority: priority ?? null` on submit; added `role="group" aria-labelledby="task-priority-label"` and `aria-pressed` on `! Low`, `!! Medium`, `!!! High`.
- `src/hooks/useTasks.ts`: Included `priority: task.priority ?? null` in `toggleTaskComplete`'s `nextTaskPayload`.
- `src/pages/Planner.tsx`: Preserves explicit `null` on `createTask`, uses `matchesPriorityFilter`, adds `Sort: Priority` (`sortByPriority`) toggle in Quick Filters (reset by `Clear filters`), and passes `sortByPriority` to `DayView`, `WeekView`, and `MonthView`.
- `src/components/DayView.tsx`, `src/components/WeekView.tsx`, `src/components/MonthView.tsx`: Added optional `sortByPriority` prop using `sortTasksByPriority` when enabled (default `false` preserves `sortTasks` order).
- `tests/e2e/utils.ts`: Aligned `create_task` (`'priority' in pTask ? (pTask.priority ?? null) : 'medium'`) and `toggle_task_complete` mocks with `014`.

---

## 3. Verification Summary

### A. Real Local PostgreSQL 16 SQL Verification (`127.0.0.1:54329/wkly_test`)
Executed via `scripts/wkly-ephemeral-db.sh` (`provision`, `run-migrations`, `run-tests`, `stop`, `cleanup`):
- `priority_persistence_test.sql`: **PASSED** (`ALL_PRIORITY_SQL_TESTS_PASSED`), verifying `create_task` (`'high'` + default `'medium'`), `update_task` (`'low'` + clearing to `NULL`), `toggle_task_complete` preserving `'high'` on spawned recurring task, and `23514` check violation on invalid `'invalid'`.
- All 3 prior SQL suites (`recurrence_tenant_isolation_test.sql`, `atomic_reorder_rpc_test.sql`, `recurrence_root_parent_idempotency_test.sql`) also **PASSED**.

### B. Deterministic Unit Tests (`src/utils/priorityUtils.test.ts`, Suite 4/16)
- `bash ./scripts/run-unit-tests.sh priority`: **1 / 1 suite passed** (4/4 assertions):
  - `normalizePriority` for `'high'`, `'medium'`, `'low'`, `null`, `undefined`, and legacy/invalid strings.
  - `getPriorityRank` monotonic ordering.
  - `matchesPriorityFilter` across `'all'`, `'high'`, `'low'`, and `'none'`.
  - `sortTasksByPriority` deterministic tie-breaking without mutating input.

### C. Browser E2E & Responsive Verification (`tests/e2e/workspace-preview.spec.ts`, Hermetic Mocks)
- `npm run test:workspace`: **5 passed (36.3s)**:
  - Verified creating Low and High priority tasks, `aria-pressed` states, `Sort: Priority` deterministic ordering, `!!! High Priority` filter + direct toggle-off, clearing priority to `null` with `update_task` failure recovery & persistence across reopen, and zero horizontal overflow across `375x812`, `430x932`, `768x1024`, `1366x900`, and `1440x900`.
- Screenshots saved under `docs/frontend-audit/milestone-5g/`:
  - `planner-priority-sorted-1440.png`
  - `planner-priority-375x812.png`
  - `planner-priority-430x932.png`
  - `planner-priority-768x1024.png`
  - `planner-priority-1366x900.png`
  - `planner-priority-1440x900.png`

### D. Initial Failures & Fixes
1. E2E test initially used `'Low Priority Errand'`, triggering NLP auto-priority before clicking `! Low` (which toggled it off); renamed test fixture to `'Routine Errand'`.
2. `tsc --noEmit` flagged unused `lowTask` in `priorityUtils.test.ts`; added assertion `matchesPriorityFilter(lowTask, 'low')`.

### E. Full CI Gate
- `npm run ci:check`: **Passed** (exit `0` — 16 / 16 unit suites, `typecheck`, `lint`, `build`, `staging:check`).

### F. Remaining Limitations & Next Workstream
- **Hosted Supabase:** Unverified (not accessed per safety constraints).
- **Audit-only findings:** `DayTimedTaskItem` / `MonthTaskItem` still hide `low` priority and mark dots `aria-hidden="true"`, and `naturalLanguageParser.ts` maps `'!!'` to `'high'` (preserved for existing NLP unit test compatibility).
- **Recommended next workstream:** Add inline priority controls or screen-reader priority labels on `TaskCard` / `DayView` / `MonthView`, and expand Quick Filters to support filtering by `'medium'`, `'low'`, or `'none'` if desired.
