# Wkly — Release Readiness & Hosted Verification Runbook

## A. Local Verification Commands
All local checks must pass (`exit 0`) before any hosted deployment:
- **Lint:** `npm run lint` (ESLint with `--max-warnings 0`)
- **Unit & Concurrency Tests:** `npm run test:unit` (12 suites including `outboxSync.test.ts`, `calendarGrid.test.ts`, `dndUtils.test.ts`, `taskRollback.test.ts`, `realtimeTasks.test.ts`, `ephemeralHarnessGuards.test.ts`)
- **TypeScript:** `npx tsc --noEmit`
- **Production Build:** `npm run build`
- **Local CI Gate:** `npm run ci:check` (runs `test:unit`, `typecheck`, `lint`, `build`, `staging:check`; see `.github/workflows/ci.yml` for the full PR gate including PG16 migrations `001`–`012`)
- **Disposable PG16 Harness:**
  - `WKLY_ALLOW_EPHEMERAL_DB=1 ./scripts/wkly-ephemeral-db.sh provision`
  - `WKLY_ALLOW_EPHEMERAL_DB=1 ./scripts/wkly-ephemeral-db.sh run-migrations`
  - `WKLY_ALLOW_EPHEMERAL_DB=1 ./scripts/wkly-ephemeral-db.sh run-tests`
  - `WKLY_ALLOW_EPHEMERAL_DB=1 ./scripts/wkly-ephemeral-db.sh cleanup`

## B. Migration Deployment Order (`001`–`012`)
1. Apply `001_initial_schema.sql` through `012_revoke_user_event_counters_select.sql` in strict numeric order.
2. **Precondition:** Frontend RPC cutover (Phases 5.1–5.8) must be deployed before `011_revoke_direct_dml.sql`, because `011` revokes `INSERT, UPDATE, DELETE, TRUNCATE` on `tasks`, `subtasks`, `tags`, `task_tags`, `user_events`, and `user_event_counters` from `PUBLIC, anon, authenticated`.
3. **Rollback:** If an emergency rollback of `011` is required, re-grant `INSERT, UPDATE, DELETE` only as a temporary mitigation while reverting the frontend.

## C. Hosted Verification Matrix (Operator-Controlled)

Current Release Verdict: **CONDITIONAL RELEASE** (all four hosted checks are `NOT VERIFIED`).

| Check | What Is Verified | What Is Not Verified | Required Access | Procedure / Artifact | Expected Result | Evidence Required | Status |
|---|---|---|---|---|---|---|---|
| **A. PostgREST `PT409` → HTTP `409`** | `update_task` RPC `PT409` in PG16 | Hosted PostgREST `PT409` → HTTP `409` mapping | Isolated hosted test account + API | [02-postgrest-conflict-test.md](./hosted-verification/02-postgrest-conflict-test.md) | HTTP `409` with `code: 'PT409'` | Sanitized `curl` response | `NOT VERIFIED` |
| **B. Realtime Delivery & Isolation** | `user_events` trigger & RLS in PG16 | Live Supabase Realtime delivery & tenant isolation | Two isolated hosted test accounts | [03-realtime-isolation-test.md](./hosted-verification/03-realtime-isolation-test.md) | Own `INSERT` + monotonic `seq`; zero cross-tenant | Browser A/B observation | `NOT VERIFIED` |
| **C. 7-Day `pg_cron` Retention** | `purge_expired_user_events` function | Hosted `pg_cron` job schedule & execution | Hosted SQL Editor (read-only) | [01-database-verification.sql](./hosted-verification/01-database-verification.sql) | `cron.job` active & `job_run_details` clean | `cron.job` + `job_run_details` output | `NOT VERIFIED` |
| **D. Permissions & Auth Config** | Migrations `001`–`011` in PG16 | Hosted grants, RLS, and Dashboard Auth URLs | Hosted SQL Editor + Supabase Dashboard | [check-d-permissions-auth.sql](./hosted-verification/check-d-permissions-auth.sql) & [04-permissions-and-auth-checklist.md](./hosted-verification/04-permissions-and-auth-checklist.md) | Section 8 = 0 rows + Auth URLs match | Section 8 output + Dashboard check | `NOT VERIFIED` |

## D. Operator Verification & Staging Kit
- [STAGING_SETUP_GUIDE.md](./STAGING_SETUP_GUIDE.md) (isolated staging architecture, env vars, migrations `001`–`011`, Auth/Realtime, and test-account plan)
- [STAGING_CONFIGURATION_CHECKLIST.md](./STAGING_CONFIGURATION_CHECKLIST.md) (operator checklist for staging setup)
- [check-d-permissions-auth.sql](./hosted-verification/check-d-permissions-auth.sql) (primary read-only Check D SQL verification & Section 8 mismatch summary)
- [01-database-verification.sql](./hosted-verification/01-database-verification.sql) (read-only SQL catalog, privilege, RLS, and `pg_cron` checks)
- [02-postgrest-conflict-test.md](./hosted-verification/02-postgrest-conflict-test.md) (`PT409` → HTTP `409` `curl` test)
- [03-realtime-isolation-test.md](./hosted-verification/03-realtime-isolation-test.md) (Two-account `user_events` Realtime isolation test)
- [04-permissions-and-auth-checklist.md](./hosted-verification/04-permissions-and-auth-checklist.md) (Deployed grants & Auth redirect URLs)
- [05-evidence-and-signoff.md](./hosted-verification/05-evidence-and-signoff.md) (Evidence collection & release sign-off)

## E. Release Decision Criteria
- **PRODUCTION READY:** Local suite passes AND all 4 hosted checks in Section C are verified.
- **CONDITIONAL RELEASE:** Local suite passes, hosted checks pending operator execution.
- **BLOCKED:** Any local security, correctness, or build check fails.
