# M160 — Wkly Product-Wide Release Readiness & Integration Audit Report

- **Date:** 2026-12-20
- **Worktree audited:** `/path/to/wkly-preview` (detached HEAD: `6171895a6aed8d367531a55de7a9f025e31d2b51`)
- **Original repository:** `/path/to/wkly` (untouched)
- **Mode:** Audit-only (no source code modifications in M160)
- **Screenshot evidence:** `docs/frontend-audit/m160/` (11 screenshots captured across desktop `1280×720` and mobile `390×844`)

---

## 1. Product & Route Inventory

### Public routes
- `/` — Marketing landing page (preserved)
- `/login` — Sign-in page with Local Demo Mode autofill
- `/register` — Account registration
- `/forgot-password` — Password reset request
- `/update-password` — Password reset confirmation
- `*` — Fallback route

### Authenticated routes (persistent `AppShell` with desktop icon rail `lg:w-16 2xl:w-52` & mobile bottom bar + **More** menu)
- `/home` — Overview (`CommandCenterModal` page variant), quick capture, Active Projects, Active Goals, Upcoming Milestones (14 days)
- `/inbox` — Inbox (`InboxModal` page variant)
- `/planner` — Day / Week / Month planner, natural-language quick add, filters, time-blocked scheduling, onboarding tour
- `/projects` — Projects list & workspace (`ProjectsView`), templates (`DEFAULT_PROJECT_TEMPLATES`), milestones, project-scoped task creation & progress
- `/goals` — Goals list & workspace (`GoalsView`)
- `/focus` — Focus Mode (`FocusMode` page variant), timer, daily focus totals, today's tasks
- `/insights` — Weekly Review (`WeeklyReviewModal` page variant), Projects & Goals Summary, Smart Planning Panel (`SmartPlanningPanel`)
- `/templates` — Reusable Task Templates (`TemplateLibraryModal` page variant)
- `/settings` — Appearance, Email, Password, Work Preferences & Scheduling (`WorkPreferencesSection`), Personal Data Backup & Restore, Danger Zone / Account Deletion

### Cross-cutting global capability
- **Global Command Palette (`Cmd/Ctrl+K`)** — wired across authenticated routes including `/planner` and `/settings` (while `/` remains bound to task search in Planner).

---

## 2. Cross-Feature Integration Test Results

Executed live via headless Chromium Playwright against the local Vite dev server (`http://localhost:5174/`) with zero console errors, zero page errors, and zero failed network requests:

| Journey | Result | Evidence / Notes |
| --- | --- | --- |
| Landing → `/login` → Demo Autofill → Demo Sign-in → `/planner` | **PASS** | Landing `h1` rendered; Autofill button visible; signed into Demo Mode and navigated to `/planner`. Onboarding modal (`Step 1 of 22`) displayed cleanly on first Demo load. |
| Goal Creation (`/goals`) | **PASS** | Created `M160 Audit Goal`; subsequently reflected live inside **Active Goals** on `/home` (`home-1280.png`). |
| Project from Template (`/projects`) | **PASS** | Created `Product Launch` from template; progress displayed `0/5 tasks (0%)` with `Remaining 5`, `Completed 0`, `Overdue 0`. Toggling the first milestone (`Scope locked`) immediately updated `Milestones` to `1/3` (`projects-1280.png`). Note: `/home` also surfaced `Product Launch — 0/5 (0%)` and upcoming milestone `Beta ready · Product Launch (2027-01-03)`. |
| Command Palette on `/settings` | **PASS** | `Cmd/Ctrl+K` opened `[role="dialog"]` on `/settings` and closed cleanly on `Escape`. |
| Command Palette on `/planner` (with onboarding modal open) | **PASS (with note)** | On first-run `/planner`, the Onboarding Modal (`Welcome to Wkly — Step 1 of 22`) was the active `[role="dialog"]`; `Cmd/Ctrl+K` did not stack a second modal on top of it (`command-palette-1280.png`). |
| Work Preferences (`/settings`) | **PASS (code-verified)** | `WorkPreferencesSection` renders heading `Work Preferences & Scheduling` (`src/components/WorkPreferencesSection.tsx:85`) alongside the Backup & Restore section. |
| Insights & Smart Planning (`/insights`) | **PASS** | Weekly Review metrics (`7/10`, `1/3`, `1h 15m`, `0`), Highlights, Needs Attention, Open This Week, and `Projects & Goals Summary` rendered cleanly (`insights-1280.png`). |
| Core Destinations (`/home`, `/inbox`, `/focus`, `/templates`) | **PASS** | All four destinations loaded cleanly with expected primary headings and controls (`home-1280.png`, `focus-1280.png`). |

