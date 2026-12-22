# M169 — Hosted Staging Provisioning & Supabase Integration Validation Report

- **Date:** 2026-12-21
- **Worktree:** `/path/to/wkly-preview` (detached HEAD: `6171895a6aed8d367531a55de7a9f025e31d2b51`)
- **Original repository:** `/path/to/wkly` (untouched)

---

## Executive Summary

- **Infrastructure status:** No hosted Supabase staging project or credentials are provisioned in this workspace.
- **Hosted staging connectivity:** `DNS_CHECK=ENOTFOUND` for the `VITE_SUPABASE_URL` hostname configured in `.env`.
- **Verified locally:** All 24 database migrations (`001`–`024`), `delete-account` Edge Function, `.env.staging.example` template, `npm run ci:check` (`43/43` unit suites, `staging:check 7/7`), and `172/172` Chromium E2E tests (mocked/local).
- **Remaining blockers:** Provisioning a dedicated hosted Supabase staging project, supplying authorized `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY`, executing migrations `001`–`024`, deploying `delete-account`, and running two-user hosted Auth/RLS/Realtime verification.

---

## Infrastructure

- **Files inspected:** `.env`, `.env.example`, `supabase/migrations/` (24 files), `supabase/functions/delete-account/index.ts`.
- **DNS check:** `DNS_CHECK=ENOTFOUND` (no credentials or URLs exposed).
- **Configuration prepared:** Created `.env.staging.example` with placeholder `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (no real secrets).

---

## Database & Migrations

- **Migration inventory:** `001_initial_schema.sql` through `024_tag_name_validation.sql` (24 ordered migrations covering tasks, subtasks, tags, realtime publications, OCC `reorder_tasks_occ` / mutation RPCs, `user_events` outbox, direct DML revocation, account-delete FK cascade, and tag ownership/validation).
- **Execution status:** **Not executed** on hosted Supabase (no staging project/authorization).

---

## Authentication, RLS, Edge Functions & Realtime

- **Authentication:** Verified locally/mocked across `172/172` Chromium E2E tests (`auth.spec.ts`, `demo-mode`, protected-route redirects). **Hosted authentication: unverified.**
- **Row Level Security (RLS):** Local/mocked cross-user isolation verified in E2E & unit tests. **Hosted two-account RLS verification: unverified.**
- **Edge Functions:** Inspected `supabase/functions/delete-account/index.ts` — enforces `withSupabase({ auth: 'user' })`, checks `ctx.userClaims?.sub`, calls `ctx.supabaseAdmin.auth.admin.deleteUser(userId)` relying on `ON DELETE CASCADE`, and returns generic `Failed to delete account` on error. **Hosted execution: unverified.**
- **Realtime:** Outbox & Realtime reconciliation verified in unit/mocked E2E tests (`outboxRecovery.test.ts`). **Live hosted Realtime: unverified.**

---

## Backup & Restore

- Local/browser backup & restore verified across all categories (`personalPlans`, `taskEstimates`, `dailyCapacities`, `focusHistory`, `dismissedCalibrations`, `taskTemplates`, `timeBlocks`, `workPreferences`, `projectsAndGoals` + `taskDependencies`, `habitsAndRoutines`) in `43/43` unit suites and M168 live browser roundtrip. **Hosted staging account roundtrip: unverified.**

---

## Regression

- `npm run test:unit`: **43 / 43 suites passed**
- `npm run typecheck`: **PASS**
- `npm run lint`: **PASS (`--max-warnings 0`)**
- `npm run build`: **PASS**
- `npm run staging:check`: **PASS (`7/7`)**
- `git diff --check`: **PASS**
- Full Chromium Playwright E2E (`npx playwright test --project=chromium --retries=0 --workers=2 --reporter=list`): **`172 passed (2.3m), 0 failed, 0 skipped, 0 retries`**

---

## Release Verdict

**Verdict: `Ready for hosted staging provisioning`**

The application, migrations (`001`–`024`), Edge Function (`delete-account`), `.env.staging.example`, and local regression suites (`43/43` unit, `172/172` Chromium E2E) are prepared, but hosted staging infrastructure and authorization are still missing.

### Required Next Steps (Manual Authorization)
1. Provision a dedicated Supabase staging project.
2. Supply `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in `.env.staging.local` (or CI secrets).
3. Authorize and apply `supabase/migrations/001`–`024` and deploy `supabase/functions/delete-account`.
4. Run two-account hosted Auth, RLS, Edge Function, and Realtime verification per `docs/M155_STAGING_READINESS.md`.
