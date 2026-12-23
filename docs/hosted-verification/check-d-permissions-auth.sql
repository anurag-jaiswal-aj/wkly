-- ==============================================================================
-- Wkly — Check D: Deployed Permissions, RLS & Legacy RPC Verification
-- READ-ONLY VERIFICATION ONLY — DO NOT RUN MIGRATIONS, GRANT, REVOKE,
-- ALTER, CREATE, DROP, INSERT, UPDATE, DELETE, OR TRUNCATE STATEMENTS.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. RPC Existence, Exact Type-Only Signatures, and Unexpected Overloads
-- Uses oidvectortypes(p.proargtypes) for deterministic type-only comparison.
-- ------------------------------------------------------------------------------
WITH expected_rpcs(proname, arg_types) AS (
  VALUES
    ('create_task',          'jsonb, jsonb, uuid[]'),
    ('update_task',          'uuid, bigint, jsonb, jsonb, uuid[]'),
    ('delete_task',          'uuid, bigint'),
    ('toggle_task_complete', 'uuid, bigint, boolean, jsonb'),
    ('add_tag_to_task',      'uuid, uuid'),
    ('remove_tag_from_task', 'uuid, uuid'),
    ('reorder_tasks_occ',    'jsonb'),
    ('create_tag',           'text, text'),
    ('update_tag',           'uuid, text, text'),
    ('delete_tag',           'uuid'),
    ('get_outbox_sync_state','bigint, integer'),
    ('reorder_tasks',        'jsonb')
),
actual_rpcs AS (
  SELECT
    p.proname,
    oidvectortypes(p.proargtypes) AS arg_types,
    p.oid
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public'
    AND p.proname IN (SELECT proname FROM expected_rpcs)
)
SELECT
  COALESCE(e.proname, a.proname) AS function_name,
  e.arg_types AS expected_arg_types,
  a.arg_types AS actual_arg_types,
  CASE
    WHEN a.oid IS NULL THEN 'MISSING_EXPECTED_RPC'
    WHEN e.proname IS NULL THEN 'UNEXPECTED_OVERLOAD'
    ELSE 'OK'
  END AS signature_status
FROM expected_rpcs e
FULL OUTER JOIN actual_rpcs a
  ON a.proname = e.proname AND a.arg_types = e.arg_types
ORDER BY function_name, expected_arg_types, actual_arg_types;

-- ------------------------------------------------------------------------------
-- 2. SECURITY DEFINER and search_path
-- ------------------------------------------------------------------------------
SELECT
  p.proname AS function_name,
  oidvectortypes(p.proargtypes) AS arg_types,
  p.prosecdef AS is_security_definer,
  p.proconfig AS search_path_config
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN (
    'create_task', 'update_task', 'delete_task', 'toggle_task_complete',
    'add_tag_to_task', 'remove_tag_from_task', 'reorder_tasks_occ',
    'create_tag', 'update_tag', 'delete_tag', 'get_outbox_sync_state', 'reorder_tasks'
  )
ORDER BY p.proname, arg_types;

-- ------------------------------------------------------------------------------
-- 3. Function Owners, PUBLIC ACL (grantee = 0), and Effective EXECUTE Privileges
-- ------------------------------------------------------------------------------
SELECT
  p.proname AS function_name,
  oidvectortypes(p.proargtypes) AS arg_types,
  pg_get_userbyid(p.proowner) AS owner,
  EXISTS (
    SELECT 1
    FROM aclexplode(COALESCE(p.proacl, acldefault('f', p.proowner))) AS acl
    WHERE acl.grantee = 0 AND acl.privilege_type = 'EXECUTE'
  ) AS public_acl_exec,
  has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_exec,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') AS auth_exec
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN (
    'create_task', 'update_task', 'delete_task', 'toggle_task_complete',
    'add_tag_to_task', 'remove_tag_from_task', 'reorder_tasks_occ',
    'create_tag', 'update_tag', 'delete_tag', 'get_outbox_sync_state'
  )
ORDER BY p.proname, arg_types;

-- ------------------------------------------------------------------------------
-- 4. Legacy reorder_tasks(jsonb) Revocation
-- ------------------------------------------------------------------------------
SELECT
  p.proname AS function_name,
  oidvectortypes(p.proargtypes) AS arg_types,
  pg_get_userbyid(p.proowner) AS owner,
  EXISTS (
    SELECT 1
    FROM aclexplode(COALESCE(p.proacl, acldefault('f', p.proowner))) AS acl
    WHERE acl.grantee = 0 AND acl.privilege_type = 'EXECUTE'
  ) AS public_acl_exec,
  has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_exec,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') AS auth_exec
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public' AND p.proname = 'reorder_tasks';

