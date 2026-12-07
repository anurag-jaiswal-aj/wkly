# Milestone 5E — Recurring Task Lifecycle and Reliability Implementation Report

## 1. Recurrence Lifecycle Trace

1. **Configuration (`src/components/TaskModal.tsx`)**
   - `TaskModal` manages `recurrence` (`'none' | 'daily' | 'weekly' | 'biweekly' | 'monthly'`), initialized from `task.recurrence || 'none'` on edit or `'none'` on create.
   - `handleSubmit` normalizes `'none'` to `null` and forwards `recurrence_parent_id: task?.recurrence_parent_id || null`.
2. **Persistence (`src/pages/Planner.tsx`, `src/hooks/useTasks.ts`, `supabase/migrations/010_mutation_rpcs.sql`)**
   - `Planner.handleSaveTask` calls `createTask` (`create_task` RPC) or `updateTask` (`update_task` RPC) and syncs `reminder_time` via `syncReminderDate` if `date` changed.
3. **Display (`src/components/TaskCard.tsx`)**
   - Renders the recurrence badge (`Daily`, `Weekly`, `Bi-weekly`, `Monthly`) when `task.recurrence && task.recurrence !== 'none'`.
4. **Completion & Next-Occurrence Generation (`src/hooks/useTasks.ts`, `src/utils/recurrence.ts`, `supabase/migrations/013_fix_recurrence_root_parent_and_idempotency.sql`)**
   - `toggleTaskComplete` guards with `inFlightToggles`, computes `nextDate` via `calculateNextDate` and `nextReminderTime` via `calculateNextReminderTime`, computes `parentId = task?.recurrence_parent_id || task?.id`, queries `tasks` for an existing child on `(recurrence_parent_id = parentId, date = nextDate)`, and calls `toggle_task_complete` RPC with `p_expected_version` and `p_next_task`.
   - In SQL (`013`), `toggle_task_complete` computes `v_root_parent_id := COALESCE(v_existing.recurrence_parent_id, p_id)`, verifies `p_completed AND NOT v_existing.completed AND p_next_task IS NOT NULL` and `NOT EXISTS (...)`, inserts the next occurrence with `recurrence_parent_id = v_root_parent_id`, and clones subtasks (`completed = false`) and `task_tags`.
5. **Reopening / Deleting**
   - Reopening (`completed = false`) emits an info toast (`Task reopened. Upcoming scheduled occurrence remains on your calendar.`) and leaves existing future occurrences intact.
   - Deleting an intermediate occurrence (`Gen 1`) deletes only `Gen 1`, leaving `root` and `Gen 2+` intact because `Gen 2+` points directly to `root.id`.

---

## 2. Confirmed Defects & Supporting Evidence

### Selected & Fixed Defects
1. **Broken Root-Parent Chain & Missing SQL Idempotency (`010_mutation_rpcs.sql:230-247` vs `useTasks.ts:554-567`)**
   - **Evidence:** `010_mutation_rpcs.sql:244` inserted `p_id` (the immediate task) as `recurrence_parent_id` instead of `COALESCE(v_existing.recurrence_parent_id, p_id)`. From Gen 2 onward, `Gen 2.recurrence_parent_id` pointed to `Gen 1.id` instead of `root.id`, breaking `useTasks.ts:565`'s root-parent idempotency query and causing `ON DELETE CASCADE` on `Gen 1` to wipe `Gen 2+`. Furthermore, `toggle_task_complete` lacked a `NOT v_existing.completed` and `NOT EXISTS` check in SQL.
   - **Fix:** Added backward-compatible migration `supabase/migrations/013_fix_recurrence_root_parent_and_idempotency.sql` replacing `public.toggle_task_complete`.
2. **UTC Date Shift in `Ctrl/Cmd+N` Shortcut (`src/pages/Planner.tsx:144`)**
   - **Evidence:** `handleAddTask(new Date().toISOString().split('T')[0])` used UTC date instead of local calendar date.
   - **Fix:** Replaced with `format(new Date(), 'yyyy-MM-dd')`.
3. **Broken Hermetic `toggle_task_complete` & `recurrence_parent_id` Filter in E2E Mock (`tests/e2e/utils.ts`)**
   - **Evidence:** `tests/e2e/utils.ts` previously returned `{ updated, spawned }` instead of a flat `Task` row, ignored `p_next_task` and `p_expected_version` (`PT409`), and did not filter `GET /rest/v1/tasks` by `recurrence_parent_id=eq.*` or `date=eq.*`.
   - **Fix:** Updated `tests/e2e/utils.ts` to match the real RPC contract and root-parent spawning/cloning semantics.