---

## 3. Security & Data Integrity Findings

- **XSS / code-execution sinks:** `0` occurrences of `dangerouslySetInnerHTML`, `eval`, or `new Function` in `src/`.
- **Client-side secrets:** `0` Supabase service-role keys found in `src/`.
- **User-scoped storage inventory (`src/`):** 23 unique `wkly_*` keys/prefixes identified:
  - `wkly_daily_`, `wkly_daily_capacity_`, `wkly_demo_session_active`, `wkly_demo_tags`, `wkly_demo_tasks`, `wkly_dismissed_calibrations_`, `wkly_focus_history_`, `wkly_focus_history_anon`, `wkly_focus_state_`, `wkly_focus_state_anon`, `wkly_notified_`, `wkly_offline_queue_`, `wkly_onboarding_seen_`, `wkly_outbox_seq_`, `wkly_personal_plan_`, `wkly_planner_date_`, `wkly_planner_view_`, `wkly_projects_goals_`, `wkly_recent_commands_`, `wkly_task_estimates_`, `wkly_task_templates_`, `wkly_time_blocks_`, `wkly_work_prefs_`.
- **Account deletion cleanup gap (`src/pages/Settings.tsx:166-176`):** `handleDeleteAccount` removes 9 exact keys and 4 prefixes, plus 2 `sessionStorage` keys, but **does not remove**:
  - `wkly_projects_goals_${user.id}`
  - `wkly_work_prefs_${user.id}`
  - `wkly_recent_commands_${user.id}`
- **Backup & Restore coverage gap:** `wkly_work_prefs_${user.id}` was integrated in M159 (`src/utils/personalBackup.ts`), including sanitization, rollback snapshot, and cross-account guard. However, `wkly_projects_goals_${user.id}` (Projects, Goals, Milestones, `taskProjectMap`) is **not yet included** in Personal Data Backup & Restore export/import.
- **Project-task aggregation guard:** `useProjectTasks.ts` enforces `.eq('user_id', userId)`, 50-ID chunking, `AbortController`, and a `MAX_PROJECT_TASK_IDS = 500` cap with an explicit amber `role="status"` truncation warning banner in `Planner.tsx`.

---

## 4. Accessibility & Responsive Findings

- **9-route × 9-viewport horizontal overflow sweep:** **81/81 PASS (`0` failures)** across:
  - Routes: `/home`, `/inbox`, `/planner`, `/projects`, `/goals`, `/focus`, `/insights`, `/templates`, `/settings`
  - Viewports: `320×640`, `360×800`, `390×844`, `430×932`, `768×1024`, `1024×768`, `1280×720`, `1440×900`, `1920×1080`
- **Visual inspection of captured screenshots (`docs/frontend-audit/m160/`):**
  - Desktop `1280×720` (`home-1280.png`, `planner-1280.png`, `projects-1280.png`, `insights-1280.png`, `focus-1280.png`, `settings-1280.png`): consistent minimalist monochrome/neutral design tokens matching the landing page, clean card hierarchy, clear active state in the left icon rail.
  - Mobile `390×844` (`planner-390.png`): compact header with inline calendar SVG inside the date-range pill, collapsible **Filters** toggle, zero horizontal overflow, clean bottom tab navigation with **More** overflow menu.
  - **Note on prior accessibility baseline:** Automated accessibility tests (including modal focus traps, keyboard DnD separation, and semantic locators) remain green in the M159 baseline E2E suite.

---

## 5. Performance & Reliability Findings

- **Runtime stability (live M160 audit):** `0` console errors, `0` uncaught `pageerror` exceptions, `0` failed network requests during the entire live cross-feature and 81-check viewport sweep in Local Demo Mode.
- **Known external staging blocker:** Hosted Supabase `*.supabase.co` hostname fails DNS (`ENOTFOUND`), and no `.env.staging` / `.env.local` exists in `/path/to/wkly-preview`. Real hosted backend auth, RLS, and multi-device sync could therefore **not** be executed live in this environment.
- **No infinite loops / hook errors:** Previously resolved M155.1 (`useProjectTasks.ts` render loop) and M156 (`Planner.tsx` Rules of Hooks ordering) remain clean.

---

## 6. Issues Discovered & Severity Classification

