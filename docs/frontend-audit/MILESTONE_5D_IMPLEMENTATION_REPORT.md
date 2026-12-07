# Milestone 5D — Task Organization and Detail Experience Implementation Report

## 1. Preflight Audit Summary (All Four Organization Areas)

Three independent read-only subagent audits inspected tags, subtasks, priorities, and recurring tasks across `src/components/`, `src/pages/Planner.tsx`, `src/hooks/`, `src/utils/`, `src/lib/`, `supabase/migrations/`, and `tests/e2e/`.

### A. Tags (Audit Only + Test Harness Sync)
- **Existing capabilities:** `useTags` (`src/hooks/useTags.ts`), `TagPicker` (`src/components/TagPicker.tsx`) with search & inline creation across 10 `TAG_COLORS` (`src/utils/tagUtils.ts`), `Planner` single-tag `<select>` filter (`src/pages/Planner.tsx`), `TaskCard` contrast-aware tag pills, and atomic `create_task` / `update_task` / `toggle_task_complete` tag syncing in `010_mutation_rpcs.sql`.
- **Identified gaps:**
  - `Planner.tsx` and `TaskModal.tsx` instantiate separate `useTags()` hooks, so tags created inside `TaskModal` do not appear in `Planner`'s filter dropdown until reload.
  - No UI exposes `updateTag` / `deleteTag` despite existing RPCs.
  - Duplicate-tag creation errors in `TagPicker` are silently ignored and `Escape` in `TagPicker` bubbles to `TaskModal`.
  - No realtime subscription on `tags`/`task_tags`.

### B. Subtasks (Selected Implementation Target)
- **Existing capabilities:** `Subtask` model (`src/types/index.ts`), `TaskCard` progress bar + `completed/total` count (`src/components/TaskCard.tsx`), `TaskModal` checklist add/toggle/remove (`src/components/TaskModal.tsx`), `Planner.handleTaskEdit` subtasks query, and atomic `create_task` / `update_task` / `toggle_task_complete` RPC persistence.
- **Identified gaps:**
  - **No inline subtask title editing** in `TaskModal`: subtasks rendered as static `<span>` elements, forcing delete + re-add to fix typos.
  - **No subtask reordering** in `TaskModal` despite persisted `order_index`.
  - **`order_index` collision bug:** `removeSubtask` did not re-index remaining items while `addSubtask` assigned `order_index: subtasks.length`, producing duplicate `order_index` values after delete + add.
  - **Unstable React `key={index}`** inside `<AnimatePresence>` on checklist rows.
  - **Silent subtask fetch failure in `Planner.handleTaskEdit`:** ignored `{ error }` and set `taskSubtasks` to `[]`, risking silent checklist erasure on save.
  - **Missing optimistic `subtasks` state in `useTasks.ts`:** `createTask` and `updateTask` omitted `subtasks` locally until background `refetch` completed, and `updateTask` did not restore `subtasks` on RPC failure or propagate `data.version`.
  - **Duplicate `Escape` listener** in `Planner.tsx` bypassed `TaskModal`'s `saving` guard and sub-control `Escape` precedence.

### C. Priorities (Audit Only)
- **Existing capabilities:** `TaskModal` `! Low` / `!! Medium` / `!!! High` toggles, `QuickAddTask` NLP priority parsing (`src/utils/naturalLanguageParser.ts`), `TaskCard` priority border + badge, and `Planner` `!!! High Priority` toggle filter.
- **Identified gaps:**
  - `010_mutation_rpcs.sql` (`create_task`, `update_task`, `toggle_task_complete`) omits the `priority` column in SQL `INSERT`/`UPDATE` statements, so DB mutations fall back to default `'medium'` unless fixed in a future SQL migration.
  - No `medium`/`low` filter UI or priority sorting.

### D. Recurring Tasks (Audit Only)
- **Existing capabilities:** `TaskModal` recurrence selector (`none`, `daily`, `weekly`, `biweekly`, `monthly`), `TaskCard` recurrence badge, `calculateNextDate` / `calculateNextReminderTime` (`src/utils/recurrence.ts`, `src/utils/reminderUtils.ts`), and `toggle_task_complete` RPC cloning subtasks and `task_tags`.
- **Identified gaps:**
  - `toggle_task_complete` (`010_mutation_rpcs.sql:244`) sets `recurrence_parent_id = p_id` (immediate predecessor) rather than the root ID, breaking multi-generation parent lookup and causing `ON DELETE CASCADE` to delete downstream occurrences.
  - Monthly recurrence clamps `Jan 31 -> Feb 28 -> Mar 28`.
  - `Planner.handleTaskEdit` used `new Date(task.date)` (UTC midnight shift) when jumping from search.

---

## 2. Prioritization Rationale

**Subtask Lifecycle & Checklist Reliability** was selected because:
1. **High frequency & immediate user value:** Users regularly refine, reorder, and check off checklist items inside `TaskModal` and inspect progress on `TaskCard`.
2. **Concrete data-integrity & UX bugs without requiring DB migrations:** Fixing `order_index` collisions, unstable React keys, silent fetch fallback (`[]`), optimistic `subtasks` state/rollback, `Escape` handling, and inline editing/reordering resolves real data-loss and workflow friction strictly within the frontend and unit/E2E layers.
3. **Priority & Recurrence RPC fixes** (`010_mutation_rpcs.sql`) require database migrations, which are out of scope unless explicitly justified.

---

## 3. Implementation Details

