# Milestone 11C — Accessibility, Mobile Ergonomics & Account Isolation Closure Report

## 1. Executive Summary
- **Verdict:** **ACCEPTED** — Secondary modal accessibility (`F-03`), mobile header ergonomics (`F-11`), and fail-closed Real-to-Demo account switching (`F-07`) have been implemented and verified.
- **Branch / HEAD:** `chore/e2e-tests` @ `477327b`
- **Verification:** `npm run test:workspace` (**17/17 passed**, `1.2m`) and `npm run ci:check` (**18/18** unit suites, `typecheck`, `lint`, `build`, `staging:check`).

## 2. Implementation Details
1. **Workstream A — Secondary Modal Accessibility (`F-03`, P1):**
   - `src/hooks/useModalFocusTrap.ts`
- `src/components/TaskCard.tsx`
- `src/components/DayColumn.tsx`
- `src/components/KeyboardShortcutsModal.tsx`: Added `role="dialog"`, `aria-modal="true"`, `aria-labelledby="keyboard-shortcuts-title"`, `aria-label="Close keyboard shortcuts"` + `aria-hidden="true"` on the close icon, and `focus-visible:ring-2`.
   - `src/components/TaskHistoryModal.tsx`: Added `role="dialog"`, `aria-modal="true"`, `aria-labelledby="task-history-title"`, `dark:text-gray-400` on subtitle, `aria-label="Close task history"`, and `focus-visible:ring-2`.
   - `src/components/OnboardingTour.tsx`: Added `role="dialog"`, `aria-modal="true"`, `aria-label="Welcome tour"`.
   - `src/hooks/useModalFocusTrap.ts`: Created shared focus-trap hook handling initial focus placement, `Tab`/`Shift+Tab` containment, `Escape` closing, and focus restoration to the invoking element on close; wired into `KeyboardShortcutsModal.tsx`, `TaskHistoryModal.tsx`, and `OnboardingTour.tsx`.
2. **Workstream B — TaskCard & DayColumn Contrast (`F-04`, P1):**
   - `src/components/TaskCard.tsx`: Upgraded drag-handle, history, and delete icon buttons from `text-gray-400` + `opacity-60` to `text-gray-600 dark:text-gray-400` (WCAG 2.2 AA >= 4.5:1 on white/dark).
   - `src/components/DayColumn.tsx`: Upgraded task count badge from `text-gray-400 dark:text-gray-500` to `text-gray-500 dark:text-gray-400`.
3. **Workstream C — Mobile Ergonomics (`F-11`, P2):**
   - `src/pages/Planner.tsx`: Hid `user?.email` on `< sm` (`hidden sm:block text-gray-500 dark:text-gray-400`) to reclaim vertical space on `320×700` and `375×812` mobile headers.
3. **Workstream D — Fail-Closed Real-to-Demo Account Switch (`F-07`, P2):**
   - `src/contexts/AuthContext.tsx`: Replaced `await supabase.auth.signOut().catch(() => {})` with explicit error handling: if `signOutError` is returned, `signIn` returns `{ data: null, error }` and does **not** call `setDemoSession()`.

## 3. Files Changed
- `src/hooks/useModalFocusTrap.ts`
- `src/components/TaskCard.tsx`
- `src/components/DayColumn.tsx`
- `src/components/KeyboardShortcutsModal.tsx`
- `src/components/TaskHistoryModal.tsx`
- `src/components/OnboardingTour.tsx`
- `src/pages/Planner.tsx`
- `src/contexts/AuthContext.tsx`
- `docs/frontend-audit/MILESTONE_11C_ACCESSIBILITY_MOBILE_ISOLATION_REPORT.md`

## 4. Deferred Findings (Unchanged)
- `F-09` (Offline queue executor), `F-12` (P3 polish), and hosted Supabase verification gates.

## 5. Exact Verification Results
- `npm run test:workspace` → **17 passed, 0 failed** (`1.9m`)
- `npm run ci:check` → **Passed** (`18/18` unit suites, `tsc --noEmit`, `eslint`, `vite build`, `staging:check` 5/5)
