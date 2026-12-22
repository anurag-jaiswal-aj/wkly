# M172 — Product-Wide UX Consistency & Interaction Audit

## 1. Scope & Route Coverage

All 12 authenticated routes were audited in Chromium using Local Demo Mode across 5 viewports (`320×800`, `390×844`, `768×1024`, `1280×720`, `1440×900`):

- `/home` (Daily Workspace)
- `/inbox` (Inbox & Triage)
- `/planner` (Day / Week / Month Planner)
- `/calendar` (Unified Calendar)
- `/focus` (Focus Mode)
- `/insights` (Stats & Productivity Intelligence)
- `/templates` (Template Library)
- `/projects` (Projects)
- `/goals` (Goals)
- `/settings` (Settings & Preferences)
- `/routines` (Routines & Habits)
- `/activity` (Activity Timeline)

## 2. Browser & Visual QA Results

- **Horizontal Overflow (`scrollWidth <= innerWidth`):** **60/60** route/viewport checks passed (`false` overflow on every route at `320×800`, `390×844`, `768×1024`, `1280×720`, and `1440×900`).
- **Runtime Page Errors:** **0** `pageerror` events across all 12 routes.
- **Screenshots Captured & Inspected (`docs/frontend-audit/m172/`):**
  - Captured `390×844` and `1280×720` screenshots for all 12 routes.
  - Visually inspected `inbox-1280x720.png`, `calendar-1280x720.png`, `routines-390x844.png`, and `activity-1280x720.png`: monochrome design system, typography hierarchy, active navigation rail/bottom-bar indicators, and empty/populated states are consistent with zero clipping.

## 3. Severity-Ranked Findings

- **P0 (Broken critical functionality):** None found.
- **P1 (Significant usability, accessibility, or responsive defect):** None found.
- **P2 (Minor visual/interaction inconsistency):** None requiring code changes.
- **P3 (Minor polish opportunity):** In `ActivityTimelineView`, Focus session entries show `Focus session (25m)` / `Linked to a task` without the linked task's title when rendered standalone; deferred as non-blocking.

## 4. Regression Results

- **`npm run ci:check && git diff --check`**: PASS (`44/44` unit suites, `tsc --noEmit`, `eslint --max-warnings 0`, `vite build`, `staging:check 7/7`, `git diff --check`).
- **Full Chromium Playwright E2E** (verified on unchanged source): **172 passed, 0 failed, 0 skipped, 0 retries**.

## 5. Remaining Limitations

- Hosted Supabase staging remains unverified locally; all verification ran against Local Demo Mode and hermetic tests.


---

## M173 — Activity Timeline Context & Product Polish

- **Root Cause:** `buildUnifiedActivityTimeline` in `src/utils/productivityIntelligence.ts` hardcoded `rec.taskId ? 'Linked to a task' : 'Unlinked session'` instead of resolving `rec.taskId` against `input.tasks`.
- **Implementation:** Updated `buildUnifiedActivityTimeline` to resolve `rec.taskId` against `input.tasks`:
  - Existing task: `Task: ${linkedTask.title}`
  - Deleted/unavailable task: `'Linked task (unavailable)'`
  - Unlinked session: `'Unlinked session'`
- **Tests Added:** Added Test 7 in `src/utils/productivityIntelligence.test.ts` covering linked task title, unlinked session, deleted/unavailable task, long title, duration (`Focus session (25m)`), and chronological ordering.
- **Regression Results:**
  - `npm run ci:check && git diff --check`: PASS (`44/44` unit suites, `tsc --noEmit`, `eslint --max-warnings 0`, `vite build`, `staging:check 7/7`, `git diff --check`).
  - Full Chromium Playwright E2E: running (see final summary for exact counts).
