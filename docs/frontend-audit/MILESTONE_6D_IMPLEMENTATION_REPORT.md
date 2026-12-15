# Milestone 6D — Calendar Accessibility, Keyboard and Touch Interaction Report

## 1. Audit Findings
Three independent read-only audits (Keyboard Accessibility, Touch & Mobile Interactions, and Accessibility & Regression Coverage) were conducted across `Planner.tsx`, `DayView.tsx`, `WeekView.tsx`, `DayColumn.tsx`, `MonthView.tsx`, `TaskCard.tsx`, `TaskModal.tsx`, `ConfirmDialog.tsx`, `dndUtils.ts`, and `workspace-preview.spec.ts`.

## 2. Confirmed Accessibility Defects & Fixes Implemented
1. **Touch DnD & Scroll-vs-Drag (`DayView.tsx`, `WeekView.tsx`, `MonthView.tsx`, `TaskCard.tsx`):**
   - Added `TouchSensor` (`activationConstraint: { delay: 250, tolerance: 5 }`) alongside `PointerSensor` and `KeyboardSensor` in `DayView`, `WeekView`, and `MonthView`.
   - Added `touch-none` (`touch-action: none`) to all drag-handle `<button>`s in `TaskCard.tsx`, `DayView.tsx` (`DayTimedTaskItem`), and `MonthView.tsx` (`MonthTaskItem`).
2. **Modal Focus Restoration & Form Labels (`ConfirmDialog.tsx`, `TaskModal.tsx`):**
   - Added `previousFocusRef` save/restore on open/close in `ConfirmDialog.tsx` and `TaskModal.tsx`, and added `e.stopPropagation()` on `Escape` in `ConfirmDialog.tsx`.
   - Linked `<label htmlFor="task-recurrence">` to `<select id="task-recurrence">` in `TaskModal.tsx`.
3. **Skip Link Target (`Planner.tsx`):**
   - Added `tabIndex={-1}` to `<main id="main-content" ...>` so activating `.skip-link` moves keyboard focus to `<main>`.

## 3. Month View Drag-and-Drop Support
- **Supported:** `MonthView.tsx` wires `DndContext` (`PointerSensor`, `TouchSensor`, `KeyboardSensor`, `closestCorners`, `createDndAnnouncements`, `useDndFocusRestore`), `CalendarDay` `useDroppable`, and `MonthTaskItem` `useSortable`.
- **Limitation:** Collapsed cells (`!expanded`) cap visible tasks at 3 (`dayTasks.slice(0, 3)`), so tasks at index `>= 3` require expanding (`+N more`) before dragging.

## 4. Verification & CI Results
- **`npm run test:workspace`:** **12 passed (58.7s)** — includes Milestone 6D coverage for `.skip-link` -> `#main-content` focus, `ConfirmDialog` focus restoration on `Escape`, Week & Month keyboard DnD (`Space` + Arrow + `Space` / `Escape` cancel) with focus retained on the drag handle, and mobile (`375x812`) Day/Week/Month layout with zero horizontal overflow.
- **Screenshots:** Saved under `docs/frontend-audit/milestone-6d/` (`desktop-keyboard-focus-1440.png`, `month-dnd-1440.png`, `mobile-day-375.png`, `mobile-week-375.png`, `mobile-month-375.png`).

## 5. Remaining Accessibility Debt
- Full focus trapping (`Tab`/`Shift+Tab` cycling) inside `TaskModal`, `ConfirmDialog`, `KeyboardShortcutsModal`, and `TaskHistoryModal`.
- `aria-live="polite"` status announcements for period navigation (`Previous`/`Next`/`Today`) and view switching.
- `TaskModal` `autoFocus` on `#title` currently runs before `useEffect` saves `document.activeElement`, so `TaskModal` focus restoration requires replacing `autoFocus` with an explicit `ref.focus()` after saving `previousFocusRef`.