-- ------------------------------------------------------------------------------
-- 5. Table Privileges Matrix (Schema-qualified to public; PUBLIC via grantee = 0)
-- ------------------------------------------------------------------------------
WITH target_tables(tablename) AS (
  VALUES ('tasks'), ('subtasks'), ('tags'), ('task_tags'), ('user_events'), ('user_event_counters')
)
SELECT
  t.tablename,
  pg_get_userbyid(c.relowner) AS owner,
  EXISTS (
    SELECT 1 FROM aclexplode(COALESCE(c.relacl, acldefault('r', c.relowner))) a
    WHERE a.grantee = 0 AND a.privilege_type = 'SELECT'
  ) AS public_acl_select,
  EXISTS (
    SELECT 1 FROM aclexplode(COALESCE(c.relacl, acldefault('r', c.relowner))) a
    WHERE a.grantee = 0 AND a.privilege_type IN ('INSERT', 'UPDATE', 'DELETE', 'TRUNCATE')
  ) AS public_acl_dml_or_truncate,
  has_table_privilege('anon', c.oid, 'SELECT') AS anon_select,
  (has_table_privilege('anon', c.oid, 'INSERT')
    OR has_table_privilege('anon', c.oid, 'UPDATE')
    OR has_table_privilege('anon', c.oid, 'DELETE')
    OR has_table_privilege('anon', c.oid, 'TRUNCATE')) AS anon_dml_or_truncate,
  has_table_privilege('authenticated', c.oid, 'SELECT') AS auth_select,
  has_table_privilege('authenticated', c.oid, 'INSERT') AS auth_insert,
  has_table_privilege('authenticated', c.oid, 'UPDATE') AS auth_update,
  has_table_privilege('authenticated', c.oid, 'DELETE') AS auth_delete,
  has_table_privilege('authenticated', c.oid, 'TRUNCATE') AS auth_truncate
FROM target_tables t
JOIN pg_namespace n ON n.nspname = 'public'
LEFT JOIN pg_class c ON c.relnamespace = n.oid AND c.relname = t.tablename
ORDER BY t.tablename;

-- ------------------------------------------------------------------------------
-- 6. RLS Enabled and Forced Status (Schema-qualified to public)
-- ------------------------------------------------------------------------------
SELECT
  t.tablename AS table_name,
  (c.oid IS NOT NULL) AS relation_exists,
  c.relrowsecurity AS rls_enabled,
  c.relforcerowsecurity AS rls_forced
FROM (VALUES ('tasks'), ('subtasks'), ('tags'), ('task_tags'), ('user_events'), ('user_event_counters')) AS t(tablename)
JOIN pg_namespace n ON n.nspname = 'public'
LEFT JOIN pg_class c ON c.relnamespace = n.oid AND c.relname = t.tablename
ORDER BY t.tablename;

-- ------------------------------------------------------------------------------
-- 7. RLS Policy Definitions
-- ------------------------------------------------------------------------------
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

