-- ==============================================================================
-- Wkly Database Regression Test Plan: Recurrence Tenant Isolation
-- File: supabase/tests/recurrence_tenant_isolation_test.sql
--
-- Note: This test plan documents the verification steps for Migration 006.
-- In accordance with Phase 2.5 rules, this test script is NOT EXECUTED against
-- a live database during this offline implementation phase.
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- Setup Test Fixtures: auth.users
-- Tasks require valid auth.users entries due to tasks_user_id_fkey constraint
-- ------------------------------------------------------------------------------
INSERT INTO auth.users (
  id,
  instance_id,
  aud,
  role,
  email,
  encrypted_password,
  email_confirmed_at,
  created_at,
  updated_at,
  raw_app_meta_data,
  raw_user_meta_data,
  is_super_admin
)
VALUES
  (
    'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
    '00000000-0000-0000-0000-000000000000',
    'authenticated',
    'authenticated',
    'test-user-a@wkly-test.internal',
    '',
    now(),
    now(),
    now(),
    '{"provider":"email","providers":["email"]}',
    '{}',
    false
  ),
  (
    'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
    '00000000-0000-0000-0000-000000000000',
    'authenticated',
    'authenticated',
    'test-user-b@wkly-test.internal',
    '',
    now(),
    now(),
    now(),
    '{"provider":"email","providers":["email"]}',
    '{}',
    false
  )
ON CONFLICT (id) DO NOTHING;

-- ------------------------------------------------------------------------------
-- ASSERTION 1: Same-tenant recurrence insertion succeeds
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  v_count integer;
BEGIN
  -- User A creates root task
  INSERT INTO public.tasks (id, user_id, title, date)
  VALUES ('11111111-1111-1111-1111-111111111111', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'User A Root Task', '2026-11-08');

  -- User A creates child recurring task referencing User A root task
  INSERT INTO public.tasks (id, user_id, title, date, recurrence_parent_id)
  VALUES ('11111111-1111-1111-1111-111111111112', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'User A Child Task', '2026-11-09', '11111111-1111-1111-1111-111111111111');

  SELECT count(*) INTO v_count FROM public.tasks WHERE id = '11111111-1111-1111-1111-111111111112';
  IF v_count != 1 THEN
    RAISE EXCEPTION 'ASSERTION 1 FAILED: Expected child task to be inserted, found count = %', v_count;
  END IF;

  RAISE NOTICE 'ASSERTION 1 PASSED: Same-user recurrence reference accepted';
END $$;

-- ------------------------------------------------------------------------------
-- ASSERTION 2: Cross-tenant recurrence insertion fails
-- ------------------------------------------------------------------------------
DO $$
BEGIN
  BEGIN
    INSERT INTO public.tasks (id, user_id, title, date, recurrence_parent_id)
    VALUES ('22222222-2222-2222-2222-222222222222', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'User B Exploitation Task', '2026-11-09', '11111111-1111-1111-1111-111111111111');
    RAISE EXCEPTION 'ASSERTION 2 FAILED: Cross-user reference was accepted!';
  EXCEPTION WHEN foreign_key_violation THEN
    RAISE NOTICE 'ASSERTION 2 PASSED: Cross-user reference rejected with foreign_key_violation';
  END;
END $$;

