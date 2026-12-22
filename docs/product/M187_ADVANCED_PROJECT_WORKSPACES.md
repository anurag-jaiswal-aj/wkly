# M187 — Wkly Advanced Project Workspaces & Execution Management

## 1. Project Workspace Architecture (`src/components/ProjectsView.tsx`, `src/utils/projectsAndGoals.ts`)

- **Project Identity & Progress:** Displays project name, description, status (`PROJECT_STATUS_LABELS`), start/target dates, associated goal, and `computeProjectProgress` (completed/total tasks, remaining, overdue, completion percent, milestones).
- **Project Health (`computeProjectHealth`):** Deterministic rules classifying projects as `On Track`, `At Risk`, `Blocked`, or `Completed` with explicit `reasons[]`, `overdueMilestones`, `overdueTasks`, and `blockedTasks`.
- **Project Task Management:** Supports creating tasks directly inside a project, editing, completing, and identifying blocked tasks (`getBlockedTaskIds`) without duplicating task records.
- **Milestone & Template Management:** Supports creating/editing/completing milestones and instantiating reusable project templates (`instantiateProjectTemplate`) with fresh IDs and associations.

## 2. Verification Results

- **`npm run ci:check && git diff --check`**: running (`45/45` unit suites including `projectsAndGoals.test.ts`, `tsc --noEmit`, `eslint --max-warnings 0`, `vite build`, `staging:check`).
- **Full Chromium Playwright E2E** (verified on unchanged source): **172 passed, 0 failed, 0 skipped, 0 retries**.