### Files Changed
- `src/utils/subtaskUtils.ts` *(new)*: Pure, deterministic checklist utilities:
  - `toSubtaskDrafts`, `createSubtaskClientKey`, `reindexSubtasks`, `appendSubtaskDraft`, `removeSubtaskAt`, `moveSubtask`, `renameSubtaskAt`, `toSubtasksPayload`, `getSubtaskProgress`.
- `src/components/TaskModal.tsx`:
  - Stable `subtask.clientKey` keys inside `<AnimatePresence initial={false}>`.
  - Inline subtask title editing: click title to edit in an auto-focused input; `Enter` or blur commits trimmed non-empty titles (blank titles preserve the original); `Escape` cancels inline edit without closing `TaskModal`.
  - Move Up / Move Down buttons with inline SVG icons (preventing offline font-ligature layout squeeze) and sequential `order_index` normalization on add, remove, and move.
  - Cancellation guard (`active`) on async `getTaskTags(task.id)` load and `getSubtaskProgress` percentage display.
- `src/pages/Planner.tsx`:
  - `handleTaskEdit` uses `parseISO(task.date)` and falls back to `task.subtasks || []` with an error toast when the `subtasks` query errors.
  - Removed duplicate `isModalOpen` `Escape` branch from `Planner` so `TaskModal` owns modal `Escape` precedence and `saving` guard.
  - `handleSaveTask` uses `toSubtasksPayload` and avoids duplicate error toasts.
- `src/hooks/useTasks.ts`:
  - `createTask` attaches optimistic `subtasks` from `subtasksPayload` onto the inserted `Task`.
  - `updateTask` optimistically updates `subtasks`, rolls `subtasks` back on RPC failure, and propagates `data.version` on success.
- `src/utils/subtaskUtils.test.ts` *(new)* & `scripts/run-unit-tests.sh`:
  - Registered Suite 14/14 testing normalization, blank-title rejection, remove+add `order_index` collision prevention, bounded reordering, inline rename validation, payload stripping, and progress calculation.
- `tests/e2e/utils.ts`:
  - Added hermetic RPC handlers for `/create_task`, `/update_task`, `/delete_task`, and `/toggle_task_complete` so Playwright workspace tests exercise real `useTasks` RPC calls against in-memory state.
- `tests/e2e/workspace-preview.spec.ts`:
  - Updated MonthView overflow assertion (`+2 more`) now that `create_task` persists the created task in `state.tasks`.
  - Added E2E test covering subtask creation, optimistic `1/3` `TaskCard` progress, inline edit + `Escape` cancel, inline rename + `Enter` commit, Move Up reordering, removal (`0/2`), simulated `update_task` failure recovery, persisted order verification, and responsive screenshots.

---

## 4. Verification Results

### Initial Failures & Fixes
1. **Hermetic RPC mock gap (`tests/e2e/utils.ts`):** `create_task`/`update_task` initially fell through to a `200 {}` stub; resolved by implementing full in-memory RPC handlers.
2. **Offline font-ligature squeeze (`TaskModal.tsx`):** `arrow_upward` / `arrow_downward` / `close` Material Symbol text squeezed checklist titles in offline Playwright runs; resolved by replacing them with compact inline SVGs.
3. **Responsive hidden duplicate (`WeekView`):** `TaskCard` exists in both mobile (`lg:hidden`) and desktop (`hidden lg:grid`) containers; scoped Playwright selector with `:visible`.
4. **Animation frame timing (`modal-checklist-375x812.png`):** Initial mobile screenshot captured the Framer Motion spring fade-in mid-transition; resolved by asserting `toHaveCSS('opacity', '1')` on `[role="dialog"]` before viewport screenshots.

### Final Verification
- `bash ./scripts/run-unit-tests.sh subtaskUtils`: **1 / 1 suite passed** (6/6 assertions).
- `npm run test:workspace`: **2 passed (12.2s)** across `tests/e2e/workspace-preview.spec.ts`.
- `npm run ci:check`: **Passed** (14/14 unit suites, `typecheck`, `lint`, `build`, `staging:check`).

### Responsive Observations & Screenshots
All 5 target viewports passed with `hasOverflow === false`:
- `docs/frontend-audit/milestone-5d/modal-checklist-375x812.png`
- `docs/frontend-audit/milestone-5d/modal-checklist-430x932.png`
- `docs/frontend-audit/milestone-5d/modal-checklist-768x1024.png`
- `docs/frontend-audit/milestone-5d/modal-checklist-1366x900.png`
- `docs/frontend-audit/milestone-5d/modal-checklist-1440x900.png`
- `docs/frontend-audit/milestone-5d/modal-checklist-desktop-1440.png`
- `docs/frontend-audit/milestone-5d/planner-subtask-card-1440.png`

---

## 5. Remaining Limitations & Recommended Next Workstream

- **Remaining limitations:**
  - Subtasks cannot yet be toggled inline directly from `TaskCard` without opening `TaskModal` (no dedicated `toggle_subtask` RPC exists).
  - `010_mutation_rpcs.sql` still omits `priority` and uses immediate-parent `recurrence_parent_id`.
  - `Planner` and `TaskModal` still hold separate `useTags()` instances.
- **Recommended next workstream:** Add a targeted SQL migration + RPC update (`012_...`) for `priority` persistence and root `recurrence_parent_id` tracking, or lift `useTags()` into a shared context so tag creation in `TaskModal` immediately updates `Planner`'s tag filter.
