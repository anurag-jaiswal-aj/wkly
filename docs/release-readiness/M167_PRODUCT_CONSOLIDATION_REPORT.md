# M167 — Product Consolidation & Cross-Feature Experience Quality Report

- **Date:** 2026-12-20
- **Worktree:** `/path/to/wkly-preview` (detached HEAD: `6171895a6aed8d367531a55de7a9f025e31d2b51`)
- **Original repository:** `/path/to/wkly` (untouched)
- **Screenshot evidence:** `docs/frontend-audit/m167/` (2 screenshots, both inspected)

---

## 1. Initial Repository State

- Verified `wkly-preview` at `6171895` with all M158–M166.1 work preserved.
- Verified `/path/to/wkly` untouched (`HEAD 373f768`, 57 status entries).
- No commits, pushes, resets, cleans, stashes, rebases, merges, or hosted Supabase operations performed.

## 2. Product-Wide Findings & Prioritized Changes

Addressing the two genuine M166.1 partial-implementation findings without introducing duplicate stores or engines:
1. **Task dependency discoverability (`TaskModal.tsx` + `Planner.tsx`):** Dependency management previously existed only in `ProjectsView.tsx`. Added an optional **Dependencies** section directly inside `TaskModal` (for existing tasks), reusing `addTaskDependency`, `removeTaskDependency`, and `getTaskDependencyStatus` from `projectsAndGoals.ts`.
2. **Project milestone timeline visualization (`ProjectsView.tsx`):** Upgraded the Milestones section from a flat divider list to a chronological vertical timeline rail with status dots (filled for completed, rose for overdue, outlined for upcoming/no-date), explicit status badges (`DONE`, `OVERDUE`, `UPCOMING`, `NO DATE`), and deterministic date-then-order sorting.

## 3. Dependency UX Improvements

- Shows existing prerequisite chips (`Depends on: <title>`) with `×` remove button and strike-through styling for completed prerequisites.
- Displays a monochrome `Blocked` badge when any prerequisite is incomplete.
- Provides an accessible `<select id="task-dependency-select" aria-label="Add prerequisite task">` dropdown and `role="alert"` error feedback for circular-dependency rejection.
- Preserves existing `TaskModal` save/delete/template behavior and `ProjectsView` dependency controls.

## 4. Milestone Presentation Improvements

- Chronological vertical timeline rail (`before:` connector) in `ProjectsView.tsx`.
- Deterministic sorting: dated milestones ascending by ISO `targetDate`, followed by undated milestones by `orderIndex`.
- Clear status badges (`Done`, `Overdue`, `Upcoming`, `No date`) using existing monochrome + semantic rose tokens.

## 5. Exact Files Changed

- `src/components/TaskModal.tsx`
- `src/pages/Planner.tsx`
- `src/components/ProjectsView.tsx`
- `docs/frontend-audit/m167/projects-milestone-timeline-1280.png`
- `docs/frontend-audit/m167/taskmodal-dependencies-1280.png`
- `docs/release-readiness/M167_PRODUCT_CONSOLIDATION_REPORT.md`

## 6. Browser Verification Evidence

- **`projects-milestone-timeline-1280.png`:** Verified `Product Launch` (`ON TRACK`), vertical timeline rail, `UPCOMING` badges, and chronological dates (`2026-12-23`, `2027-01-03`, `2027-01-10`).
- **`taskmodal-dependencies-1280.png`:** Verified `Edit Task` modal opens cleanly and `#task-dependency-select` adds a `Depends on:` chip with **0** console errors and **0** `pageerror` exceptions.

## 7. Unit, CI, and E2E Results

- `npm run ci:check`: **PASS** (`43/43` unit suites, `tsc --noEmit`, `eslint --max-warnings 0`, `vite build`, `staging:check 7/7`)
- `git diff --check`: **PASS**
- Full Chromium Playwright E2E (`npx playwright test --project=chromium --retries=0 --workers=2 --reporter=list`):
  - **`172 passed (3.7m), 0 failed, 0 skipped, 0 retries`**

## 8. Known Limitations

- **Hosted Supabase staging (external blocker):** Hosted Auth/RLS/Edge Functions remain unverified (`ENOTFOUND`, no `.env.staging` / `.env.local`).
- **New-task dependencies:** `TaskModal` exposes dependency management for existing tasks (matching the existing `Project` selector pattern) because a task must have a persisted ID before being linked in `taskDependencies`.

Stopping after M167.