-- ------------------------------------------------------------------------------
-- ASSERTION 3: Cross-tenant reassignment rejection (UPDATE)
-- ------------------------------------------------------------------------------
DO $$
BEGIN
  -- Setup: User B creates an existing independent task
  INSERT INTO public.tasks (id, user_id, title, date, recurrence_parent_id)
  VALUES ('22222222-2222-2222-2222-222222222220', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'User B Standalone Task', '2026-11-08', NULL);

  -- Case 3a: User B attempts to reassign recurrence_parent_id to User A's root task
  BEGIN
    UPDATE public.tasks
    SET recurrence_parent_id = '11111111-1111-1111-1111-111111111111'
    WHERE id = '22222222-2222-2222-2222-222222222220';
    RAISE EXCEPTION 'ASSERTION 3a FAILED: Cross-tenant parent reassignment was accepted!';
  EXCEPTION WHEN foreign_key_violation THEN
    RAISE NOTICE 'ASSERTION 3a PASSED: Cross-tenant parent reassignment rejected with foreign_key_violation';
  END;

  -- Case 3b: Attempt to transfer recurring child to User B while parent remains User A
  BEGIN
    UPDATE public.tasks
    SET user_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'
    WHERE id = '11111111-1111-1111-1111-111111111112';
    RAISE EXCEPTION 'ASSERTION 3b FAILED: Transferring child user_id across tenants was accepted!';
  EXCEPTION WHEN foreign_key_violation THEN
    RAISE NOTICE 'ASSERTION 3b PASSED: Transferring child user_id across tenants rejected with foreign_key_violation';
  END;
END $$;

