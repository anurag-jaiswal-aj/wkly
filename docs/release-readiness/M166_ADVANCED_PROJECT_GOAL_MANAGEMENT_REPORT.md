# M166 — Advanced Project & Goal Management Report

- **Date:** 2026-12-20
- **Worktree:** `/path/to/wkly-preview` (detached HEAD: `6171895a6aed8d367531a55de7a9f025e31d2b51`)
- **Original repository:** `/path/to/wkly` (untouched)
- **Screenshot evidence:** `docs/frontend-audit/m166/` (2 screenshots, both inspected)

---

## 1. Initial Repository State & Safety Verification

- Verified `wkly-preview` at `6171895` with all M158–M165.1 work preserved.
- Verified `/path/to/wkly` untouched (`HEAD 373f768`, 57 status entries).
- No commits, pushes, resets, cleans, stashes, rebases, merges, or hosted Supabase operations performed.

## 2. Architecture & Data-Model Decisions

- Extended `ProjectsGoalsState` in `src/utils/projectsAndGoals.ts` with optional `taskDependencies?: Record<string, string[]>` (`taskId -> prerequisiteTaskIds[]`).
- Reused Wkly's existing `ProjectsGoalsState` persistence (`wkly_projects_goals_${userId}`), `personalBackup.ts` (`sanitizeProjectsGoalsState`), and `accountCleanup.ts` (`clearUserLocalData`) — zero duplicate stores, zero hosted DB migrations.

## 3. Implemented Features

- **Task Dependencies:**
  - `addTaskDependency(state, taskId, prerequisiteTaskId)` with self-dependency rejection and DFS circular-dependency rejection (`A -> B -> C -> A`).
  - `removeTaskDependency(state, taskId, prerequisiteTaskId)`
  - `getTaskDependencyStatus(state, taskId, tasksById)` & `getBlockedTaskIds(state, tasks)`: ignores deleted/missing prerequisites and automatically unblocks when prerequisites are completed.
- **Project Health & Execution Insights:**
  - `computeProjectHealth(project, tasks, state, todayStr)` returning `on_track`, `at_risk`, `blocked`, `idle`, or `completed` with factual reasons (e.g., `1 blocked task`). Never penalizes projects for having no deadline or being intentionally idle.
- **ProjectsView UI:**
  - Project Health badge (`BLOCKED`, `AT RISK`, `ON TRACK`, `IDLE`, `COMPLETED`) + factual reasons in Project Progress card.
  - Inline task dependency chips (`Depends on: ...` with `×` remove), `Blocked (N)` badge, `+ Depends on...` selector, and `role="alert"` circular-dependency error banner.

## 4. Planning Integration

- `computeRecommendedNextAction` in `src/utils/productivityIntelligence.ts` now excludes tasks in `getBlockedTaskIds(projectsGoals, ...)` when recommending `overdue_high` or `unscheduled_high` next actions.

## 5. Backup/Restore & Account Cleanup

- `sanitizeProjectsGoalsState` validates/sanitizes `taskDependencies` (filters prototype-unsafe keys, deduplicates, strips self-dependencies).
- `personalBackup.ts` automatically exports, validates, restores, and rolls back `taskDependencies` inside `projectsAndGoals` while preserving backward compatibility with backups omitting `taskDependencies`.
- `accountCleanup.ts` already removes `wkly_projects_goals_${userId}` on account deletion.

## 6. Unit & E2E Coverage

- **Unit tests:** Added Test #7 in `src/utils/projectsAndGoals.test.ts` covering self-dependency rejection, circular-dependency rejection, completion unblocking, deleted-prerequisite handling, `getBlockedTaskIds`, and `computeProjectHealth` (`blocked`, `on_track`, `idle`).
- **Unit suite total:** **43 / 43 suites passed**
- **Full Chromium Playwright E2E (`--retries=0 --workers=2`):** **`172 passed (3.9m), 0 failed, 0 skipped, 0 retries`**

## 7. CI & Responsive QA Results

- `npm run ci:check`: **PASS** (`43/43` unit suites, `tsc --noEmit`, `eslint --max-warnings 0`, `vite build`, `staging:check 7/7`)
- `git diff --check`: **PASS**
- **Live browser QA (`docs/frontend-audit/m166/`):**
  - Created `Product Launch` from template, added dependency, verified `Blocked (1)` and `BLOCKED` project health badge (`projects-dependencies-1280.png`).
  - Checked `/projects` and `/goals` across `320`, `390`, `768`, `1280`, `1920`: **0** overflow failures, **0** console errors, **0** `pageerror` exceptions.

## 8. Known Limitations