-- ------------------------------------------------------------------------------
-- 8. Final Expected-vs-Actual Mismatch Summary
-- Expected: 0 rows returned. Any row returned is a deployment/security mismatch.
-- ------------------------------------------------------------------------------
WITH expected_rpcs(proname, arg_types, expect_secdef, expect_auth_exec) AS (
  VALUES
    ('create_task',          'jsonb, jsonb, uuid[], text',             true,  true),
    ('update_task',          'uuid, bigint, jsonb, jsonb, uuid[], text', true, true),
    ('delete_task',          'uuid, bigint',                           true,  true),
    ('toggle_task_complete', 'uuid, bigint, boolean, jsonb, text',     true,  true),
    ('add_tag_to_task',      'uuid, uuid',                             true,  true),
    ('remove_tag_from_task', 'uuid, uuid',                             true,  true),
    ('reorder_tasks_occ',    'jsonb',                                  true,  true),
    ('create_tag',           'text, text',                             true,  true),
    ('update_tag',           'uuid, text, text',                       true,  true),
    ('delete_tag',           'uuid',                                   true,  true),
    ('get_outbox_sync_state','bigint, integer',                        true,  true),
    ('reorder_tasks',        'jsonb',                                  false, false),
    ('upsert_workspace_state', 'text, jsonb, integer, bigint, text',   true,  true),
    ('batch_upsert_workspace_state', 'jsonb, text',                    true,  true),
    ('delete_workspace_state', 'text, bigint, text',                   true,  true),
    ('list_workspace_state',   'text[]',                               true,  true)
),
actual_rpcs AS (
  SELECT
    p.oid,
    p.proname,
    oidvectortypes(p.proargtypes) AS arg_types,
    p.prosecdef,
    p.proconfig,
    p.proacl,
    p.proowner
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public'
    AND p.proname IN (SELECT proname FROM expected_rpcs)
)
-- RPC mismatches
SELECT
  COALESCE(e.proname, a.proname) AS object_name,
  'secdef=' || e.expect_secdef || ', auth_exec=' || e.expect_auth_exec AS expected_value,
  COALESCE('secdef=' || a.prosecdef || ', auth_exec=' || has_function_privilege('authenticated', a.oid, 'EXECUTE'), '<missing>') AS actual_value,
  CASE
    WHEN a.oid IS NULL THEN 'missing_expected_rpc'
    WHEN e.proname IS NULL THEN 'unexpected_rpc_overload'
    WHEN a.prosecdef <> e.expect_secdef THEN 'wrong_security_definer'
    WHEN NOT ('search_path=public, pg_temp' = ANY (COALESCE(a.proconfig, ARRAY[]::text[]))) THEN 'missing_fixed_search_path'
    WHEN EXISTS (
      SELECT 1 FROM aclexplode(COALESCE(a.proacl, acldefault('f', a.proowner))) acl
      WHERE acl.grantee = 0 AND acl.privilege_type = 'EXECUTE'
    ) THEN 'public_acl_execute_leak'
    WHEN has_function_privilege('anon', a.oid, 'EXECUTE') THEN 'anon_execute_leak'
    WHEN has_function_privilege('authenticated', a.oid, 'EXECUTE') <> e.expect_auth_exec THEN 'wrong_authenticated_execute'
  END AS mismatch_reason
FROM expected_rpcs e
FULL OUTER JOIN actual_rpcs a
  ON a.proname = e.proname AND a.arg_types = e.arg_types
WHERE a.oid IS NULL
   OR e.proname IS NULL
   OR a.prosecdef <> e.expect_secdef
   OR NOT ('search_path=public, pg_temp' = ANY (COALESCE(a.proconfig, ARRAY[]::text[])))
   OR EXISTS (
     SELECT 1 FROM aclexplode(COALESCE(a.proacl, acldefault('f', a.proowner))) acl
     WHERE acl.grantee = 0 AND acl.privilege_type = 'EXECUTE'
   )
   OR has_function_privilege('anon', a.oid, 'EXECUTE')
   OR has_function_privilege('authenticated', a.oid, 'EXECUTE') <> e.expect_auth_exec

UNION ALL

-- Table & RLS enabled mismatches (schema-qualified to public)
SELECT
  t.tablename AS object_name,
  'rls=true, auth_select=' || t.expect_auth_select AS expected_value,
  COALESCE('rls=' || c.relrowsecurity || ', auth_select=' || has_table_privilege('authenticated', c.oid, 'SELECT'), '<missing>') AS actual_value,
  CASE
    WHEN c.oid IS NULL THEN 'missing_table'
    WHEN NOT c.relrowsecurity THEN 'rls_disabled'
    WHEN EXISTS (
      SELECT 1 FROM aclexplode(COALESCE(c.relacl, acldefault('r', c.relowner))) acl
      WHERE acl.grantee = 0 AND acl.privilege_type IN ('SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE')
    ) THEN 'public_acl_table_leak'
    WHEN has_table_privilege('anon', c.oid, 'SELECT')
      OR has_table_privilege('anon', c.oid, 'INSERT')
      OR has_table_privilege('anon', c.oid, 'UPDATE')
      OR has_table_privilege('anon', c.oid, 'DELETE')
      OR has_table_privilege('anon', c.oid, 'TRUNCATE') THEN 'anon_table_privilege_leak'
    WHEN has_table_privilege('authenticated', c.oid, 'INSERT')
      OR has_table_privilege('authenticated', c.oid, 'UPDATE')
      OR has_table_privilege('authenticated', c.oid, 'DELETE')
      OR has_table_privilege('authenticated', c.oid, 'TRUNCATE') THEN 'authenticated_dml_or_truncate_leak'
    WHEN has_table_privilege('authenticated', c.oid, 'SELECT') <> t.expect_auth_select THEN 'wrong_authenticated_select'
  END AS mismatch_reason
