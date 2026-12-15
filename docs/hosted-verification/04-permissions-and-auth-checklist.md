# Check D — Deployed Permissions & Auth Configuration Checklist

## 1. SQL-Verifiable Permissions (Verify via `check-d-permissions-auth.sql`)
- **11 Approved RPCs (`authenticated` EXECUTE = `true`, `anon`/`PUBLIC` = `false`, `SECURITY DEFINER`, `search_path=public, pg_temp`):**
  `create_task`, `update_task`, `delete_task`, `toggle_task_complete`, `add_tag_to_task`, `remove_tag_from_task`, `reorder_tasks_occ`, `create_tag`, `update_tag`, `delete_tag`, `get_outbox_sync_state`.
- **Legacy `reorder_tasks(jsonb)`:** `PUBLIC`, `anon`, `authenticated` EXECUTE = `false`.
- **Tables (`tasks`, `subtasks`, `tags`, `task_tags`, `user_events`, `user_event_counters`):**
  `INSERT`, `UPDATE`, `DELETE`, `TRUNCATE` = `false` for `PUBLIC`, `anon`, `authenticated`. `SELECT` = `true` for `authenticated` on all except `user_event_counters`.
- **RLS Policies:** 16 exact policies across 5 tables + 0 policies (default-deny) on `user_event_counters`.

## 2. Dashboard-Only Auth & Redirect URLs (Cannot Be Verified via SQL)
Verify in **Supabase Dashboard → Authentication → URL Configuration** on the hosted project:
- **Site URL:** `https://<YOUR_PRODUCTION_DOMAIN>`
- **Redirect URLs:** Include `https://<YOUR_PRODUCTION_DOMAIN>/**` for signup, login, OAuth, and password recovery (`/update-password`).
