# Wkly — Staging Configuration Checklist

- [ ] **1. Create Isolated Staging Project:** Provision dedicated Supabase project (separate from production).
- [ ] **2. Apply Migrations (`001`–`012`):** Run `001_initial_schema.sql` through `012_revoke_user_event_counters_select.sql` in strict numeric order.
- [ ] **3. Configure Staging Frontend Env:** Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` to staging values (never production; no `service_role` key).
- [ ] **4. Deploy Staging Frontend:** Run `npm run build` with SPA fallback routing to `/index.html`.
- [ ] **5. Configure Staging Auth URLs:** Set Site URL (`https://<YOUR_STAGING_DOMAIN>`) and Redirect URLs (`https://<YOUR_STAGING_DOMAIN>/**`) in Supabase Dashboard.
- [ ] **6. Create Isolated Test Accounts:** Provision disposable **Account A** and **Account B** (never real user accounts).
- [ ] **7. Run Check C (Read-only):** Execute `docs/hosted-verification/01-database-verification.sql` (A.5) and record `cron.job` / `job_run_details`.
- [ ] **8. Run Check D (Read-only + Dashboard):** Execute `docs/hosted-verification/check-d-permissions-auth.sql` (confirm Section 8 = 0 rows) and verify Dashboard Auth URLs.
- [ ] **9. Run Check A (Staging OCC):** Execute `docs/hosted-verification/02-postgrest-conflict-test.md` with Account A; verify HTTP `409` / `PT409`; clean up test task.
- [ ] **10. Run Check B (Staging Realtime):** Execute `docs/hosted-verification/03-realtime-isolation-test.md` with Accounts A & B; verify monotonic `seq` & zero cross-tenant delivery; clean up test tasks.
- [ ] **11. Record Evidence:** Update `docs/hosted-verification/05-evidence-and-signoff.md` and `docs/RELEASE_READINESS.md`.
