# Wkly — Staging Environment Setup Guide

> **Release Status:** `CONDITIONAL RELEASE` — Hosted Checks A–D remain `NOT VERIFIED` until executed against an isolated staging environment.

## 1. Architecture Overview
Wkly is a **client-side React + Vite Single Page Application (SPA)** (`package.json`) with **no custom backend server**. The browser connects directly to Supabase over HTTPS/WSS via `@supabase/supabase-js` (`src/lib/supabase.ts`):
- **Database & RPCs:** PostgreSQL with RLS, 10 `SECURITY DEFINER` mutation RPCs (`007`, `010`), and direct DML revoked (`011`).
- **Auth:** Supabase Auth (email/password, optional OAuth, password recovery `/update-password`).
- **Realtime:** `postgres_changes` `INSERT` subscription on `public.user_events` (`tasks-changes-${user.id}`, filtered by `user_id=eq.${user.id}`) in `src/hooks/useTasks.ts`.

## 2. Staging vs. Development vs. Production Isolation

| Component | Development | Staging (Isolated) | Production |
|---|---|---|---|
| **Supabase Project** | Local CLI (`project_id = "wkly"`) | Dedicated hosted staging project | Dedicated hosted production project |
| **Database** | Local PostgreSQL | Isolated staging PostgreSQL | Production PostgreSQL |
| **Auth Users** | Local dev accounts | Isolated disposable test accounts (A & B) | Real user accounts |
| **Frontend URL** | `http://localhost:5173` | `https://<YOUR_STAGING_DOMAIN>` | `https://<YOUR_PRODUCTION_DOMAIN>` |
| **Credentials** | Local config | Staging `VITE_SUPABASE_URL` & `VITE_SUPABASE_ANON_KEY` | Production `VITE_SUPABASE_URL` & `VITE_SUPABASE_ANON_KEY` |
| **Realtime** | Local | Staging `supabase_realtime` | Production `supabase_realtime` |

**Rule:** Never share production database credentials, `service_role` keys, or real user accounts with staging.

## 3. Staging Project Creation
1. Create a new, dedicated Supabase project for staging (e.g., `wkly-staging`) in the Supabase Dashboard.
2. Record the staging **Project URL** and **Publishable Anon Key** (obtained from **Project Settings → API**).
3. Do **not** commit `.env` files or paste `service_role` keys into frontend builds.

## 4. Environment Variable Inventory (Names Only)

| Variable | Purpose | Timing | Visibility | Staging vs. Prod |
|---|---|---|---|---|
| `VITE_SUPABASE_URL` | Target Supabase project HTTPS URL (`src/lib/supabase.ts:3`) | Build-time (`vite build`) | Public | **Must differ** (staging URL) |
| `VITE_SUPABASE_ANON_KEY` | Supabase publishable anon key (`src/lib/supabase.ts:4`) | Build-time (`vite build`) | Public | **Must differ** (staging key) |

No `SUPABASE_SERVICE_ROLE_KEY` is referenced by the frontend application.