- **Hosted Supabase staging (external blocker):** Hosted Auth/RLS/Edge Functions remain unverified (`ENOTFOUND`, no `.env.staging` / `.env.local`).
- **SmartPlanner `blockedTaskIds`:** `computeRecommendedNextAction` skips blocked tasks; `SmartPlanningPanel` / `generateSchedulingSuggestions` can optionally be passed `blockedTaskIds` in a future refinement.

## 9. Exact Files Changed

- `src/utils/projectsAndGoals.ts`
- `src/utils/projectsAndGoals.test.ts`
- `src/components/ProjectsView.tsx`
- `src/utils/productivityIntelligence.ts`
- `docs/frontend-audit/m166/projects-dependencies-1280.png`
- `docs/frontend-audit/m166/projects-390.png`
- `docs/release-readiness/M166_ADVANCED_PROJECT_GOAL_MANAGEMENT_REPORT.md`

Stopping after M166.

---

## 10. M166.1 Acceptance Audit

### Acceptance Matrix

| Area | Criterion | Status | Evidence / Notes |
| --- | --- | --- | --- |
| **A. Task dependencies** | Create & remove dependencies in UI | **PASS** | `ProjectsView.tsx` (`+ Depends on...` select & `×` remove button); verified live (`blockedShown: true`). |
| | Reject self-dependencies | **PASS** | `addTaskDependency` (`projectsAndGoals.ts`); unit tested in `projectsAndGoals.test.ts` Test #7. |
| | Reject circular dependencies | **PASS** | DFS cycle check (`createsDependencyCycle`) + `role="alert"` banner in `ProjectsView.tsx`; unit tested. |
| | Display blocked & blocking relationships | **PASS** | `Blocked (N)` badge + `Depends on: <title>` chips in `ProjectsView.tsx`. |
| | Completed prerequisites unblock tasks | **PASS** | `getTaskDependencyStatus` unblocks when `prereq.completed === true`; unit tested in Test #7. |
| | Deleted prerequisites do not leave stale blocks | **PASS** | Missing `tasksById.get(prereqId)` skipped cleanly; unit tested in Test #7. |
| | Cross-project / task-experience visibility | **PARTIAL** | Dependencies are managed inside `ProjectsView.tsx`; `TaskModal.tsx` does not yet render a separate dependency editor. |
| | Blocked tasks excluded from immediate recommendations | **PASS** | `computeRecommendedNextAction` filters out `getBlockedTaskIds(...)` in `productivityIntelligence.ts`. |
| **B. Milestones & timelines** | Create, complete, delete milestones | **PASS** | `ProjectsView.tsx` (`handleAddMilestone`, checkbox toggle, delete icon); verified in M152–M166. |
| | Deterministic ordering & date boundaries | **PASS** | `sanitizeMilestonesWithStats` sorts by `orderIndex`; ISO `YYYY-MM-DD` dates normalized. |
| | Project timeline visualization | **PARTIAL** | Milestones appear on `/calendar` (`MS` events) and Home (`Upcoming Milestones`), but `ProjectsView` shows a list rather than a separate Gantt/timeline chart. |
| **C. Goal breakdown & progress** | Associate multiple projects & show progress | **PASS** | `GoalsView.tsx` + `computeGoalProgress` (no double-counting; safe unlinking on `deleteProjectSafe`/`deleteGoalSafe`). |
| **D. Project health** | `on_track`, `at_risk`, `blocked`, `idle`, `completed` | **PASS** | `computeProjectHealth` (`projectsAndGoals.ts`) + badge/reasons in `ProjectsView.tsx`; unit tested in Test #7; idle/paused not labeled unhealthy. |
| **E. Backup & lifecycle** | Export/restore/sanitize/rollback/cleanup | **PASS** | `taskDependencies` inside `ProjectsGoalsState` (`personalBackup.ts`, `accountCleanup.ts`); backward-compatible with older backups. |
| **F. Planning integration** | Respect preferences, no auto-rescheduling, OCC/PT409 | **PASS** | Zero auto-rescheduling; `npm run ci:check` (`43/43` unit) & `172/172` Chromium E2E pass. |

### Final Verification Results (M166.1)
- `npm run ci:check`: **PASS** (`43/43` unit suites, `tsc --noEmit`, `eslint --max-warnings 0`, `vite build`, `staging:check 7/7`)
- `git diff --check`: **PASS**
- Full Chromium Playwright E2E (`--retries=0 --workers=2`): **`172 passed (3.9m), 0 failed, 0 skipped, 0 retries`**
- Original repository `/path/to/wkly`: **untouched** (`HEAD 373f768`, 57 status entries).
- No commits, pushes, resets, cleans, or hosted Supabase operations performed.
- Stopping after M166.1.