FROM (VALUES
  ('tasks',               true),
  ('subtasks',            true),
  ('tags',                true),
  ('task_tags',           true),
  ('user_events',         true),
  ('user_event_counters', false)
) AS t(tablename, expect_auth_select)
JOIN pg_namespace n ON n.nspname = 'public'
LEFT JOIN pg_class c ON c.relnamespace = n.oid AND c.relname = t.tablename
WHERE c.oid IS NULL
   OR NOT c.relrowsecurity
   OR EXISTS (
     SELECT 1 FROM aclexplode(COALESCE(c.relacl, acldefault('r', c.relowner))) acl
     WHERE acl.grantee = 0 AND acl.privilege_type IN ('SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE')
   )
   OR has_table_privilege('anon', c.oid, 'SELECT')
   OR has_table_privilege('anon', c.oid, 'INSERT')
   OR has_table_privilege('anon', c.oid, 'UPDATE')
   OR has_table_privilege('anon', c.oid, 'DELETE')
   OR has_table_privilege('anon', c.oid, 'TRUNCATE')
   OR has_table_privilege('authenticated', c.oid, 'INSERT')
   OR has_table_privilege('authenticated', c.oid, 'UPDATE')
   OR has_table_privilege('authenticated', c.oid, 'DELETE')
   OR has_table_privilege('authenticated', c.oid, 'TRUNCATE')
   OR has_table_privilege('authenticated', c.oid, 'SELECT') <> t.expect_auth_select

UNION ALL

