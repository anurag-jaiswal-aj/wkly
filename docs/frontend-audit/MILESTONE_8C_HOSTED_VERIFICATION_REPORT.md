# Milestone 8C — Hosted Supabase Verification and Release Sign-off Report

## 1. Executive Summary & Release Verdict

- **Release Verdict:** **Conditionally ready**
- **Hosted Access Blocker:** `supabase` CLI is not installed (`which supabase` → `supabase not found`), and no authenticated Supabase dashboard or CLI session is available in this environment. Per Milestone 8C safety rules, `.env` files were not inspected and no hosted Supabase operations were attempted.
- **Local Baseline:** All local checks pass (`npm run ci:check` — 18/18 unit suites, `typecheck`, `lint`, `build`, `staging:check`; `npm run test:workspace` — 15/15; disposable PG16 `wkly-ephemeral-db.sh` — all 15 migrations `001`–`015` and SQL suites passed).

## 2. Hosted Project Identity & Access Method
- **Project Identity:** `UNAVAILABLE` (no `supabase` CLI or authenticated session).
- **Access Method:** None available locally; requires operator execution via authenticated Supabase CLI or Supabase Dashboard SQL Editor.

## 3. Classification & Status of Hosted Checks A–D

| Check | Classification | Status | Procedure Reference |
|---|---|---|---|
| **A. PostgREST `PT409` → HTTP `409`** | Class 2 (Controlled Behavioral — requires isolated test account & task mutation) | `NOT VERIFIED` | `docs/hosted-verification/02-postgrest-conflict-test.md` |
| **B. Hosted Realtime Delivery** | Class 1 (Publication/RLS read-only) + Class 2 (Two-account behavioral test) | `NOT VERIFIED` | `docs/hosted-verification/03-realtime-isolation-test.md` |
| **C. 7-Day `pg_cron` Retention** | Class 1 (Read-only `cron.job` & `cron.job_run_details` inspection) | `NOT VERIFIED` | `docs/hosted-verification/01-database-verification.sql` (A.5) |
| **D. Deployed Permissions & Auth** | Class 1 (Read-only grants/RLS/Auth URL inspection) | `NOT VERIFIED` | `docs/hosted-verification/check-d-permissions-auth.sql` + `04-permissions-and-auth-checklist.md` |

## 4. Migration `015_fix_account_delete_outbox_fk.sql` Hosted Status
- **Hosted Status:** `NOT VERIFIED` / `NOT APPLIED` (Class 3 — schema change; not applied to hosted Supabase).
- **Implication:** Until `015_fix_account_delete_outbox_fk.sql` is applied to hosted Supabase, deleting a hosted user who owns root tasks will fail with FK violation `23503` in `emit_user_event`.

## 5. Evidence References & Next Actions
- `docs/hosted-verification/05-evidence-and-signoff.md` remains `NOT VERIFIED` for Checks A–D.
- **Recommended Next Actions (for Operator with Hosted Access):**
  1. Apply `supabase/migrations/015_fix_account_delete_outbox_fk.sql` to the target hosted Supabase project.
  2. Run Class 1 read-only checks (Check C `01-database-verification.sql` and Check D `check-d-permissions-auth.sql`) in the Supabase Dashboard SQL Editor.
  3. With explicit approval, run Class 2 behavioral checks (Check A `02-postgrest-conflict-test.md` and Check B `03-realtime-isolation-test.md`) using dedicated disposable test accounts, then record sanitized evidence in `docs/hosted-verification/05-evidence-and-signoff.md`.
