-- ==============================================================================
-- READ-ONLY VERIFICATION ONLY — DO NOT RUN MIGRATIONS, PURGE FUNCTIONS,
-- INSERT, UPDATE, DELETE, TRUNCATE, GRANT, OR REVOKE STATEMENTS.
-- ==============================================================================

-- A.1 Migration state
SELECT version, name
FROM supabase_migrations.schema_migrations
ORDER BY version ASC;

-- A.2 RPC catalog and security (10 approved RPCs + legacy reorder_tasks)
SELECT
  n.nspname AS schema,
  p.proname AS function_name,
  pg_get_function_identity_arguments(p.oid) AS args,
  p.prosecdef AS is_security_definer,
  p.proconfig AS search_path_config,
  pg_get_userbyid(p.proowner) AS owner,
  EXISTS (
    SELECT 1 FROM aclexplode(COALESCE(p.proacl, acldefault('f', p.proowner))) acl
    WHERE acl.grantee = 0 AND acl.privilege_type = 'EXECUTE'
  ) AS public_exec,
  has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_exec,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') AS auth_exec
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN (
    'create_task', 'update_task', 'delete_task', 'toggle_task_complete',
    'add_tag_to_task', 'remove_tag_from_task', 'reorder_tasks_occ',
    'create_tag', 'update_tag', 'delete_tag', 'get_outbox_sync_state', 'reorder_tasks'
  )
ORDER BY p.proname, args;

-- A.3 Table privileges (effective privileges for PUBLIC, anon, authenticated)
SELECT
  t.tablename,
  r.rolname,
  has_table_privilege(r.rolname, format('public.%I', t.tablename), 'SELECT') AS can_select,
  has_table_privilege(r.rolname, format('public.%I', t.tablename), 'INSERT') AS can_insert,
  has_table_privilege(r.rolname, format('public.%I', t.tablename), 'UPDATE') AS can_update,
  has_table_privilege(r.rolname, format('public.%I', t.tablename), 'DELETE') AS can_delete,
  has_table_privilege(r.rolname, format('public.%I', t.tablename), 'TRUNCATE') AS can_truncate
FROM (VALUES
  ('tasks'), ('subtasks'), ('tags'), ('task_tags'), ('user_events'), ('user_event_counters')
) AS t(tablename)
CROSS JOIN (VALUES ('anon'), ('authenticated')) AS r(rolname)
ORDER BY t.tablename, r.rolname;

-- A.4 RLS and tenant isolation
SELECT
  c.relname AS table_name,
  c.relrowsecurity AS rls_enabled,
  c.relforcerowsecurity AS rls_forced
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relname IN ('tasks', 'subtasks', 'tags', 'task_tags', 'user_events', 'user_event_counters')
ORDER BY c.relname;

SELECT
  tablename,
  policyname,
  roles,
  cmd,
  qual,
  with_check
FROM pg_policies
WHERE schemaname = 'public'
  AND tablename IN ('tasks', 'subtasks', 'tags', 'task_tags', 'user_events', 'user_event_counters')
ORDER BY tablename, policyname;

-- A.5 Retention function and pg_cron schedule (read-only)
SELECT
  p.proname,
  pg_get_function_identity_arguments(p.oid) AS args,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') AS auth_exec,
  has_function_privilege('service_role', p.oid, 'EXECUTE') AS service_role_exec
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public' AND p.proname = 'purge_expired_user_events';

SELECT extname, extversion FROM pg_extension WHERE extname = 'pg_cron';
SELECT jobid, schedule, command, nodename, database, active FROM cron.job;
SELECT jobid, status, return_message, start_time, end_time
FROM cron.job_run_details
ORDER BY start_time DESC
LIMIT 10;