-- Required RLS policy exactness & tenant-isolation check (detects missing, weakened, or unexpected policies)
SELECT * FROM (
WITH expected_rls_policies(tablename, policyname, cmd, permissive, roles, requires_qual, expected_qual, requires_with_check, expected_with_check) AS (
  VALUES
    -- public.tasks (001 + 006)
    ('tasks', 'Users can view their own tasks', 'SELECT', 'PERMISSIVE', ARRAY['public']::text[], true, '(auth.uid() = user_id)', false, NULL),
    ('tasks', 'Users can create their own tasks', 'INSERT', 'PERMISSIVE', ARRAY['public']::text[], false, NULL, true, '((auth.uid() = user_id) AND ((recurrence_parent_id IS NULL) OR (EXISTS ( SELECT 1 FROM tasks parent WHERE ((parent.id = tasks.recurrence_parent_id) AND (parent.user_id = auth.uid()))))))'),
    ('tasks', 'Users can update their own tasks', 'UPDATE', 'PERMISSIVE', ARRAY['public']::text[], true, '(auth.uid() = user_id)', true, '((auth.uid() = user_id) AND ((recurrence_parent_id IS NULL) OR (EXISTS ( SELECT 1 FROM tasks parent WHERE ((parent.id = tasks.recurrence_parent_id) AND (parent.user_id = auth.uid()))))))'),
    ('tasks', 'Users can delete their own tasks', 'DELETE', 'PERMISSIVE', ARRAY['public']::text[], true, '(auth.uid() = user_id)', false, NULL),
    -- public.subtasks (001 + 005)
    ('subtasks', 'Users can view subtasks of their tasks', 'SELECT', 'PERMISSIVE', ARRAY['public']::text[], true, '(EXISTS ( SELECT 1 FROM tasks WHERE ((tasks.id = subtasks.task_id) AND (tasks.user_id = auth.uid()))))', false, NULL),
    ('subtasks', 'Users can create subtasks for their tasks', 'INSERT', 'PERMISSIVE', ARRAY['public']::text[], false, NULL, true, '(EXISTS ( SELECT 1 FROM tasks WHERE ((tasks.id = subtasks.task_id) AND (tasks.user_id = auth.uid()))))'),
    ('subtasks', 'Users can update subtasks of their tasks', 'UPDATE', 'PERMISSIVE', ARRAY['public']::text[], true, '(EXISTS ( SELECT 1 FROM tasks WHERE ((tasks.id = subtasks.task_id) AND (tasks.user_id = auth.uid()))))', true, '(EXISTS ( SELECT 1 FROM tasks WHERE ((tasks.id = subtasks.task_id) AND (tasks.user_id = auth.uid()))))'),
    ('subtasks', 'Users can delete subtasks of their tasks', 'DELETE', 'PERMISSIVE', ARRAY['public']::text[], true, '(EXISTS ( SELECT 1 FROM tasks WHERE ((tasks.id = subtasks.task_id) AND (tasks.user_id = auth.uid()))))', false, NULL),
    -- public.tags (003 + 005)
    ('tags', 'Users can view their own tags', 'SELECT', 'PERMISSIVE', ARRAY['public']::text[], true, '(auth.uid() = user_id)', false, NULL),
    ('tags', 'Users can create their own tags', 'INSERT', 'PERMISSIVE', ARRAY['public']::text[], false, NULL, true, '(auth.uid() = user_id)'),
    ('tags', 'Users can update their own tags', 'UPDATE', 'PERMISSIVE', ARRAY['public']::text[], true, '(auth.uid() = user_id)', true, '(auth.uid() = user_id)'),
    ('tags', 'Users can delete their own tags', 'DELETE', 'PERMISSIVE', ARRAY['public']::text[], true, '(auth.uid() = user_id)', false, NULL),
    -- public.task_tags (003 + 005)
    ('task_tags', 'Users can view their own task_tags', 'SELECT', 'PERMISSIVE', ARRAY['public']::text[], true, '(EXISTS ( SELECT 1 FROM tasks WHERE ((tasks.id = task_tags.task_id) AND (tasks.user_id = auth.uid()))))', false, NULL),
    ('task_tags', 'Users can create their own task_tags', 'INSERT', 'PERMISSIVE', ARRAY['public']::text[], false, NULL, true, '((EXISTS ( SELECT 1 FROM tasks WHERE ((tasks.id = task_tags.task_id) AND (tasks.user_id = auth.uid())))) AND (EXISTS ( SELECT 1 FROM tags WHERE ((tags.id = task_tags.tag_id) AND (tags.user_id = auth.uid())))))'),
    ('task_tags', 'Users can delete their own task_tags', 'DELETE', 'PERMISSIVE', ARRAY['public']::text[], true, '(EXISTS ( SELECT 1 FROM tasks WHERE ((tasks.id = task_tags.task_id) AND (tasks.user_id = auth.uid()))))', false, NULL),
    -- public.user_events (009)
    ('user_events', 'Users can view their own events', 'SELECT', 'PERMISSIVE', ARRAY['public']::text[], true, '(auth.uid() = user_id)', false, NULL)
),
actual_rls_policies AS (
  SELECT
    p.tablename,
    p.policyname,
    p.cmd,
    p.permissive,
    p.roles::text[] AS roles,
    btrim(regexp_replace(COALESCE(p.qual, ''), '\s+', ' ', 'g')) AS qual_norm,
    btrim(regexp_replace(COALESCE(p.with_check, ''), '\s+', ' ', 'g')) AS with_check_norm
  FROM pg_policies p
  WHERE p.schemaname = 'public'
    AND p.tablename IN ('tasks', 'subtasks', 'tags', 'task_tags', 'user_events', 'user_event_counters')
)
SELECT
  e.tablename || ' :: ' || e.policyname AS object_name,
  'cmd=' || e.cmd || ', permissive=' || e.permissive || ', roles=' || array_to_string(e.roles, ',') || COALESCE(', qual=' || e.expected_qual, '') || COALESCE(', with_check=' || e.expected_with_check, '') AS expected_value,
  COALESCE('cmd=' || a.cmd || ', permissive=' || a.permissive || ', roles=' || array_to_string(a.roles, ',') || COALESCE(', qual=' || NULLIF(a.qual_norm, ''), '') || COALESCE(', with_check=' || NULLIF(a.with_check_norm, ''), ''), '<missing>') AS actual_value,
  CASE
    WHEN a.policyname IS NULL THEN 'missing_expected_rls_policy'
    WHEN a.cmd IS DISTINCT FROM e.cmd THEN 'unexpected_rls_policy_command'
    WHEN a.permissive IS DISTINCT FROM e.permissive THEN 'unexpected_rls_permissive_mode'
    WHEN a.roles IS DISTINCT FROM e.roles THEN 'unexpected_rls_policy_roles'
    WHEN e.requires_qual AND (a.qual_norm = '' OR a.qual_norm IS DISTINCT FROM btrim(regexp_replace(e.expected_qual, '\s+', ' ', 'g'))) THEN 'weak_or_mismatched_rls_qual'
    WHEN e.requires_with_check AND (a.with_check_norm = '' OR a.with_check_norm IS DISTINCT FROM btrim(regexp_replace(e.expected_with_check, '\s+', ' ', 'g'))) THEN 'weak_or_mismatched_rls_with_check'
    WHEN NOT e.requires_qual AND a.qual_norm <> '' THEN 'unexpected_rls_qual'
    WHEN NOT e.requires_with_check AND a.with_check_norm <> '' THEN 'unexpected_rls_with_check'
  END AS mismatch_reason
FROM expected_rls_policies e
LEFT JOIN actual_rls_policies a
  ON a.tablename = e.tablename
 AND a.policyname = e.policyname
WHERE a.policyname IS NULL
   OR a.cmd IS DISTINCT FROM e.cmd
   OR a.permissive IS DISTINCT FROM e.permissive
   OR a.roles IS DISTINCT FROM e.roles
   OR (e.requires_qual AND (a.qual_norm = '' OR a.qual_norm IS DISTINCT FROM btrim(regexp_replace(e.expected_qual, '\s+', ' ', 'g'))))
   OR (e.requires_with_check AND (a.with_check_norm = '' OR a.with_check_norm IS DISTINCT FROM btrim(regexp_replace(e.expected_with_check, '\s+', ' ', 'g'))))
   OR (NOT e.requires_qual AND a.qual_norm <> '')
   OR (NOT e.requires_with_check AND a.with_check_norm <> '')
UNION ALL
SELECT
  a.tablename || ' :: ' || a.policyname AS object_name,
  '<not expected>' AS expected_value,
  'cmd=' || a.cmd || ', permissive=' || a.permissive || ', roles=' || array_to_string(a.roles, ',') AS actual_value,
  'unexpected_rls_policy' AS mismatch_reason
FROM actual_rls_policies a
LEFT JOIN expected_rls_policies e
  ON e.tablename = a.tablename
 AND e.policyname = a.policyname
WHERE e.policyname IS NULL
) AS rls_policy_mismatches

