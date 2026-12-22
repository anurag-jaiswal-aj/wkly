# M168 — Final Product-Wide Reliability & Release Candidate Audit

- **Date:** 2026-12-20
- **Worktree:** `/path/to/wkly-preview` (detached HEAD: `6171895a6aed8d367531a55de7a9f025e31d2b51`)
- **Original repository:** `/path/to/wkly` (untouched)
- **Screenshot evidence:** `docs/frontend-audit/m168/` (`home-1280.png`, `calendar-390.png`)

---

## Executive Summary

Wkly's local/hermetic release candidate across M152–M167 is **verified, cohesive, and stable**: **43/43** unit suites pass, **172/172** Chromium E2E tests pass (`0` retries, `2.4m`), **108/108** responsive viewport checks (`320`–`1920` across all 12 authenticated routes) pass with **0** overflow failures, and live browser backup/restore roundtrips preserve Projects, Goals, Task Dependencies, Work Preferences, Habits, and Routines under active-user isolation.

**Critical local defects:** None (`0`).  
**External release blocker:** Hosted Supabase staging remains unavailable (`.env.local` / `.env.staging` absent; hosted `*.supabase.co` DNS `ENOTFOUND`). Hosted Auth, RLS, Edge Functions, and live cloud sync cannot be verified in this environment.  
**Recommended next step:** Provision a hosted Supabase staging project and execute `docs/M155_STAGING_READINESS.md` before production rollout.

---

## Repository & Safety

- **Preview worktree:** `/path/to/wkly-preview` (`6171895`, `111` status entries preserved, `git diff --check` clean).
- **Original repository:** `/path/to/wkly` (`373f768`, `57` status entries — **completely untouched**).
- **Operations confirmed NOT performed:** No commits, pushes, resets, cleans, stashes, rebases, merges, branch switches, deployments, or hosted Supabase mutations.

---

## Audit Findings

| ID | Severity | Status | Area | Finding & Evidence |
| --- | --- | --- | --- | --- |
| M168-01 | **High (External)** | Confirmed | Hosted Staging | No `.env.local` / `.env.staging`; hosted Supabase DNS `ENOTFOUND`. Hosted Auth, RLS, `delete-account` Edge Function, and live Realtime remain unverified. |
| M168-02 | **Informational** | Confirmed | Security Scan | `0` occurrences of `dangerouslySetInnerHTML`, `eval(`, `new Function`, or `service_role` in `src/`. |
| M168-03 | **Informational** | Confirmed | Project Aggregation | `useProjectTasks.ts` enforces `.eq('user_id', userId)` and `MAX_PROJECT_TASK_IDS = 500` with explicit `role="status"` truncation banner. |

---

## Cross-Feature Verification

Verified live in headless Chromium against `http://localhost:5174/` (server stopped cleanly afterward):
- **Demo login → `/routines` (Habit creation) → `/projects` (Project from template) → `/settings` (Export Backup JSON → wipe localStorage → Replace Restore) → `/routines` (restored `M168 Audit Habit`):** **PASS** (`hasPg: true`, `hasHr: true`, `habitRestored: true`).
- **Home (`home-1280.png`):** `RECOMMENDED NEXT ACTION` (`Scope locked` milestone due `2026-12-23`), `Daily Capacity` bar, `Today's Open Tasks`.
- **Calendar (`calendar-390.png`):** Clean mobile agenda with zero horizontal overflow, filter pills, and bottom navigation.

---

## Data Integrity

- **Backup categories (`src/utils/personalBackup.ts`):** `personalPlans`, `taskEstimates`, `dailyCapacities`, `focusHistory`, `dismissedCalibrations`, `taskTemplates`, `timeBlocks`, `workPreferences` (M159), `projectsAndGoals` including `taskDependencies` (M161/M166), and `habitsAndRoutines` (M163).
- **Account deletion (`src/utils/accountCleanup.ts`):** Removes all 13 exact `localStorage` keys, 4 `localStorage` prefixes, and 2 `sessionStorage` keys for the deleted `userId` while preserving other users, Demo Mode, anonymous fallback, and unrelated browser storage.

---

## Reliability

Verified via existing unit & E2E suites (`43/43` unit, `172/172` E2E):
- Offline queue persistence, replay ordering, transient vs permanent classification, and account-switch isolation.
- OCC `p_expected_version` sequencing, PT409 conflict recovery, field-level optimistic rollback, and view-scope fencing.

---

## Performance

- Route-level code splitting active (`ActivityTimelineView` `3.47 kB`, `UnifiedCalendarView` `21.63 kB`, `ProjectsView` `27.51 kB`, `RoutinesView` `27.03 kB`, `TaskModal` `37.38 kB`).
- Derived projections (`unifiedCalendar`, `productivityIntelligence`, `smartPlanner`) memoized via `useMemo`.
- **0** console errors and **0** `pageerror` exceptions during live 12×9 sweep.

---

## Accessibility & Responsive Quality

- **108 / 108** horizontal overflow checks passed (`320`, `375`, `390`, `430`, `768`, `1024`, `1280`, `1440`, `1920` across all 12 authenticated routes: `/home`, `/inbox`, `/planner`, `/calendar`, `/projects`, `/goals`, `/routines`, `/focus`, `/insights`, `/activity`, `/templates`, `/settings`).
- Both `home-1280.png` and `calendar-390.png` inspected visually.

---

## Final Verification

- `npm run test:unit`: **43 / 43 suites passed**
- `npm run typecheck`: **PASS**
- `npm run lint`: **PASS (`--max-warnings 0`)**
- `npm run build`: **PASS**
- `npm run staging:check`: **PASS (`7/7`)**
- `git diff --check`: **PASS**
- Full Chromium Playwright E2E (`npx playwright test --project=chromium --retries=0 --workers=2 --reporter=list`): **`172 passed (2.4m), 0 failed, 0 skipped, 0 retries`**

---

## Release Verdict

**Verdict: `Ready for hosted staging`**

Local verification is complete and green (`43/43` unit suites, `172/172` Chromium E2E, `108/108` responsive checks, `0` security sinks), but hosted Supabase validation (Auth, RLS, Edge Functions, live Realtime) remains required before production deployment.
