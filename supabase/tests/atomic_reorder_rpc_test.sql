-- ==============================================================================
-- Wkly Database Regression Test Plan: Atomic Reorder RPC Function
-- File: supabase/tests/atomic_reorder_rpc_test.sql
--
-- Note: This test plan documents the verification steps for Migration 007.
-- In accordance with Phase 4.2.1 rules, this test script is NOT EXECUTED against
-- a live database during this offline implementation phase.
-- ==============================================================================

BEGIN;
GRANT EXECUTE ON FUNCTION public.reorder_tasks(JSONB) TO authenticated;
GRANT UPDATE ON TABLE public.tasks TO authenticated;

-- ------------------------------------------------------------------------------
-- Prerequisite & Environment Setup: auth.uid() compatibility helper
-- Ensures auth.uid() accurately reflects request.jwt.claim.sub across all environments
-- ------------------------------------------------------------------------------
CREATE SCHEMA IF NOT EXISTS auth;
CREATE OR REPLACE FUNCTION auth.uid()
RETURNS uuid
LANGUAGE sql STABLE
AS $$
  SELECT coalesce(
    nullif(current_setting('request.jwt.claim.sub', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')
  )::uuid;
$$;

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
-- Setup Test Fixtures: Baseline tasks for User A and User B
-- ------------------------------------------------------------------------------
DO $$
BEGIN
  -- Clean up any fixtures with duplicate test UUIDs within current transaction
  DELETE FROM public.tasks
  WHERE id IN (
    '11111111-1111-1111-1111-000000000001',
    '11111111-1111-1111-1111-000000000002',
    '11111111-1111-1111-1111-000000000003',
    '22222222-2222-2222-2222-000000000001',
    '22222222-2222-2222-2222-000000000002'
  );

  -- User A Baseline Tasks
  INSERT INTO public.tasks (
    id, user_id, title, description, completed, date, order_index,
    reminder_time, reminder_enabled, recurrence, priority
  ) VALUES
  (
    '11111111-1111-1111-1111-000000000001',
    'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
    'User A Task 1',
    'Description for Task 1',
    false,
    '2026-11-10',
    0,
    '2026-11-10 09:00:00+00'::timestamptz,
    true,
    'daily',
    'high'
  ),
  (
    '11111111-1111-1111-1111-000000000002',
    'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
    'User A Task 2',
    'Description for Task 2',
    true,
    '2026-11-10',
    1,
    '2026-11-10 10:00:00+00'::timestamptz,
    false,
    'weekly',
    'medium'
  ),
  (
    '11111111-1111-1111-1111-000000000003',
    'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
    'User A Task 3',
    'Description for Task 3',
    false,
    '2026-11-10',
    2,
    '2026-11-10 11:00:00+00'::timestamptz,
    true,
    'none',
    'low'
  );

  -- User B Baseline Tasks (for cross-user isolation verification)
  INSERT INTO public.tasks (
    id, user_id, title, description, completed, date, order_index,
    reminder_time, reminder_enabled, recurrence, priority
  ) VALUES
  (
    '22222222-2222-2222-2222-000000000001',
    'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
    'User B Task 1',
    'User B Private Description',
    false,
    '2026-11-10',
    0,
    NULL,
    false,
    'none',
    'medium'
  );
END $$;

-- ------------------------------------------------------------------------------
-- Role Transition: Switch to 'authenticated' role for genuine RLS evaluation
-- ------------------------------------------------------------------------------
SET ROLE authenticated;

DO $$
BEGIN
  IF current_user != 'authenticated' THEN
    RAISE EXCEPTION 'RLS SETUP ERROR: Expected current_user to be "authenticated", got: %', current_user;
  END IF;
  RAISE NOTICE 'RLS ACTIVE: Test session transitioned to role "authenticated" (current_user: %)', current_user;
END $$;

-- ------------------------------------------------------------------------------
-- ASSERTION 1: Valid multi-task and cross-date reorder
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  v_rec record;
BEGIN
  -- Authenticate as User A
  PERFORM set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', true);

  -- 1a. Reorder Task 1 and Task 2 within same date
  PERFORM public.reorder_tasks(jsonb_build_array(
    jsonb_build_object('id', '11111111-1111-1111-1111-000000000001', 'date', '2026-11-10', 'order_index', 1),
    jsonb_build_object('id', '11111111-1111-1111-1111-000000000002', 'date', '2026-11-10', 'order_index', 0)
  ));

  -- Verify Task 1
  SELECT order_index, date INTO v_rec FROM public.tasks WHERE id = '11111111-1111-1111-1111-000000000001';
  IF v_rec.order_index != 1 OR v_rec.date != '2026-11-10'::date THEN
    RAISE EXCEPTION 'ASSERTION 1 FAILED: Expected Task 1 order_index=1, date=2026-11-10, got: order_index=%, date=%',
      v_rec.order_index, v_rec.date;
  END IF;

  -- Verify Task 2
  SELECT order_index, date INTO v_rec FROM public.tasks WHERE id = '11111111-1111-1111-1111-000000000002';
  IF v_rec.order_index != 0 OR v_rec.date != '2026-11-10'::date THEN
    RAISE EXCEPTION 'ASSERTION 1 FAILED: Expected Task 2 order_index=0, date=2026-11-10, got: order_index=%, date=%',
      v_rec.order_index, v_rec.date;
  END IF;

  -- 1b. Cross-date move: move Task 3 to 2026-11-11 with order_index 0
  PERFORM public.reorder_tasks(jsonb_build_array(
    jsonb_build_object('id', '11111111-1111-1111-1111-000000000003', 'date', '2026-11-11', 'order_index', 0)
  ));

  SELECT order_index, date INTO v_rec FROM public.tasks WHERE id = '11111111-1111-1111-1111-000000000003';
  IF v_rec.order_index != 0 OR v_rec.date != '2026-11-11'::date THEN
    RAISE EXCEPTION 'ASSERTION 1 FAILED: Expected Task 3 order_index=0, date=2026-11-11, got: order_index=%, date=%',
      v_rec.order_index, v_rec.date;
  END IF;

  RAISE NOTICE 'ASSERTION 1 PASSED: Valid multi-task and cross-date reorder succeeded';
END $$;

-- ------------------------------------------------------------------------------
-- ASSERTION 2: All-or-nothing rollback when one update fails
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  v_err_caught boolean := false;
  v_initial_order integer;
  v_initial_date date;
  v_current_order integer;
  v_current_date date;
BEGIN
  -- Authenticate as User A
  PERFORM set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', true);

  -- Capture state of Task 1 before batch
  SELECT order_index, date INTO v_initial_order, v_initial_date
  FROM public.tasks WHERE id = '11111111-1111-1111-1111-000000000001';

  -- Attempt batch: First item is valid for Task 1 (order 99, new date 2026-11-20),
  -- but Second item has an invalid date '2026-99-99'.
  BEGIN
    PERFORM public.reorder_tasks(jsonb_build_array(
      jsonb_build_object('id', '11111111-1111-1111-1111-000000000001', 'date', '2026-11-20', 'order_index', 99),
      jsonb_build_object('id', '11111111-1111-1111-1111-000000000002', 'date', '2026-99-99', 'order_index', 0)
    ));
  EXCEPTION WHEN OTHERS THEN
    v_err_caught := true;
  END;

  IF NOT v_err_caught THEN
    RAISE EXCEPTION 'ASSERTION 2 FAILED: Expected batch with invalid element to fail, but it succeeded';
  END IF;

  -- Verify Task 1 was NOT updated (all-or-nothing rollback)
  SELECT order_index, date INTO v_current_order, v_current_date
  FROM public.tasks WHERE id = '11111111-1111-1111-1111-000000000001';

  IF v_current_order != v_initial_order OR v_current_date != v_initial_date THEN
    RAISE EXCEPTION 'ASSERTION 2 FAILED: Task 1 was partially updated (order=%, date=%) despite batch failure! Expected order=%, date=%',
      v_current_order, v_current_date, v_initial_order, v_initial_date;
  END IF;

  RAISE NOTICE 'ASSERTION 2 PASSED: All-or-nothing rollback verified on update failure';
END $$;

-- ------------------------------------------------------------------------------
-- ASSERTION 3: Duplicate IDs in payload rejected (Case-insensitive)
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  v_err_caught boolean := false;
  v_sqlstate text;
BEGIN
  PERFORM set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', true);

  -- 3a: Exact duplicate UUIDs
  BEGIN
    PERFORM public.reorder_tasks(jsonb_build_array(
      jsonb_build_object('id', '11111111-1111-1111-1111-000000000001', 'date', '2026-11-10', 'order_index', 0),
      jsonb_build_object('id', '11111111-1111-1111-1111-000000000001', 'date', '2026-11-10', 'order_index', 1)
    ));
  EXCEPTION WHEN OTHERS THEN
    v_err_caught := true;
    GET STACKED DIAGNOSTICS v_sqlstate = RETURNED_SQLSTATE;
  END;

  IF NOT v_err_caught OR v_sqlstate != '22023' THEN
    RAISE EXCEPTION 'ASSERTION 3a FAILED: Expected SQLSTATE 22023 for duplicate ID, got %', v_sqlstate;
  END IF;

  -- 3b: Mixed-case duplicate UUIDs (lowercase vs uppercase)
  v_err_caught := false;
  v_sqlstate := '';
  BEGIN
    PERFORM public.reorder_tasks(jsonb_build_array(
      jsonb_build_object('id', '11111111-1111-1111-1111-00000000000a', 'date', '2026-11-10', 'order_index', 0),
      jsonb_build_object('id', '11111111-1111-1111-1111-00000000000A', 'date', '2026-11-10', 'order_index', 1)
    ));
  EXCEPTION WHEN OTHERS THEN
    v_err_caught := true;
    GET STACKED DIAGNOSTICS v_sqlstate = RETURNED_SQLSTATE;
  END;

  IF NOT v_err_caught OR v_sqlstate != '22023' THEN
    RAISE EXCEPTION 'ASSERTION 3b FAILED: Expected SQLSTATE 22023 for mixed-case duplicate ID, got %', v_sqlstate;
  END IF;

  RAISE NOTICE 'ASSERTION 3 PASSED: Duplicate task IDs (exact and mixed-case) rejected with SQLSTATE 22023';
END $$;

-- ------------------------------------------------------------------------------
-- ASSERTION 4: Missing task ID / non-existent task ID rejected
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  v_err_caught boolean;
  v_sqlstate text;
BEGIN
  PERFORM set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', true);

  -- Case 4a: Non-existent UUID -> SQLSTATE 42501 (task not found / not owned)
  v_err_caught := false;
  v_sqlstate := '';
  BEGIN
    PERFORM public.reorder_tasks(jsonb_build_array(
      jsonb_build_object('id', '99999999-9999-9999-9999-999999999999', 'date', '2026-11-10', 'order_index', 0)
    ));
  EXCEPTION WHEN OTHERS THEN
    v_err_caught := true;
    GET STACKED DIAGNOSTICS v_sqlstate = RETURNED_SQLSTATE;
  END;

  IF NOT v_err_caught OR v_sqlstate != '42501' THEN
    RAISE EXCEPTION 'ASSERTION 4a FAILED: Expected SQLSTATE 42501 for non-existent task ID, got: caught=%, sqlstate=%', v_err_caught, v_sqlstate;
  END IF;

  -- Case 4b: Element missing 'id' key -> SQLSTATE 22023
  v_err_caught := false;
  v_sqlstate := '';
  BEGIN
    PERFORM public.reorder_tasks(jsonb_build_array(
      jsonb_build_object('date', '2026-11-10', 'order_index', 0)
    ));
  EXCEPTION WHEN OTHERS THEN
    v_err_caught := true;
    GET STACKED DIAGNOSTICS v_sqlstate = RETURNED_SQLSTATE;
  END;

  IF NOT v_err_caught OR v_sqlstate != '22023' THEN
    RAISE EXCEPTION 'ASSERTION 4b FAILED: Expected SQLSTATE 22023 for missing id key, got: caught=%, sqlstate=%', v_err_caught, v_sqlstate;
  END IF;

  -- Case 4c: Element with 'id' = null -> SQLSTATE 22023
  v_err_caught := false;
  v_sqlstate := '';
  BEGIN
    PERFORM public.reorder_tasks(jsonb_build_array(
      jsonb_build_object('id', null, 'date', '2026-11-10', 'order_index', 0)
    ));
  EXCEPTION WHEN OTHERS THEN
    v_err_caught := true;
    GET STACKED DIAGNOSTICS v_sqlstate = RETURNED_SQLSTATE;
  END;

  IF NOT v_err_caught OR v_sqlstate != '22023' THEN
    RAISE EXCEPTION 'ASSERTION 4c FAILED: Expected SQLSTATE 22023 for null id, got: caught=%, sqlstate=%', v_err_caught, v_sqlstate;
  END IF;

  -- Case 4d: Element with invalid UUID string format -> SQLSTATE 22023
  v_err_caught := false;
  v_sqlstate := '';
  BEGIN
    PERFORM public.reorder_tasks(jsonb_build_array(
      jsonb_build_object('id', 'not-a-valid-uuid-format', 'date', '2026-11-10', 'order_index', 0)
    ));
  EXCEPTION WHEN OTHERS THEN
    v_err_caught := true;
    GET STACKED DIAGNOSTICS v_sqlstate = RETURNED_SQLSTATE;
  END;

  IF NOT v_err_caught OR v_sqlstate != '22023' THEN
    RAISE EXCEPTION 'ASSERTION 4d FAILED: Expected SQLSTATE 22023 for invalid UUID string, got: caught=%, sqlstate=%', v_err_caught, v_sqlstate;
  END IF;

  RAISE NOTICE 'ASSERTION 4 PASSED: Missing, non-existent, and malformed task IDs rejected with exact SQLSTATEs';
END $$;

-- ------------------------------------------------------------------------------
-- ASSERTION 5: Cross-user task ID rejected (Tenant Isolation & RLS Enforcement)
-- ------------------------------------------------------------------------------
-- 1. Baseline inspection as privileged table owner
RESET ROLE;

DO $$
BEGIN
  -- Verify baseline state as privileged table owner
  IF NOT EXISTS (
    SELECT 1 FROM public.tasks
    WHERE id = '22222222-2222-2222-2222-000000000001'
      AND order_index = 0 AND date = '2026-11-10'
  ) THEN
    RAISE EXCEPTION 'ASSERTION 5 SETUP FAILED: User B baseline task missing';
  END IF;
END $$;

-- 2. Switch session to authenticated role for User A execution
SET ROLE authenticated;

DO $$
DECLARE
  v_err_caught boolean;
  v_sqlstate text;
  v_user_a_order integer;
  v_user_a_date date;
BEGIN
  PERFORM set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', true);

  SELECT order_index, date INTO v_user_a_order, v_user_a_date
  FROM public.tasks WHERE id = '11111111-1111-1111-1111-000000000001';

  -- Case 5a: User A targets only User B task -> SQLSTATE 42501
  v_err_caught := false;
  v_sqlstate := '';
  BEGIN
    PERFORM public.reorder_tasks(jsonb_build_array(
      jsonb_build_object('id', '22222222-2222-2222-2222-000000000001', 'date', '2026-11-15', 'order_index', 99)
    ));
  EXCEPTION WHEN OTHERS THEN
    v_err_caught := true;
    GET STACKED DIAGNOSTICS v_sqlstate = RETURNED_SQLSTATE;
  END;

  IF NOT v_err_caught OR v_sqlstate != '42501' THEN
    RAISE EXCEPTION 'ASSERTION 5a FAILED: Expected SQLSTATE 42501 for cross-user reorder, got: caught=%, sqlstate=%', v_err_caught, v_sqlstate;
  END IF;

  -- Case 5b: User A targets mixed batch (User A task + User B task) -> SQLSTATE 42501
  v_err_caught := false;
  v_sqlstate := '';
  BEGIN
    PERFORM public.reorder_tasks(jsonb_build_array(
      jsonb_build_object('id', '11111111-1111-1111-1111-000000000001', 'date', '2026-11-15', 'order_index', 88),
      jsonb_build_object('id', '22222222-2222-2222-2222-000000000001', 'date', '2026-11-15', 'order_index', 99)
    ));
  EXCEPTION WHEN OTHERS THEN
    v_err_caught := true;
    GET STACKED DIAGNOSTICS v_sqlstate = RETURNED_SQLSTATE;
  END;

  IF NOT v_err_caught OR v_sqlstate != '42501' THEN
    RAISE EXCEPTION 'ASSERTION 5b FAILED: Expected SQLSTATE 42501 for mixed-tenant batch, got: caught=%, sqlstate=%', v_err_caught, v_sqlstate;
  END IF;

  -- Verify User A's task was untouched (batch rolled back)
  IF EXISTS (
    SELECT 1 FROM public.tasks
    WHERE id = '11111111-1111-1111-1111-000000000001'
      AND (order_index != v_user_a_order OR date != v_user_a_date)
  ) THEN
    RAISE EXCEPTION 'ASSERTION 5 FAILED: User A task was updated despite cross-user rejection in batch!';
  END IF;
END $$;

-- 3. Verify User B task across tenant boundary as privileged role
RESET ROLE;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.tasks
    WHERE id = '22222222-2222-2222-2222-000000000001'
      AND order_index = 0 AND date = '2026-11-10'
  ) THEN
    RAISE EXCEPTION 'ASSERTION 5 FAILED: User B task was corrupted across tenant boundary!';
  END IF;
  RAISE NOTICE 'ASSERTION 5 PASSED: Cross-user task IDs rejected with SQLSTATE 42501; tenant isolation and RLS verified';
END $$;

-- 4. Restore authenticated role for subsequent tests
SET ROLE authenticated;

-- ------------------------------------------------------------------------------
-- ASSERTION 6: Unauthenticated execution rejected with SQLSTATE 28000
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  v_err_caught boolean := false;
  v_sqlstate text;
BEGIN
  -- Clear authentication
  PERFORM set_config('request.jwt.claim.sub', '', true);

  BEGIN
    PERFORM public.reorder_tasks(jsonb_build_array(
      jsonb_build_object('id', '11111111-1111-1111-1111-000000000001', 'date', '2026-11-10', 'order_index', 0)
    ));
  EXCEPTION WHEN OTHERS THEN
    v_err_caught := true;
    GET STACKED DIAGNOSTICS v_sqlstate = RETURNED_SQLSTATE;
  END;

  IF NOT v_err_caught THEN
    RAISE EXCEPTION 'ASSERTION 6 FAILED: Unauthenticated reorder call was accepted!';
  END IF;

  IF v_sqlstate != '28000' THEN
    RAISE EXCEPTION 'ASSERTION 6 FAILED: Expected SQLSTATE 28000 for unauthenticated call, got: %', v_sqlstate;
  END IF;

  RAISE NOTICE 'ASSERTION 6 PASSED: Unauthenticated call rejected with SQLSTATE 28000';
END $$;

-- ------------------------------------------------------------------------------
-- ASSERTION 7: Malformed JSON structure rejected & null/empty array is NO-OP
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  v_err_caught boolean;
  v_sqlstate text;
BEGIN
  PERFORM set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', true);

  -- 7a: JSON object instead of array
  v_err_caught := false;
  BEGIN
    PERFORM public.reorder_tasks('{"id": "11111111-1111-1111-1111-000000000001", "date": "2026-11-10", "order_index": 0}'::jsonb);
  EXCEPTION WHEN OTHERS THEN
    v_err_caught := true;
    GET STACKED DIAGNOSTICS v_sqlstate = RETURNED_SQLSTATE;
  END;
  IF NOT v_err_caught OR v_sqlstate != '22023' THEN
    RAISE EXCEPTION 'ASSERTION 7a FAILED: Object payload expected to fail with 22023, got: caught=%, sqlstate=%', v_err_caught, v_sqlstate;
  END IF;

  -- 7b: JSON string instead of array
  v_err_caught := false;
  BEGIN
    PERFORM public.reorder_tasks('"not an array"'::jsonb);
  EXCEPTION WHEN OTHERS THEN
    v_err_caught := true;
    GET STACKED DIAGNOSTICS v_sqlstate = RETURNED_SQLSTATE;
  END;
  IF NOT v_err_caught OR v_sqlstate != '22023' THEN
    RAISE EXCEPTION 'ASSERTION 7b FAILED: String payload expected to fail with 22023, got: caught=%, sqlstate=%', v_err_caught, v_sqlstate;
  END IF;

  -- 7c: Array containing non-object
  v_err_caught := false;
  BEGIN
    PERFORM public.reorder_tasks('[123, 456]'::jsonb);
  EXCEPTION WHEN OTHERS THEN
    v_err_caught := true;
    GET STACKED DIAGNOSTICS v_sqlstate = RETURNED_SQLSTATE;
  END;
  IF NOT v_err_caught OR v_sqlstate != '22023' THEN
    RAISE EXCEPTION 'ASSERTION 7c FAILED: Array of numbers expected to fail with 22023, got: caught=%, sqlstate=%', v_err_caught, v_sqlstate;
  END IF;

  -- 7d: Clean NO-OP for SQL NULL
  BEGIN
    PERFORM public.reorder_tasks(NULL);
  EXCEPTION WHEN OTHERS THEN
    RAISE EXCEPTION 'ASSERTION 7d FAILED: SQL NULL payload caused unexpected error';
  END;

  -- 7e: Clean NO-OP for JSON null
  BEGIN
    PERFORM public.reorder_tasks('null'::jsonb);
  EXCEPTION WHEN OTHERS THEN
    RAISE EXCEPTION 'ASSERTION 7e FAILED: JSON null payload caused unexpected error';
  END;

  -- 7f: Clean NO-OP for empty array
  BEGIN
    PERFORM public.reorder_tasks('[]'::jsonb);
  EXCEPTION WHEN OTHERS THEN
    RAISE EXCEPTION 'ASSERTION 7f FAILED: Empty array payload caused unexpected error';
  END;

  RAISE NOTICE 'ASSERTION 7 PASSED: Malformed JSON rejected and null/empty handled as clean NO-OP';
END $$;

-- ------------------------------------------------------------------------------
-- ASSERTION 8: Invalid date format & negative order index rejected
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  v_err_caught boolean;
  v_sqlstate text;
BEGIN
  PERFORM set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', true);

  -- 8a: Invalid date delimiter (YYYY/MM/DD) -> SQLSTATE 22007
  v_err_caught := false;
  v_sqlstate := '';
  BEGIN
    PERFORM public.reorder_tasks(jsonb_build_array(
      jsonb_build_object('id', '11111111-1111-1111-1111-000000000001', 'date', '2026/11/10', 'order_index', 0)
    ));
  EXCEPTION WHEN OTHERS THEN
    v_err_caught := true;
    GET STACKED DIAGNOSTICS v_sqlstate = RETURNED_SQLSTATE;
  END;
  IF NOT v_err_caught OR v_sqlstate != '22007' THEN
    RAISE EXCEPTION 'ASSERTION 8a FAILED: Expected SQLSTATE 22007 for date with slashes, got: caught=%, sqlstate=%', v_err_caught, v_sqlstate;
  END IF;

  -- 8b: Non-existent calendar date (2026-02-31) -> SQLSTATE 22008 or 22007
  v_err_caught := false;
  v_sqlstate := '';
  BEGIN
    PERFORM public.reorder_tasks(jsonb_build_array(
      jsonb_build_object('id', '11111111-1111-1111-1111-000000000001', 'date', '2026-02-31', 'order_index', 0)
    ));
  EXCEPTION WHEN OTHERS THEN
    v_err_caught := true;
    GET STACKED DIAGNOSTICS v_sqlstate = RETURNED_SQLSTATE;
  END;
  IF NOT v_err_caught OR (v_sqlstate != '22008' AND v_sqlstate != '22007') THEN
    RAISE EXCEPTION 'ASSERTION 8b FAILED: Expected SQLSTATE 22008/22007 for calendar overflow date, got: caught=%, sqlstate=%', v_err_caught, v_sqlstate;
  END IF;

  -- 8c: Negative order_index (-1) -> SQLSTATE 22023
  v_err_caught := false;
  v_sqlstate := '';
  BEGIN
    PERFORM public.reorder_tasks(jsonb_build_array(
      jsonb_build_object('id', '11111111-1111-1111-1111-000000000001', 'date', '2026-11-10', 'order_index', -1)
    ));
  EXCEPTION WHEN OTHERS THEN
    v_err_caught := true;
    GET STACKED DIAGNOSTICS v_sqlstate = RETURNED_SQLSTATE;
  END;
  IF NOT v_err_caught OR v_sqlstate != '22023' THEN
    RAISE EXCEPTION 'ASSERTION 8c FAILED: Expected SQLSTATE 22023 for negative order_index, got: caught=%, sqlstate=%', v_err_caught, v_sqlstate;
  END IF;

  -- 8d: Non-integer order_index (float or text) -> SQLSTATE 22023
  v_err_caught := false;
  v_sqlstate := '';
  BEGIN
    PERFORM public.reorder_tasks(jsonb_build_array(
      jsonb_build_object('id', '11111111-1111-1111-1111-000000000001', 'date', '2026-11-10', 'order_index', 'invalid')
    ));
  EXCEPTION WHEN OTHERS THEN
    v_err_caught := true;
    GET STACKED DIAGNOSTICS v_sqlstate = RETURNED_SQLSTATE;
  END;
  IF NOT v_err_caught OR v_sqlstate != '22023' THEN
    RAISE EXCEPTION 'ASSERTION 8d FAILED: Expected SQLSTATE 22023 for string order_index, got: caught=%, sqlstate=%', v_err_caught, v_sqlstate;
  END IF;

  -- 8e: Integer overflow order_index (> 2147483647) -> SQLSTATE 22003
  v_err_caught := false;
  v_sqlstate := '';
  BEGIN
    PERFORM public.reorder_tasks(jsonb_build_array(
      jsonb_build_object('id', '11111111-1111-1111-1111-000000000001', 'date', '2026-11-10', 'order_index', '999999999999')
    ));
  EXCEPTION WHEN OTHERS THEN
    v_err_caught := true;
    GET STACKED DIAGNOSTICS v_sqlstate = RETURNED_SQLSTATE;
  END;
  IF NOT v_err_caught OR v_sqlstate != '22003' THEN
    RAISE EXCEPTION 'ASSERTION 8e FAILED: Expected SQLSTATE 22003 for integer overflow, got: caught=%, sqlstate=%', v_err_caught, v_sqlstate;
  END IF;

  RAISE NOTICE 'ASSERTION 8 PASSED: Invalid date formats, negative/non-integer/overflow order indices rejected with exact SQLSTATEs';
END $$;

-- ------------------------------------------------------------------------------
-- ASSERTION 9: Omitted vs explicit null vs valid timestamptz reminder_time
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  v_ts1 timestamptz;
  v_ts2 timestamptz;
  v_ts3 timestamptz;
  v_err_caught boolean;
BEGIN
  PERFORM set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', true);

  -- Set known initial reminder times
  UPDATE public.tasks
  SET reminder_time = '2026-11-10 09:00:00+00'::timestamptz
  WHERE id = '11111111-1111-1111-1111-000000000001';

  UPDATE public.tasks
  SET reminder_time = '2026-11-10 10:00:00+00'::timestamptz
  WHERE id = '11111111-1111-1111-1111-000000000002';

  UPDATE public.tasks
  SET reminder_time = '2026-11-10 11:00:00+00'::timestamptz
  WHERE id = '11111111-1111-1111-1111-000000000003';

  -- Call reorder_tasks:
  -- Task 1: reminder_time is OMITTED (must keep existing 09:00:00)
  -- Task 2: reminder_time is explicitly NULL (must set NULL)
  -- Task 3: reminder_time is updated to 2026-11-12T15:30:00Z (must set new timestamptz)
  PERFORM public.reorder_tasks(jsonb_build_array(
    jsonb_build_object(
      'id', '11111111-1111-1111-1111-000000000001',
      'date', '2026-11-12',
      'order_index', 0
    ),
    jsonb_build_object(
      'id', '11111111-1111-1111-1111-000000000002',
      'date', '2026-11-12',
      'order_index', 1,
      'reminder_time', null
    ),
    jsonb_build_object(
      'id', '11111111-1111-1111-1111-000000000003',
      'date', '2026-11-12',
      'order_index', 2,
      'reminder_time', '2026-11-12T15:30:00Z'
    )
  ));

  -- Verify Task 1 preserved reminder_time
  SELECT reminder_time INTO v_ts1 FROM public.tasks WHERE id = '11111111-1111-1111-1111-000000000001';
  IF v_ts1 != '2026-11-10 09:00:00+00'::timestamptz THEN
    RAISE EXCEPTION 'ASSERTION 9 FAILED: Task 1 reminder_time was not preserved on omitted key! Got: %', v_ts1;
  END IF;

  -- Verify Task 2 cleared reminder_time to NULL
  SELECT reminder_time INTO v_ts2 FROM public.tasks WHERE id = '11111111-1111-1111-1111-000000000002';
  IF v_ts2 IS NOT NULL THEN
    RAISE EXCEPTION 'ASSERTION 9 FAILED: Task 2 reminder_time was not set to NULL! Got: %', v_ts2;
  END IF;

  -- Verify Task 3 updated reminder_time
  SELECT reminder_time INTO v_ts3 FROM public.tasks WHERE id = '11111111-1111-1111-1111-000000000003';
  IF v_ts3 != '2026-11-12 15:30:00+00'::timestamptz THEN
    RAISE EXCEPTION 'ASSERTION 9 FAILED: Task 3 reminder_time was not updated to new timestamp! Got: %', v_ts3;
  END IF;

  -- Verify invalid timestamptz format rejected
  v_err_caught := false;
  BEGIN
    PERFORM public.reorder_tasks(jsonb_build_array(
      jsonb_build_object(
        'id', '11111111-1111-1111-1111-000000000001',
        'date', '2026-11-12',
        'order_index', 0,
        'reminder_time', 'invalid-timestamp-string'
      )
    ));
  EXCEPTION WHEN OTHERS THEN
    v_err_caught := true;
  END;

  IF NOT v_err_caught THEN
    RAISE EXCEPTION 'ASSERTION 9 FAILED: Invalid reminder_time string was accepted!';
  END IF;

  RAISE NOTICE 'ASSERTION 9 PASSED: Omitted vs explicit null vs timestamptz reminder_time handled correctly';
END $$;

-- ------------------------------------------------------------------------------
-- ASSERTION 10: Preservation of unrelated task columns
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  v_t1 public.tasks%ROWTYPE;
  v_t2 public.tasks%ROWTYPE;
  v_t3 public.tasks%ROWTYPE;
BEGIN
  PERFORM set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', true);

  -- Fetch tasks updated in Assertion 9
  SELECT * INTO v_t1 FROM public.tasks WHERE id = '11111111-1111-1111-1111-000000000001';
  SELECT * INTO v_t2 FROM public.tasks WHERE id = '11111111-1111-1111-1111-000000000002';
  SELECT * INTO v_t3 FROM public.tasks WHERE id = '11111111-1111-1111-1111-000000000003';

  -- Verify Task 1 column preservation
  IF v_t1.title != 'User A Task 1'
     OR v_t1.description != 'Description for Task 1'
     OR v_t1.completed != false
     OR v_t1.recurrence != 'daily'
     OR v_t1.priority != 'high'
     OR v_t1.reminder_enabled != true
     OR v_t1.user_id != 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::uuid
  THEN
    RAISE EXCEPTION 'ASSERTION 10 FAILED: Task 1 unrelated columns were modified!';
  END IF;

  -- Verify Task 2 column preservation
  IF v_t2.title != 'User A Task 2'
     OR v_t2.description != 'Description for Task 2'
     OR v_t2.completed != true
     OR v_t2.recurrence != 'weekly'
     OR v_t2.priority != 'medium'
     OR v_t2.reminder_enabled != false
     OR v_t2.user_id != 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::uuid
  THEN
    RAISE EXCEPTION 'ASSERTION 10 FAILED: Task 2 unrelated columns were modified!';
  END IF;

  -- Verify Task 3 column preservation
  IF v_t3.title != 'User A Task 3'
     OR v_t3.description != 'Description for Task 3'
     OR v_t3.completed != false
     OR v_t3.recurrence != 'none'
     OR v_t3.priority != 'low'
     OR v_t3.reminder_enabled != true
     OR v_t3.user_id != 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::uuid
  THEN
    RAISE EXCEPTION 'ASSERTION 10 FAILED: Task 3 unrelated columns were modified!';
  END IF;

  RAISE NOTICE 'ASSERTION 10 PASSED: All unrelated task columns preserved without modification';
END $$;

-- ------------------------------------------------------------------------------
-- ASSERTION 11: Security configuration and function signature verification
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  v_secdef boolean;
  v_config text[];
BEGIN
  SELECT prosecdef, proconfig INTO v_secdef, v_config
  FROM pg_proc p
  JOIN pg_namespace n ON p.pronamespace = n.oid
  WHERE n.nspname = 'public' AND p.proname = 'reorder_tasks';

  IF v_secdef IS NULL THEN
    RAISE EXCEPTION 'ASSERTION 11 FAILED: public.reorder_tasks function not found in pg_proc';
  END IF;

  -- Must be SECURITY INVOKER (prosecdef = false)
  IF v_secdef != false THEN
    RAISE EXCEPTION 'ASSERTION 11 FAILED: Expected SECURITY INVOKER (prosecdef=false), found prosecdef=%', v_secdef;
  END IF;

  -- Must contain search_path = public, pg_temp
  IF NOT ('search_path=public, pg_temp' = ANY(v_config)) THEN
    RAISE EXCEPTION 'ASSERTION 11 FAILED: Expected search_path=public, pg_temp in proconfig, found: %', v_config;
  END IF;

  RAISE NOTICE 'ASSERTION 11 PASSED: Function security invoker and search_path configuration verified';
END $$;

-- ------------------------------------------------------------------------------
-- ASSERTION 12: Batch size ceiling enforcement (> 100 items rejected)
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  v_err_caught boolean := false;
  v_sqlstate text;
  v_oversized_payload jsonb;
BEGIN
  PERFORM set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', true);

  -- Generate 101 items (exceeds limit of 100)
  SELECT jsonb_agg(
    jsonb_build_object(
      'id', lpad(i::text, 8, '0') || '-0000-0000-0000-000000000000',
      'date', '2026-11-10',
      'order_index', i
    )
  )
  INTO v_oversized_payload
  FROM generate_series(1, 101) AS i;

  BEGIN
    PERFORM public.reorder_tasks(v_oversized_payload);
  EXCEPTION WHEN OTHERS THEN
    v_err_caught := true;
    GET STACKED DIAGNOSTICS v_sqlstate = RETURNED_SQLSTATE;
  END;

  IF NOT v_err_caught THEN
    RAISE EXCEPTION 'ASSERTION 12 FAILED: Oversized batch (101 items) was accepted!';
  END IF;

  IF v_sqlstate != '22023' THEN
    RAISE EXCEPTION 'ASSERTION 12 FAILED: Expected SQLSTATE 22023 for oversized batch, got %', v_sqlstate;
  END IF;

  RAISE NOTICE 'ASSERTION 12 PASSED: Batch size ceiling (> 100 items) rejected with SQLSTATE 22023';
END $$;

-- ------------------------------------------------------------------------------
-- ASSERTION 13: Adversarial ISO-8601 Reminder Timestamp Validation
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  v_err_caught boolean;
  v_sqlstate text;
  v_res_ts timestamptz;
BEGIN
  PERFORM set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', true);

  -- 13a: Bare time rejection ("14:00") -> SQLSTATE 22007
  v_err_caught := false;
  v_sqlstate := '';
  BEGIN
    PERFORM public.reorder_tasks(jsonb_build_array(
      jsonb_build_object('id', '11111111-1111-1111-1111-000000000001', 'date', '2026-11-10', 'order_index', 0, 'reminder_time', '14:00')
    ));
  EXCEPTION WHEN OTHERS THEN
    v_err_caught := true;
    GET STACKED DIAGNOSTICS v_sqlstate = RETURNED_SQLSTATE;
  END;
  IF NOT v_err_caught OR v_sqlstate != '22007' THEN
    RAISE EXCEPTION 'ASSERTION 13a FAILED: Bare time "14:00" expected to fail with 22007, got: caught=%, sqlstate=%', v_err_caught, v_sqlstate;
  END IF;

  -- 13b: Timestamp without timezone ("2026-11-10T14:00:00") -> SQLSTATE 22007
  v_err_caught := false;
  v_sqlstate := '';
  BEGIN
    PERFORM public.reorder_tasks(jsonb_build_array(
      jsonb_build_object('id', '11111111-1111-1111-1111-000000000001', 'date', '2026-11-10', 'order_index', 0, 'reminder_time', '2026-11-10T14:00:00')
    ));
  EXCEPTION WHEN OTHERS THEN
    v_err_caught := true;
    GET STACKED DIAGNOSTICS v_sqlstate = RETURNED_SQLSTATE;
  END;
  IF NOT v_err_caught OR v_sqlstate != '22007' THEN
    RAISE EXCEPTION 'ASSERTION 13b FAILED: Local timestamp without timezone expected to fail with 22007, got: caught=%, sqlstate=%', v_err_caught, v_sqlstate;
  END IF;

  -- 13c: Valid UTC timestamp ("2026-11-10T14:00:00Z") -> succeeds
  PERFORM public.reorder_tasks(jsonb_build_array(
    jsonb_build_object('id', '11111111-1111-1111-1111-000000000001', 'date', '2026-11-10', 'order_index', 0, 'reminder_time', '2026-11-10T14:00:00Z')
  ));
  SELECT reminder_time INTO v_res_ts FROM public.tasks WHERE id = '11111111-1111-1111-1111-000000000001';
  IF v_res_ts != '2026-11-10 14:00:00+00'::timestamptz THEN
    RAISE EXCEPTION 'ASSERTION 13c FAILED: Valid UTC timestamp failed to persist correctly! Got: %', v_res_ts;
  END IF;

  -- 13d: Valid explicit offset timestamp ("2026-11-10T14:00:00+05:30") -> succeeds
  PERFORM public.reorder_tasks(jsonb_build_array(
    jsonb_build_object('id', '11111111-1111-1111-1111-000000000001', 'date', '2026-11-10', 'order_index', 0, 'reminder_time', '2026-11-10T14:00:00+05:30')
  ));
  SELECT reminder_time INTO v_res_ts FROM public.tasks WHERE id = '11111111-1111-1111-1111-000000000001';
  IF v_res_ts != '2026-11-10 08:30:00+00'::timestamptz THEN
    RAISE EXCEPTION 'ASSERTION 13d FAILED: Valid explicit offset timestamp failed to persist correctly! Got: %', v_res_ts;
  END IF;

  -- 13e: Invalid calendar date in timestamp ("2026-02-31T14:00:00Z") -> SQLSTATE 22008
  v_err_caught := false;
  v_sqlstate := '';
  BEGIN
    PERFORM public.reorder_tasks(jsonb_build_array(
      jsonb_build_object('id', '11111111-1111-1111-1111-000000000001', 'date', '2026-11-10', 'order_index', 0, 'reminder_time', '2026-02-31T14:00:00Z')
    ));
  EXCEPTION WHEN OTHERS THEN
    v_err_caught := true;
    GET STACKED DIAGNOSTICS v_sqlstate = RETURNED_SQLSTATE;
  END;
  IF NOT v_err_caught OR v_sqlstate != '22008' THEN
    RAISE EXCEPTION 'ASSERTION 13e FAILED: Calendar overflow 2026-02-31 expected to fail with 22008, got: caught=%, sqlstate=%', v_err_caught, v_sqlstate;
  END IF;

  -- 13f: Invalid time component: hour 25 ("2026-11-10T25:00:00Z") -> SQLSTATE 22008
  v_err_caught := false;
  v_sqlstate := '';
  BEGIN
    PERFORM public.reorder_tasks(jsonb_build_array(
      jsonb_build_object('id', '11111111-1111-1111-1111-000000000001', 'date', '2026-11-10', 'order_index', 0, 'reminder_time', '2026-11-10T25:00:00Z')
    ));
  EXCEPTION WHEN OTHERS THEN
    v_err_caught := true;
    GET STACKED DIAGNOSTICS v_sqlstate = RETURNED_SQLSTATE;
  END;
  IF NOT v_err_caught OR v_sqlstate != '22008' THEN
    RAISE EXCEPTION 'ASSERTION 13f FAILED: Hour 25 expected to fail with 22008, got: caught=%, sqlstate=%', v_err_caught, v_sqlstate;
  END IF;

  -- 13g: Invalid timezone offset (+25:00) -> SQLSTATE 22009
  v_err_caught := false;
  v_sqlstate := '';
  BEGIN
    PERFORM public.reorder_tasks(jsonb_build_array(
      jsonb_build_object('id', '11111111-1111-1111-1111-000000000001', 'date', '2026-11-10', 'order_index', 0, 'reminder_time', '2026-11-10T14:00:00+25:00')
    ));
  EXCEPTION WHEN OTHERS THEN
    v_err_caught := true;
    GET STACKED DIAGNOSTICS v_sqlstate = RETURNED_SQLSTATE;
  END;
  IF NOT v_err_caught OR v_sqlstate != '22009' THEN
    RAISE EXCEPTION 'ASSERTION 13g FAILED: Invalid offset +25:00 expected to fail with 22009, got: caught=%, sqlstate=%', v_err_caught, v_sqlstate;
  END IF;

  -- 13h: Non-string, non-null value (number 12345) -> SQLSTATE 22023
  v_err_caught := false;
  v_sqlstate := '';
  BEGIN
    PERFORM public.reorder_tasks(jsonb_build_array(
      jsonb_build_object('id', '11111111-1111-1111-1111-000000000001', 'date', '2026-11-10', 'order_index', 0, 'reminder_time', 12345)
    ));
  EXCEPTION WHEN OTHERS THEN
    v_err_caught := true;
    GET STACKED DIAGNOSTICS v_sqlstate = RETURNED_SQLSTATE;
  END;
  IF NOT v_err_caught OR v_sqlstate != '22023' THEN
    RAISE EXCEPTION 'ASSERTION 13h FAILED: Number reminder_time expected to fail with 22023, got: caught=%, sqlstate=%', v_err_caught, v_sqlstate;
  END IF;

  -- 13i: Explicit JSON null clears reminder to NULL
  PERFORM public.reorder_tasks(jsonb_build_array(
    jsonb_build_object('id', '11111111-1111-1111-1111-000000000001', 'date', '2026-11-10', 'order_index', 0, 'reminder_time', null)
  ));
  SELECT reminder_time INTO v_res_ts FROM public.tasks WHERE id = '11111111-1111-1111-1111-000000000001';
  IF v_res_ts IS NOT NULL THEN
    RAISE EXCEPTION 'ASSERTION 13i FAILED: Explicit JSON null did not clear reminder_time to NULL! Got: %', v_res_ts;
  END IF;

  -- 13j: Omitted property preserves existing database reminder value
  -- First seed a known timestamp
  UPDATE public.tasks SET reminder_time = '2026-11-10 11:30:00+00'::timestamptz WHERE id = '11111111-1111-1111-1111-000000000001';
  PERFORM public.reorder_tasks(jsonb_build_array(
    jsonb_build_object('id', '11111111-1111-1111-1111-000000000001', 'date', '2026-11-10', 'order_index', 5)
  ));
  SELECT reminder_time INTO v_res_ts FROM public.tasks WHERE id = '11111111-1111-1111-1111-000000000001';
  IF v_res_ts != '2026-11-10 11:30:00+00'::timestamptz THEN
    RAISE EXCEPTION 'ASSERTION 13j FAILED: Omitted reminder property did not preserve existing database value! Got: %', v_res_ts;
  END IF;

  RAISE NOTICE 'ASSERTION 13 PASSED: Adversarial ISO-8601 reminder timestamp validation and SQLSTATE mapping verified';
END $$;

-- ------------------------------------------------------------------------------
-- ASSERTION 14: Mid-mutation partial-write rollback on post-UPDATE row-count
-- mismatch (Step 12 SQLSTATE 40001 failure)
--
-- Objective:
-- Prove that when an in-flight reorder_tasks call mutates some rows in Step 11
-- but fails at Step 12 (ROW_COUNT <> total_items -> SQLSTATE 40001), the entire
-- transaction aborts and all partial row modifications are physically rolled back.
--
-- Mechanism & PostgreSQL Subtransaction Semantics:
-- In PostgreSQL, custom GUC settings made via set_config() are tied to subtransaction
-- nesting levels (AtEOXact_GUC in guc.c) and are discarded when an exception subtransaction
-- rolls back. In contrast, PostgreSQL sequence operations (setval, nextval) are strictly
-- non-transactional (as documented in PostgreSQL Sequence Manipulation Functions) and
-- are NEVER undone when a transaction or subtransaction aborts.
--
-- 1. Create temporary helper sequences in public schema to record trigger execution.
-- 2. Attach a BEFORE UPDATE trigger to public.tasks.
-- 3. When Step 11 executes the batch UPDATE for [Task 1, Task 2]:
--    - For Task 1: sets sequence _test_seq_task1_updated to 42, records NEW.order_index
--      (99) into _test_seq_task1_order, and returns NEW (row is updated in heap).
--    - For Task 2: sets sequence _test_seq_task2_suppressed to 77 and returns NULL
--      (row update is suppressed).
-- 4. Step 11 completes with ROW_COUNT = 1.
-- 5. Step 12 detects v_updated_rows (1) <> v_total_items (2) and raises SQLSTATE 40001.
-- 6. The PL/pgSQL EXCEPTION block catches SQLSTATE 40001 and rolls back the subtransaction.
-- 7. Verify:
--    - SQLSTATE 40001 was raised and caught.
--    - Sequence _test_seq_task1_updated is 42 (surviving rollback, proving Task 1 trigger path executed).
--    - Sequence _test_seq_task1_order is 99 (proving Task 1 was mutated in-flight to 99).
--    - Sequence _test_seq_task2_suppressed is 77 (proving Task 2 update was suppressed).
--    - In the physical database, Task 1 order_index remains 0 (NOT 99), proving
--      true physical rollback of the in-flight mutation upon Step 12 exception.
--    - Task 2 order_index remains 1.
-- ------------------------------------------------------------------------------
RESET ROLE;

-- 1. Ensure clean baseline values for User A Task 1 and Task 2
UPDATE public.tasks
SET order_index = 0, date = '2026-11-10'
WHERE id = '11111111-1111-1111-1111-000000000001';

UPDATE public.tasks
SET order_index = 1, date = '2026-11-10'
WHERE id = '11111111-1111-1111-1111-000000000002';

-- 2. Create non-transactional helper sequences to capture in-flight mutation proof
DROP SEQUENCE IF EXISTS public._test_seq_task1_updated;
DROP SEQUENCE IF EXISTS public._test_seq_task1_order;
DROP SEQUENCE IF EXISTS public._test_seq_task2_suppressed;

CREATE SEQUENCE public._test_seq_task1_updated START WITH 1;
CREATE SEQUENCE public._test_seq_task1_order START WITH 1;
CREATE SEQUENCE public._test_seq_task2_suppressed START WITH 1;

GRANT USAGE, SELECT ON SEQUENCE public._test_seq_task1_updated TO authenticated;
GRANT USAGE, SELECT ON SEQUENCE public._test_seq_task1_order TO authenticated;
GRANT USAGE, SELECT ON SEQUENCE public._test_seq_task2_suppressed TO authenticated;

-- 3. Create helper trigger function and trigger to selectively suppress Task 2 update
CREATE OR REPLACE FUNCTION public._test_trg_suppress_task_update()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  IF NEW.id = '11111111-1111-1111-1111-000000000001' THEN
    -- In PostgreSQL, setval is non-transactional and survives subtransaction rollback
    PERFORM setval('public._test_seq_task1_updated', 42, true);
    PERFORM setval('public._test_seq_task1_order', NEW.order_index, true);
    RETURN NEW;
  ELSIF NEW.id = '11111111-1111-1111-1111-000000000002' THEN
    -- Suppress update on Task 2 so Step 11 updates 1 row instead of 2
    PERFORM setval('public._test_seq_task2_suppressed', 77, true);
    RETURN NULL;
  END IF;
  RETURN NEW;
END;
$$;

GRANT EXECUTE ON FUNCTION public._test_trg_suppress_task_update() TO authenticated;

DROP TRIGGER IF EXISTS trg_test_atomic_rollback ON public.tasks;
CREATE TRIGGER trg_test_atomic_rollback
BEFORE UPDATE ON public.tasks
FOR EACH ROW
EXECUTE FUNCTION public._test_trg_suppress_task_update();

-- 4. Switch to authenticated role and invoke reorder_tasks targeting Task 1 and Task 2
SET ROLE authenticated;

DO $$
DECLARE
  v_err_caught boolean := false;
  v_sqlstate text := '';
  v_sqlerrm text := '';
  v_seq_task1_updated bigint;
  v_seq_task1_order bigint;
  v_seq_task2_suppressed bigint;
  v_task1_order integer;
  v_task1_date date;
  v_task2_order integer;
  v_task2_date date;
BEGIN
  PERFORM set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', true);

  BEGIN
    -- Attempt reorder: Task 1 -> order_index 99, Task 2 -> order_index 88
    PERFORM public.reorder_tasks(jsonb_build_array(
      jsonb_build_object('id', '11111111-1111-1111-1111-000000000001', 'date', '2026-11-10', 'order_index', 99),
      jsonb_build_object('id', '11111111-1111-1111-1111-000000000002', 'date', '2026-11-10', 'order_index', 88)
    ));
  EXCEPTION WHEN OTHERS THEN
    v_err_caught := true;
    GET STACKED DIAGNOSTICS
      v_sqlstate = RETURNED_SQLSTATE,
      v_sqlerrm = MESSAGE_TEXT;
  END;

  -- 5a. Verify that Step 12 row-count mismatch raised SQLSTATE 40001
  IF NOT v_err_caught THEN
    RAISE EXCEPTION 'ASSERTION 14 FAILED: Expected exception from reorder_tasks, but call succeeded!';
  END IF;

  IF v_sqlstate != '40001' THEN
    RAISE EXCEPTION 'ASSERTION 14 FAILED: Expected SQLSTATE 40001 (serialization_failure), got: % (%)', v_sqlstate, v_sqlerrm;
  END IF;

  IF v_sqlerrm NOT LIKE 'Failed to update all tasks: expected 2, updated 1%' THEN
    RAISE EXCEPTION 'ASSERTION 14 FAILED: Unexpected error message: %', v_sqlerrm;
  END IF;

  -- 5b. Verify non-transactional sequence evidence that survived subtransaction rollback
  SELECT last_value INTO v_seq_task1_updated FROM public._test_seq_task1_updated;
  IF v_seq_task1_updated != 42 THEN
    RAISE EXCEPTION 'ASSERTION 14 FAILED: Task 1 trigger path did not execute! Expected sequence value 42, got %', v_seq_task1_updated;
  END IF;

  SELECT last_value INTO v_seq_task1_order FROM public._test_seq_task1_order;
  IF v_seq_task1_order != 99 THEN
    RAISE EXCEPTION 'ASSERTION 14 FAILED: Task 1 mutation order_index was %, expected 99', v_seq_task1_order;
  END IF;

  SELECT last_value INTO v_seq_task2_suppressed FROM public._test_seq_task2_suppressed;
  IF v_seq_task2_suppressed != 77 THEN
    RAISE EXCEPTION 'ASSERTION 14 FAILED: Task 2 was not suppressed by trigger! Expected sequence value 77, got %', v_seq_task2_suppressed;
  END IF;

  -- 5c. Verify Task 1 physical database state: order_index MUST be rolled back to 0 (NOT 99)
  SELECT order_index, date INTO v_task1_order, v_task1_date
  FROM public.tasks
  WHERE id = '11111111-1111-1111-1111-000000000001';

  IF v_task1_order != 0 OR v_task1_date != '2026-11-10'::date THEN
    RAISE EXCEPTION 'ASSERTION 14 FAILED: Task 1 partial write leaked! Expected order_index 0, got %; date %', v_task1_order, v_task1_date;
  END IF;

  -- 5d. Verify Task 2 physical database state: order_index MUST remain 1
  SELECT order_index, date INTO v_task2_order, v_task2_date
  FROM public.tasks
  WHERE id = '11111111-1111-1111-1111-000000000002';

  IF v_task2_order != 1 OR v_task2_date != '2026-11-10'::date THEN
    RAISE EXCEPTION 'ASSERTION 14 FAILED: Task 2 state corrupted! Expected order_index 1, got %; date %', v_task2_order, v_task2_date;
  END IF;

  RAISE NOTICE 'ASSERTION 14 PASSED: Step 12 row-count mismatch failure (SQLSTATE 40001) and atomic rollback verified';
END $$;

-- 6. Clean up trigger, trigger function, and sequences as privileged table owner
RESET ROLE;
DROP TRIGGER IF EXISTS trg_test_atomic_rollback ON public.tasks;
DROP FUNCTION IF EXISTS public._test_trg_suppress_task_update();
DROP SEQUENCE IF EXISTS public._test_seq_task1_updated;
DROP SEQUENCE IF EXISTS public._test_seq_task1_order;
DROP SEQUENCE IF EXISTS public._test_seq_task2_suppressed;

-- Reset session role back to connection user
RESET ROLE;

ROLLBACK;