## 5. Frontend Deployment Configuration
- **Build command:** `npm run build` (`tsc && vite build`)
- **Output directory:** `dist/`
- **SPA Routing:** Configure your static host (Vercel/Netlify/Cloudflare Pages) to rewrite all routes to `/index.html` so `/update-password` and auth callbacks resolve cleanly.
- **Environment:** Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` to the **staging** project values in your hosting provider's staging/preview environment.

## 6. Migration Deployment Order (`001`–`012`)
Apply `supabase/migrations/` in strict numeric order on the fresh staging database:
1. `001_initial_schema.sql` — `tasks`, `subtasks`, initial RLS
2. `002_add_task_columns.sql` — recurrence, reminder, `order_index` columns
3. `003_tags.sql` — `tags`, `task_tags`, RLS
4. `004_realtime_publication.sql` — `supabase_realtime` publication
5. `005_subtasks_realtime_and_compatibility.sql` — `task_tags` dual-ownership & `UPDATE` `WITH CHECK`
6. `006_recurrence_tenant_isolation_and_realtime_subtasks.sql` — recurrence-parent ownership & `subtasks` realtime
7. `007_atomic_reorder_rpc.sql` — `reorder_tasks` (legacy)
8. `008_subtask_ownership_and_versioning.sql` — optimistic concurrency `version`
9. `009_user_events_outbox.sql` — `user_events`, `user_event_counters`, `purge_expired_user_events`
10. `010_mutation_rpcs.sql` — 10 `SECURITY DEFINER` RPCs
11. `011_revoke_direct_dml.sql` — revokes direct DML from `PUBLIC`, `anon`, `authenticated` & revokes legacy `reorder_tasks(jsonb)`
12. `012_revoke_user_event_counters_select.sql` — revokes `SELECT` (and all privileges) on `user_event_counters` from `PUBLIC`, `anon`, `authenticated`

## 7. Authentication & OAuth Configuration (Supabase Dashboard)
In **Supabase Dashboard → Authentication → URL Configuration** on the **staging** project:
- **Site URL:** `https://<YOUR_STAGING_DOMAIN>`
- **Redirect URLs:** `https://<YOUR_STAGING_DOMAIN>/**` (covers signup, login, OAuth callbacks, and `/update-password`).
- **Email Auth:** Enable Email/Password sign-in; configure email confirmation as required for staging testing.
- **OAuth (if enabled):** Register staging callback URLs (`https://<YOUR_STAGING_PROJECT_REF>.supabase.co/auth/v1/callback`) with your OAuth provider.

## 8. Realtime Configuration
- Migrations `004`, `006`, and `009` add `tasks`, `subtasks`, and `user_events` to `supabase_realtime`.
- `src/hooks/useTasks.ts` subscribes to `postgres_changes` `INSERT` on `public.user_events` with `filter: user_id=eq.${user.id}` on channel `tasks-changes-${user.id}`, tracking monotonic `seq` and catching up on visibility/reconnect.

## 9. Isolated Test-Account Plan
Create two dedicated, disposable staging accounts (never real user accounts):
- **Account A:** Used for **Check A** (PostgREST `PT409` → HTTP `409`) and **Check B** (Realtime delivery & isolation).
- **Account B:** Used for **Check B** (two-tenant Realtime isolation).
- **Cleanup:** Delete disposable test tasks via the Wkly UI after Checks A and B. Do **not** manually delete `user_events` outbox history.

## 10. Staging Smoke Test & Hosted Verification Sequence
1. Run offline validator locally: `node scripts/validate-hosted-verification.mjs`
2. Deploy staging frontend + migrations `001`–`011`.
3. Execute hosted checks in order:
   - **Check C (Read-only):** [01-database-verification.sql](./hosted-verification/01-database-verification.sql) (Section A.5)
   - **Check D (Read-only + Dashboard):** [check-d-permissions-auth.sql](./hosted-verification/check-d-permissions-auth.sql) + [04-permissions-and-auth-checklist.md](./hosted-verification/04-permissions-and-auth-checklist.md)
   - **Check A (Controlled staging mutation):** [02-postgrest-conflict-test.md](./hosted-verification/02-postgrest-conflict-test.md)
   - **Check B (Controlled staging mutation):** [03-realtime-isolation-test.md](./hosted-verification/03-realtime-isolation-test.md)
4. Record sanitized evidence in [05-evidence-and-signoff.md](./hosted-verification/05-evidence-and-signoff.md).

## 11. Troubleshooting & Security Checklist
- **409 not returned in Check A:** Verify `010_mutation_rpcs.sql` is applied and `update_task` raises `PT409`.
- **Realtime timeout in Check B:** Verify `user_events` is in `supabase_realtime` and RLS `SELECT` policy `"Users can view their own events"` is active.
- **Security:** Confirm `check-d-permissions-auth.sql` Section 8 returns `0` rows, `service_role` key is never in client env, and staging/production projects are completely separate.
