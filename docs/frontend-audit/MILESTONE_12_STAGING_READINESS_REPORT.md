# Milestone 12 — Supabase Staging Readiness & Hosted Verification Report (Phase A)

## 1. Phase A Verdict & Authorization Gate
- **Phase A Verdict:** **READY FOR STAGING** (local migrations, RLS SQL, Auth/Realtime client lifecycle, and `delete-account` Edge Function are statically verified and ready for controlled staging validation).
- **Phase B Status:** **NOT AUTHORIZED / NOT RUN** — No hosted Supabase connection, SQL execution, migration deployment, Auth/RLS/Realtime test, or account deletion has been performed.
- **Repository:** `/Users/anurag/Developer/wkly` (`chore/e2e-tests` @ `477327b`)

---

## 2. Five-Agent Phase A Audit Summary

### Agent A — Migration & Schema (`supabase/migrations/001`–`015`)
- **Status:** **VERIFIED LOCALLY** (static SQL & local harness tests).
- **Migration 015 (`015_fix_account_delete_outbox_fk.sql`):** Safely handles `auth.users` deletion lifecycle by guarding `emit_user_event()` with `IF p_user_id IS NULL THEN RETURN 0; END IF;` and `IF NOT EXISTS (SELECT 1 FROM auth.users WHERE id = p_user_id) THEN RETURN 0; END IF;` (`SET search_path = public, auth, pg_temp`, `SECURITY DEFINER`), preventing `23503` FK violations during `ON DELETE CASCADE`.
- **Gap:** No dedicated local SQL test for `015` cascade delete; requires staging verification.

### Agent B — RLS & Authorization (`supabase/migrations/`)
- **Status:** **VERIFIED LOCALLY** (static SQL).
- **Coverage:** All 6 user-owned tables (`tasks`, `subtasks`, `tags`, `task_tags`, `user_events`, `user_event_counters`) have `ENABLE ROW LEVEL SECURITY`. Direct DML (`INSERT`, `UPDATE`, `DELETE`, `TRUNCATE`) is revoked from `PUBLIC`, `anon`, and `authenticated` (`011_revoke_direct_dml.sql`), routing mutations through `SECURITY DEFINER` RPCs (`010`, `013`, `014`) with `auth.uid()` checks. `user_event_counters` has `REVOKE ALL` (`012`).

### Agent C — Authentication & Account Lifecycle (`AuthContext.tsx`, `Settings.tsx`, `Login.tsx`, `Register.tsx`, `UpdatePassword.tsx`)
- **Status:** **VERIFIED WITH MOCKS** (client validation, `authSeqRef` race protection, fail-closed Real→Demo switch, `Settings` error handling preventing false-positive deletion).
- **Requires Hosted Auth:** `signUp`, `signInWithPassword`, `resetPasswordForEmail`, `PASSWORD_RECOVERY` / PKCE, `updateUser({ email })`, `updateUser({ password })`, and `delete-account`.

### Agent D — Realtime & Database Events (`useTasks.ts`, `realtimeTasks.ts`, `009_user_events_outbox.sql`)
- **Status:** **VERIFIED WITH MOCKS** (`applyRealtimeEvent` reducer, `userId` dependency & cleanup in `useTasks.ts`).
- **Requires Hosted Staging:** `supabase_realtime` publication membership, `REPLICA IDENTITY` on `DELETE`, RLS enforcement over Realtime, and multi-client WebSocket convergence.

### Agent E — Edge Function & Deletion Safety (`supabase/functions/delete-account/index.ts`, `supabase/config.toml`)
- **Status:** **VERIFIED LOCALLY** (static review: `verify_jwt = true`, `withSupabase({ auth: 'user' })`, `userId` derived strictly from `ctx.userClaims?.sub`, `ctx.supabaseAdmin.auth.admin.deleteUser(userId)`).
- **Requires Hosted Staging:** Browser `OPTIONS` CORS preflight behavior via `supabase.functions.invoke` and end-to-end cascade deletion on a disposable account.

---

## 3. Current CI & Workspace E2E Baseline
- **`npm run ci:check`:** **Passed** (`18/18` unit suites, `tsc --noEmit`, `eslint . --max-warnings 0`, `vite build`, `staging:check` 5/5).
- **`npm run test:workspace`:** **17 passed, 0 failed** (`1.7m`).

---

## 4. Hosted Staging Verification Matrix (Phase B — NOT VERIFIED)

| Test ID | Area | Operation | Expected Result | Status |
|---|---|---|---|---|
| **STG-M15-01** | Migration 015 | Inspect `public.emit_user_event` definition in staging | Includes `auth.users` existence guard & `search_path = public, auth, pg_temp` | **NOT VERIFIED** |
| **STG-RLS-01** | RLS Isolation | User A & User B cross-tenant `SELECT` / `INSERT` / `UPDATE` / `DELETE` & `anon` | User A owns records; User B & `anon` denied | **NOT VERIFIED** |
| **STG-AUTH-01** | Supabase Auth | Sign up, sign in, sign out, password reset/update, email update | All flows succeed with valid tokens & error handling | **NOT VERIFIED** |
| **STG-RT-01** | Realtime | Multi-client `tasks`/`subtasks` changes & account switch | User A receives own events; User B isolated; old channel cleaned up | **NOT VERIFIED** |
| **STG-DEL-01** | Account Deletion | Delete disposable staging user with tasks/subtasks/tags via `delete-account` | `200 { success: true }`, CORS OK, cascade delete succeeds without `23503` | **NOT VERIFIED** |

---

## 5. Phase B Authorization Request
Before any Phase B hosted operation can begin, please explicitly confirm:
1. The exact Supabase staging project identity (project ref / URL).
2. That the selected project is definitely **not** production.
3. Authorization for read-only hosted inspection (schema, migrations, RLS, publication).
4. Authorization for controlled staging Auth/RLS/Realtime tests using disposable synthetic accounts.
5. Whether migration application (if `015` is not yet applied) and disposable-account deletion tests (`delete-account`) are separately authorized.
