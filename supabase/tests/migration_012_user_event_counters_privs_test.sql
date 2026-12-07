-- Regression test for Migration 012: public.user_event_counters least-privilege hardening
BEGIN;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    CROSS JOIN LATERAL aclexplode(COALESCE(c.relacl, acldefault('r', c.relowner))) acl
    WHERE n.nspname = 'public'
      AND c.relname = 'user_event_counters'
      AND acl.grantee = 0
      AND acl.privilege_type IN ('SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE')
  ) THEN
    RAISE EXCEPTION 'FAIL: PUBLIC retains privileges on public.user_event_counters';
  END IF;

  IF has_table_privilege('anon', 'public.user_event_counters', 'SELECT')
     OR has_table_privilege('anon', 'public.user_event_counters', 'INSERT')
     OR has_table_privilege('anon', 'public.user_event_counters', 'UPDATE')
     OR has_table_privilege('anon', 'public.user_event_counters', 'DELETE')
     OR has_table_privilege('anon', 'public.user_event_counters', 'TRUNCATE') THEN
    RAISE EXCEPTION 'FAIL: anon retains privileges on public.user_event_counters';
  END IF;

  IF has_table_privilege('authenticated', 'public.user_event_counters', 'SELECT')
     OR has_table_privilege('authenticated', 'public.user_event_counters', 'INSERT')
     OR has_table_privilege('authenticated', 'public.user_event_counters', 'UPDATE')
     OR has_table_privilege('authenticated', 'public.user_event_counters', 'DELETE')
     OR has_table_privilege('authenticated', 'public.user_event_counters', 'TRUNCATE') THEN
    RAISE EXCEPTION 'FAIL: authenticated retains privileges on public.user_event_counters';
  END IF;

  RAISE NOTICE 'ASSERTION PASSED: public.user_event_counters has zero SELECT/DML/TRUNCATE privileges for PUBLIC, anon, authenticated';
END $$;

ROLLBACK;