-- ------------------------------------------------------------------------------
-- ASSERTION 4: Non-existent recurrence parent fails
-- ------------------------------------------------------------------------------
DO $$
BEGIN
  BEGIN
    INSERT INTO public.tasks (id, user_id, title, date, recurrence_parent_id)
    VALUES ('33333333-3333-3333-3333-333333333333', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Non-existent Parent Task', '2026-11-09', '99999999-9999-9999-9999-999999999999');
    RAISE EXCEPTION 'ASSERTION 4 FAILED: Non-existent reference was accepted!';
  EXCEPTION WHEN foreign_key_violation THEN
    RAISE NOTICE 'ASSERTION 4 PASSED: Non-existent reference rejected with foreign_key_violation';
  END;
END $$;

-- ------------------------------------------------------------------------------
-- ASSERTION 5: NULL recurrence references are ACCEPTED (Regular non-recurring tasks)
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  v_count integer;
BEGIN
  INSERT INTO public.tasks (id, user_id, title, date, recurrence_parent_id)
  VALUES ('44444444-4444-4444-4444-444444444444', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Regular Task', '2026-11-08', NULL);

  SELECT count(*) INTO v_count FROM public.tasks WHERE id = '44444444-4444-4444-4444-444444444444';
  IF v_count != 1 THEN
    RAISE EXCEPTION 'ASSERTION 5 FAILED: Expected regular task to be inserted, found count = %', v_count;
  END IF;

  RAISE NOTICE 'ASSERTION 5 PASSED: Regular task with NULL recurrence_parent_id accepted';
END $$;

-- ------------------------------------------------------------------------------
-- ASSERTION 6: Child deletion does NOT delete its parent
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  v_child_count integer;
  v_parent_count integer;
BEGIN
  -- Delete the child task (User A Child Task: 11111111-1111-1111-1111-111111111112)
  DELETE FROM public.tasks WHERE id = '11111111-1111-1111-1111-111111111112';

  -- Verify child task was deleted
  SELECT count(*) INTO v_child_count FROM public.tasks WHERE id = '11111111-1111-1111-1111-111111111112';
  IF v_child_count != 0 THEN
    RAISE EXCEPTION 'ASSERTION 6 FAILED: Expected child task to be deleted, found count = %', v_child_count;
  END IF;

  -- Verify parent task still exists (User A Root Task: 11111111-1111-1111-1111-111111111111)
  SELECT count(*) INTO v_parent_count FROM public.tasks WHERE id = '11111111-1111-1111-1111-111111111111';
  IF v_parent_count != 1 THEN
    RAISE EXCEPTION 'ASSERTION 6 FAILED: Parent task was unexpectedly deleted when child was deleted! Count = %', v_parent_count;
  END IF;

  RAISE NOTICE 'ASSERTION 6 PASSED: Deleting child task did not delete parent task';
END $$;

-- ------------------------------------------------------------------------------
-- ASSERTION 7: Parent deletion cascades to same-tenant descendants
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  v_count integer;
BEGIN
  -- Re-insert a child recurring task for User A referencing User A root task
  INSERT INTO public.tasks (id, user_id, title, date, recurrence_parent_id)
  VALUES ('11111111-1111-1111-1111-111111111113', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'User A Child Task 2', '2026-11-09', '11111111-1111-1111-1111-111111111111');

  -- Now delete the parent task
  DELETE FROM public.tasks WHERE id = '11111111-1111-1111-1111-111111111111';

  -- Verify child task was cascade-deleted
  SELECT count(*) INTO v_count FROM public.tasks WHERE id = '11111111-1111-1111-1111-111111111113';
  IF v_count != 0 THEN
    RAISE EXCEPTION 'ASSERTION 7 FAILED: Expected child task to be cascade-deleted, found count = %', v_count;
  END IF;

  RAISE NOTICE 'ASSERTION 7 PASSED: Deleting parent task successfully cascaded to same-user child task';
END $$;

-- ------------------------------------------------------------------------------
-- ASSERTION 8: Deleting one user's task CANNOT cascade into another user's tasks
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  v_count_b integer;
BEGIN
  -- Insert independent task for User B
  INSERT INTO public.tasks (id, user_id, title, date)
  VALUES ('55555555-5555-5555-5555-555555555555', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'User B Independent Task', '2026-11-08');

  -- Insert another task for User A
  INSERT INTO public.tasks (id, user_id, title, date)
  VALUES ('66666666-6666-6666-6666-666666666666', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'User A Second Task', '2026-11-08');

  -- Delete all tasks belonging to User A
  DELETE FROM public.tasks WHERE user_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';

  -- Verify User B's task remains untouched
  SELECT count(*) INTO v_count_b FROM public.tasks WHERE id = '55555555-5555-5555-5555-555555555555';
  IF v_count_b != 1 THEN
    RAISE EXCEPTION 'ASSERTION 8 FAILED: User B task was unexpectedly deleted! Found count = %', v_count_b;
  END IF;

  RAISE NOTICE 'ASSERTION 8 PASSED: Deleting User A tasks had zero impact on User B tasks';
END $$;

-- ------------------------------------------------------------------------------
-- ASSERTION 9: Realtime publication membership for public.subtasks
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  v_subtasks_in_realtime boolean;
BEGIN
  SELECT EXISTS (
    SELECT 1 
    FROM pg_publication_tables 
    WHERE pubname = 'supabase_realtime' 
      AND schemaname = 'public' 
      AND tablename = 'subtasks'
  ) INTO v_subtasks_in_realtime;

  IF NOT v_subtasks_in_realtime THEN
    RAISE EXCEPTION 'ASSERTION 9 FAILED: public.subtasks is not a member of supabase_realtime publication';
  END IF;

  RAISE NOTICE 'ASSERTION 9 PASSED: public.subtasks verified as member of supabase_realtime';
END $$;

-- ------------------------------------------------------------------------------
-- ASSERTION 10: Composite foreign key constraint exists and enforces ON DELETE CASCADE
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  v_fk_exists boolean;
BEGIN
  SELECT EXISTS (
    SELECT 1 
    FROM information_schema.table_constraints tc
    JOIN information_schema.referential_constraints rc 
      ON tc.constraint_name = rc.constraint_name
    WHERE tc.table_name = 'tasks'
      AND tc.constraint_name = 'fk_tasks_recurrence_parent_tenant'
      AND rc.delete_rule = 'CASCADE'
  ) INTO v_fk_exists;

  IF NOT v_fk_exists THEN
    RAISE EXCEPTION 'ASSERTION 10 FAILED: Constraint fk_tasks_recurrence_parent_tenant with ON DELETE CASCADE not found in schema';
  END IF;

  RAISE NOTICE 'ASSERTION 10 PASSED: fk_tasks_recurrence_parent_tenant verified in information_schema';
END $$;

ROLLBACK;