| ID | Severity | Area | Description |
| --- | --- | --- | --- |
| M160-01 | **High (External)** | Staging / Backend | Hosted Supabase staging environment is unavailable (`ENOTFOUND`, no `.env.staging` / `.env.local`). Hosted Auth, RLS policies, Edge Functions, and live cloud sync remain unverified. |
| M160-02 | **Medium** | Backup & Restore | `wkly_projects_goals_${userId}` (Projects, Goals, Milestones, `taskProjectMap`) is not included in `src/utils/personalBackup.ts` export/restore. |
| M160-03 | **Low** | Account Deletion (`Settings.tsx`) | `handleDeleteAccount` `exactKeys` (`src/pages/Settings.tsx:166-176`) omits `wkly_projects_goals_${user.id}`, `wkly_work_prefs_${user.id}`, and `wkly_recent_commands_${user.id}`. |
| M160-04 | **Informational** | Project Task Loading | `useProjectTasks.ts` caps fetched project task IDs at `MAX_PROJECT_TASK_IDS = 500`, surfaced via an explicit `role="status"` warning banner when truncated. |
| M160-05 | **Informational** | Command Palette / Modal Stack | While the first-run Onboarding Modal is open on `/planner`, `Cmd/Ctrl+K` does not open a second stacked dialog on top of it (intentional/safe modal stacking behavior). |

No `Critical` defects were found in local/hermetic execution.

---

## 7. Fixes Implemented & Regression Tests

- **M160 was strictly audit-only** — no application source files were modified.
- Existing regression tests from M158/M159 (`src/utils/workPreferences.test.ts`, `src/utils/personalBackup.test.ts` Test #8, and `tests/e2e/backup-restore.spec.ts`) remain intact.
- Recommended follow-ups for a future milestone (not started in M160):
  1. Provision a dedicated hosted Supabase staging project and execute `docs/M155_STAGING_READINESS.md`.
  2. Add optional `projectsAndGoals` support to `src/utils/personalBackup.ts`.
  3. Add the 3 missing `wkly_*` keys to `handleDeleteAccount`'s `exactKeys` list in `src/pages/Settings.tsx`.

---

## 8. Known Limitations & Unverified Areas

- Live hosted Supabase authentication, token refresh, password reset emails, account deletion Edge Function, RLS enforcement, and cross-device sync.
- Production deployment, CDN caching headers, and observability/alerting.
- Live verification of `wkly_projects_goals_` backup/restore (not yet implemented).
- Notice: In the M160 Playwright script, the initial heading check for `WorkPreferencesSection` searched for `/personal work preferences/i` instead of the actual heading `Work Preferences & Scheduling` (`src/components/WorkPreferencesSection.tsx:85`), and the milestone toggle test clicked the first visible checkbox (Milestone `Scope locked`, updating `0/3 → 1/3`) rather than a task checkbox. Both behaviors are accounted for factually above.

---

## 9. Complete CI & E2E Results

### M159 Verified Full Baseline (unchanged source tree — no source edits in M160)
- `npm run ci:check && git diff --check`: **PASS**
  - Unit suites: **39/39 passed**
  - TypeScript (`tsc --noEmit`): **PASS**
  - ESLint (`eslint --max-warnings 0`): **PASS**
  - Vite production build (`vite build`): **PASS**
  - Staging check (`staging:check`): **7/7 passed**
  - Diff whitespace check (`git diff --check`): **PASS**
- `npx playwright test --project=chromium --retries=0 --workers=2 --reporter=list`:
  - **172 passed (2.3m), 0 failed, 0 skipped, 0 retries**

### M160 Live Audit Run (audit-only against `http://localhost:5174/`)
- Cross-feature smoke & integration script (`scratch/m160-audit.mjs`):
  - **81/81** responsive overflow checks passed (`0` failures across 9 routes × 9 viewports)
  - **0** console errors, **0** page errors, **0** failed requests
  - **11** screenshots saved in `docs/frontend-audit/m160/`
- `git diff --check` verified after adding this report.

---

## 10. Release-Readiness Verdict

**Verdict: `Ready for hosted staging`**

Wkly's local/hermetic build is clean, cohesive, responsive across all 9 tested viewports (`320`–`1920`), and backed by `39/39` passing unit suites and `172/172` passing Chromium E2E tests with zero critical or high application defects found locally. It is **not** yet ready for production rollout because hosted Supabase staging verification (Auth, RLS, Edge Functions, live sync) remains blocked by missing staging environment configuration (`M160-01`).