UNION ALL

-- Trigger SECURITY DEFINER search_path & privilege revocation checks
SELECT
  p.proname || '()' AS object_name,
  'secdef=true, pg_temp in search_path, PUBLIC/anon/auth exec=false' AS expected_value,
  'secdef=' || p.prosecdef::text
    || ', config=' || COALESCE(array_to_string(p.proconfig, ';'), '<none>')
    || ', anon=' || has_function_privilege('anon', p.oid, 'EXECUTE')::text
    || ', auth=' || has_function_privilege('authenticated', p.oid, 'EXECUTE')::text AS actual_value,
  'insecure_trigger_function_config_or_privileges' AS mismatch_reason
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN ('enforce_task_tag_same_owner', 'trg_tasks_detach_recurrence_children')
  AND (
    p.prosecdef IS DISTINCT FROM true
    OR NOT EXISTS (
      SELECT 1 FROM unnest(COALESCE(p.proconfig, ARRAY[]::text[])) cfg
      WHERE cfg LIKE 'search_path=%pg_temp%'
    )
    OR EXISTS (
      SELECT 1 FROM aclexplode(COALESCE(p.proacl, acldefault('f', p.proowner))) acl
      WHERE acl.grantee = 0 AND acl.privilege_type = 'EXECUTE'
    )
    OR has_function_privilege('anon', p.oid, 'EXECUTE')
    OR has_function_privilege('authenticated', p.oid, 'EXECUTE')
  )

UNION ALL

-- Realtime publication membership checks (tags published, task_tags excluded)
SELECT
  'supabase_realtime :: public.tags' AS object_name,
  'published=true' AS expected_value,
  'published=false' AS actual_value,
  'missing_tags_realtime_publication' AS mismatch_reason
WHERE NOT EXISTS (
  SELECT 1 FROM pg_publication_tables
  WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'tags'
)

UNION ALL

SELECT
  'supabase_realtime :: public.task_tags' AS object_name,
  'published=false' AS expected_value,
  'published=true' AS actual_value,
  'unexpected_task_tags_realtime_publication' AS mismatch_reason
WHERE EXISTS (
  SELECT 1 FROM pg_publication_tables
  WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'task_tags'
);
