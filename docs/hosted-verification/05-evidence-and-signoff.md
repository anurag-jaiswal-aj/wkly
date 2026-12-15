# Check E — Evidence Collection & Release Sign-off

| Check | Exact Environment | Date/Time | Operator | Preconditions | Procedure | Expected Result | Actual Result | Evidence Reference | Status (`PASS`/`FAIL`/`NOT VERIFIED`/`NOT APPLICABLE`) | Follow-up Action | Reviewer Sign-off |
|---|---|---|---|---|---|---|---|---|---|---|---|
| **A. PostgREST `PT409` → HTTP `409`** | | | | Isolated test account | `02-postgrest-conflict-test.md` | HTTP `409` + `PT409` | | | `NOT VERIFIED` | | |
| **B. Hosted Realtime Delivery** | | | | Two isolated test accounts | `03-realtime-isolation-test.md` | Own `user_events` `INSERT` + monotonic `seq`, zero cross-tenant | | | `NOT VERIFIED` | | |
| **C. 7-Day `pg_cron` Retention** | | | | Hosted SQL Editor | `01-database-verification.sql` (A.5) | `pg_cron` job active & succeeding | | | `NOT VERIFIED` | | |
| **D. Deployed Permissions & Auth** | | | | Hosted SQL Editor + Dashboard | `check-d-permissions-auth.sql` + `04-permissions-and-auth-checklist.md` | Section 8 = 0 rows + Auth URLs match | | | `NOT VERIFIED` | | |

### Check D Detailed Evidence
- **Verification Date & Timezone:** `<YYYY-MM-DD HH:MM TZ>`
- **Project Identifier (no secrets):** `<SUPABASE_PROJECT_REF>`
- **Operator:** `<NAME>`
- **SQL Script Used:** `docs/hosted-verification/check-d-permissions-auth.sql`
- **Expected Result:** 10 approved RPCs `SECURITY DEFINER` + `authenticated` EXECUTE; `reorder_tasks(jsonb)` revoked; 6 tables `INSERT`/`UPDATE`/`DELETE`/`TRUNCATE` revoked; `SELECT` + RLS active; Section 8 returns 0 rows; Auth Site URL & Redirect URLs match production domain.
- **Actual Result / Discrepancies:** `<PASTE SANITIZED OUTPUT OR "NONE">`
- **Recommended Remediation (if FAIL):** `<NONE OR ACTION>`

## Sign-off Criteria
- **PRODUCTION READY:** All 4 checks `PASS` with recorded evidence.
- **CONDITIONAL RELEASE:** One or more checks `NOT VERIFIED`, no confirmed blocker.
- **BLOCKED:** Any check `FAIL`s.