### Audit-Only Findings (Unmodified)
- **`priority` omitted in `010_mutation_rpcs.sql`**: `create_task`, `update_task`, and `toggle_task_complete` do not write `priority` (left unmodified to keep Milestone 5E strictly scoped to recurrence lifecycle).
- **Month-end anchor drift (`src/utils/recurrence.ts:19-21`)**: `addMonths` clamps `Jan 31 -> Feb 28`, so subsequent months compute from `Feb 28 -> Mar 28` (no separate anchor day column exists).
- **No `reminder_time` UI in `TaskModal`**: Preserved/date-synced on edit in `Planner.tsx`, not directly editable in `TaskModal`.

---

## 3. Files Modified & Created

- `supabase/migrations/013_fix_recurrence_root_parent_and_idempotency.sql` *(new)*
- `supabase/tests/recurrence_root_parent_idempotency_test.sql` *(new)*
- `scripts/wkly-ephemeral-db.sh` *(registered `recurrence_root_parent_idempotency_test.sql` in `cmd_run_tests`)*
- `src/pages/Planner.tsx` *(local date formatting in `Ctrl/Cmd+N`)*
- `tests/e2e/utils.ts` *(accurate `toggle_task_complete` RPC mock + `recurrence_parent_id` / `date=eq.*` REST filters)*
- `tests/e2e/workspace-preview.spec.ts` *(added Milestone 5E recurring-task E2E test + screenshots)*

---

## 4. Verification Summary (Distinguishing Test Layers)

### A. Real Local PostgreSQL 16 SQL Verification (`127.0.0.1:54329/wkly_test`)
Executed via `scripts/wkly-ephemeral-db.sh` (`provision`, `run-migrations`, `run-tests`, `stop`, `cleanup`):
- `recurrence_tenant_isolation_test.sql`: **PASSED** (Assertions 1–10).
- `atomic_reorder_rpc_test.sql`: **PASSED** (Assertions 1–14).
- `recurrence_root_parent_idempotency_test.sql`: **PASSED** (`ALL_RECURRENCE_SQL_TESTS_PASSED`), verifying:
  - Root -> Gen 1 -> Gen 2 preserves `recurrence_parent_id = root.id`.
  - Cloned subtasks reset `completed = false` and `task_tags` clone across generations.
  - Reopening and re-completing Gen 1 does not duplicate Gen 2.
  - Stale `p_expected_version` raises `PT409`.
  - Deleting intermediate Gen 1 leaves `root` and `Gen 2` intact.

### B. Unit Tests (Pure TypeScript, Offline)
- `bash ./scripts/run-unit-tests.sh recurrence`: **2 / 2 suites passed** (`src/utils/recurrence.test.ts` covering daily/weekly/biweekly/monthly, month-end clamping, leap-year Feb 29, Dec -> Jan, DST wall-clock preservation; `src/utils/recurrenceDataIntegrity.test.ts`).

### C. Browser E2E Verification (Hermetic In-Memory Mocks)
- `npm run test:workspace`: **3 passed (22.2s)** in `tests/e2e/workspace-preview.spec.ts`.
  - Verified weekly recurring task creation with checklist item, `toggle_task_complete` failure recovery, Root -> Gen 1 -> Gen 2 progression, reopen + re-complete idempotency (no duplicate Gen 2), edit-cancel preservation, and zero horizontal overflow at `1440x900` and `375x812`.
  - Screenshots saved under `docs/frontend-audit/milestone-5e/`:
    - `recurring-modal-desktop-1440.png`
    - `recurring-root-card-1440.png`
    - `recurring-gen1-next-week-1440.png`
    - `recurring-gen2-mobile-375.png`

### D. Full CI Gate
- `npm run ci:check`: **Passed** (exit `0` — 14 / 14 unit suites, `typecheck`, `lint`, `build`, `staging:check`).

### E. Hosted Supabase Integration
- **Unverified (prohibited by safety constraints; not executed against hosted Supabase).**

---

## 5. Remaining Limitations & Recommended Next Workstream
- `010_mutation_rpcs.sql` still omits `priority` across `create_task`, `update_task`, and `toggle_task_complete`.
- **Recommended next workstream:** Address `priority` persistence across `create_task`, `update_task`, and `toggle_task_complete` in a dedicated SQL migration + E2E test, and unify `useTags()` state across `Planner` and `TaskModal`.
