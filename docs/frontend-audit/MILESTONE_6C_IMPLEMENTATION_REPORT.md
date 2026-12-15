# Milestone 6C — Calendar Interaction Integrity and Regression Coverage Report

## 1. Audit Findings
Three independent read-only audits (Task Lifecycle, Drag-and-Drop, and State & Regression Coverage) were conducted across `Planner.tsx`, `DayView.tsx`, `WeekView.tsx`, `DayColumn.tsx`, `MonthView.tsx`, `TaskCard.tsx`, `TaskModal.tsx`, `useTasks.ts`, `dndUtils.ts`, and `workspace-preview.spec.ts`.

## 2. Interaction Contract

| User action | Expected behavior |
|---|---|
| Create from Day View | `TaskModal` receives active day's `yyyy-MM-dd`; created task appears in Day, Week, and Month views |
| Create from Week View | `TaskModal` receives clicked column's `yyyy-MM-dd`; created task appears across views |
| Create from Month View | `TaskModal` receives clicked cell's `yyyy-MM-dd`; created task appears across views |
| Edit task | Existing title, description, date, priority, recurrence, subtasks, and tags are populated |
| Cancel edit | Original task remains unchanged |
| Change task date | Task moves to the new date across Day, Week, and Month views |
| Complete / reopen task | `aria-checked` and completion styling update consistently across views |
| Delete task | `ConfirmDialog` gates deletion; confirming removes task from all views; RPC failure rolls back task |
| Move task between days (DnD) | Cross-column Week DnD and Month cell DnD persist date/order and increment local OCC `version` |
| Switch calendar views | Selected date (`weekStart`) and active filters (`High Priority`, `Sort: Priority`, `Today Only`, `Hide Completed`, `Tag`, `searchQuery`) remain consistent |

## 3. Confirmed Defects & Implementation Changes

### Fixed in Milestone 6C
1. **`src/hooks/useTasks.ts` — `reorderTasks` post-success OCC `version` sync:** `reorder_tasks_occ` increments `version` in PostgreSQL, but `reorderTasks` previously left local `version` stale, risking `PT409` on consecutive reorders or edits. Added local `version` increment on success when `viewScopeGeneration` matches.
2. **`src/hooks/useTasks.ts` — `createTask` duplicate-insertion guard:** Deduplicated `enrichedTask.id` before appending to `tasks` state so concurrent Realtime `INSERT` events cannot duplicate newly created tasks.
3. **`src/components/TaskModal.tsx` — Stale `selectedTags` race:** Synchronously initialized `selectedTags` to `task.tags || []` on open and reset `selectedTags` to `[]` in `handleClose`.

### Documented Limitations (Preserved Existing Architecture)
- `DayView` supports same-day timed/untimed DnD only (single day fetched/rendered).
- `WeekView` supports 7-day cross-column DnD only (no cross-week drop targets).
- `MonthView` `MonthTaskItem` does not expose an inline delete button (users delete from Day/Week/Search).
- Touch DnD (`TouchSensor` / `touch-action: none`) and `DayView` `TimeSlot` minute-level time prepopulation remain future enhancements.

## 4. Verification & CI Results
- **`npm run test:workspace`:** **11 passed (55.5s)** — covers Day/Week/Month task creation, edit+cancel, edit+save (title & date change), complete+reopen, delete+cancel/confirm, 3-view consistency, High Priority filter persistence across views, Week cross-day DnD, `delete_task` 500 rollback, and zero horizontal overflow at `1440x900`, `1280x800`, `768x1024`, `390x844`, and `375x812`.
- **Screenshots:** Saved under `docs/frontend-audit/milestone-6c/` (`day-task-created-1440.png`, `month-task-edited-1440.png`, `day-task-completed-1440.png`, `month-task-created-1440.png`, `week-dnd-1440.png`, `mobile-375.png`).
- **Environment distinction:** All browser tests run against the hermetic local Playwright/Supabase mock harness; hosted Supabase integration remains unverified in this environment.
