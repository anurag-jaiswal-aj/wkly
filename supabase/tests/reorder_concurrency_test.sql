-- ==============================================================================
-- Wkly Multi-Session Concurrency Test Suite: Atomic Task Reorder RPC
-- File: supabase/tests/reorder_concurrency_test.sql
--
-- PURPOSE:
-- Documents the multi-session concurrency test methodology, locking guarantees,
-- and race-condition scenarios for public.reorder_tasks(jsonb).
--
-- AUTOMATED EXECUTION:
-- Because genuine multi-session concurrency cannot be evaluated within a single
-- psql process, these scenarios are orchestrated by:
--   scripts/test-reorder-concurrency.sh
-- and backed by modular SQL session files in:
--   supabase/tests/concurrency/
--
-- SCENARIOS COVERED:
-- 1. Overlapping Reorder Requests with Inverted Input Ordering (Acyclic Lock Wait Graph)
-- 2. Lock Timeout Enforcement Under Unyielding Row Contention (SQLSTATE 55P03 at 2.0s)
-- 3. Concurrent Deletion During Reorder (TOCTOU Race Prevention -> SQLSTATE 42501)
-- 4. Concurrent Foreign Key Verification (FOR NO KEY UPDATE non-blocking with KEY SHARE)
--
-- RUNNER COMMAND:
--   export WKLY_ALLOW_EPHEMERAL_DB=1
--   bash ./scripts/test-reorder-concurrency.sh
-- ==============================================================================

-- ==============================================================================
-- SETUP FIXTURES (Run once before concurrent session tests)
-- ==============================================================================
BEGIN;

-- Ensure auth.uid() function exists for test execution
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

-- Create test user in auth.users
INSERT INTO auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data, is_super_admin)
VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'concurrency-user@wkly-test.internal', '', now(), now(), now(), '{"provider":"email","providers":["email"]}', '{}', false)
ON CONFLICT (id) DO NOTHING;

-- Seed initial test tasks with distinct, sortable UUIDs
DELETE FROM public.tasks WHERE id IN (
  '11111111-0000-0000-0000-000000000001',
  '22222222-0000-0000-0000-000000000002',
  '33333333-0000-0000-0000-000000000003'
);

INSERT INTO public.tasks (id, user_id, title, date, order_index, reminder_time, completed)
VALUES
  ('11111111-0000-0000-0000-000000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Concurrency Task 1', '2026-11-10', 0, '2026-11-10 09:00:00+00', false),
  ('22222222-0000-0000-0000-000000000002', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Concurrency Task 2', '2026-11-10', 1, '2026-11-10 10:00:00+00', false),
  ('33333333-0000-0000-0000-000000000003', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Concurrency Task 3', '2026-11-10', 2, '2026-11-10 11:00:00+00', false);

COMMIT;


-- ==============================================================================
-- SCENARIO 1: Overlapping Reorder Requests with Inverted Input Ordering
--
-- Objective:
-- Prove that submitting two concurrent reorders containing the same tasks in opposite
-- array ordering does NOT result in a PostgreSQL deadlock (SQLSTATE 40P01) between cooperating calls.
--
-- Mechanism:
-- Migration 007 uses sequential deterministic row locking:
--   FOR v_lock_id IN SELECT DISTINCT (elem->>'id')::uuid ... ORDER BY 1 ASC
-- Regardless of the client's input array order, both sessions acquire locks in
-- strictly ascending UUID order (11111111... first, then 22222222...).
-- Session 2 blocks cleanly behind Session 1 on the first row rather than acquiring
-- the second row and forming a circular wait graph.
--
-- Concurrency Boundaries & Honest Limitations:
-- - This guarantee applies strictly between cooperating reorder_tasks callers.
-- - Deadlocks are NOT impossible if an external, uncoordinated transaction
--   (e.g., raw SQL update or background worker) acquires locks out of UUID order.
-- - The 2-second lock_timeout (SET LOCAL lock_timeout = '2s') guarantees fail-fast
--   behavior (SQLSTATE 55P03) rather than hanging worker connections indefinitely.
-- ==============================================================================

-- [SESSION 1 - Step 1]
-- Begin transaction, authenticate, and initiate reorder [Task 1, Task 2]
/*
BEGIN;
SELECT set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', true);
-- Hold lock for 1 second to ensure Session 2 starts concurrently
SELECT pg_sleep(0.5);
SELECT public.reorder_tasks(jsonb_build_array(
  jsonb_build_object('id', '11111111-0000-0000-0000-000000000001', 'date', '2026-11-10', 'order_index', 1),
  jsonb_build_object('id', '22222222-0000-0000-0000-000000000002', 'date', '2026-11-10', 'order_index', 0)
));
-- Keep transaction open briefly
SELECT pg_sleep(0.5);
COMMIT;
*/

-- [SESSION 2 - Step 2 (Run concurrently with Session 1)]
-- Begin transaction, authenticate, and initiate reorder in REVERSE order [Task 2, Task 1]
/*
BEGIN;
SELECT set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', true);
SELECT public.reorder_tasks(jsonb_build_array(
  jsonb_build_object('id', '22222222-0000-0000-0000-000000000002', 'date', '2026-11-10', 'order_index', 1),
  jsonb_build_object('id', '11111111-0000-0000-0000-000000000001', 'date', '2026-11-10', 'order_index', 0)
));
COMMIT;
*/

-- [EXPECTED OUTCOME]
-- Both transactions commit cleanly in sequence.
-- Zero deadlocks (SQLSTATE 40P01 is NOT raised).
-- Final database state matches the second committing transaction.


-- ==============================================================================
-- SCENARIO 2: Lock Timeout Enforcement Under Unyielding Row Contention
--
-- Objective:
-- Prove that a reorder request fails fast with SQLSTATE 55P03 (lock_not_available)
-- when an unyielding transaction holds an exclusive row lock for > 2 seconds,
-- rather than hanging worker connections indefinitely.
--
-- Mechanism:
-- Migration 007 executes SET LOCAL lock_timeout = '2s'.
-- When row lock acquisition on v_lock_id exceeds 2000ms, PostgreSQL aborts
-- the statement with error code 55P03.
-- ==============================================================================

-- [SESSION 1 - Step 1]
-- Acquire and hold exclusive row lock on Task 1 for 4 seconds
/*
BEGIN;
SELECT set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', true);
SELECT 1 FROM public.tasks
WHERE id = '11111111-0000-0000-0000-000000000001'
FOR UPDATE;
SELECT pg_sleep(4);
COMMIT;
*/

-- [SESSION 2 - Step 2 (Start immediately while Session 1 is in pg_sleep)]
/*
BEGIN;
SELECT set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', true);
-- reorder_tasks attempts to lock Task 1, blocks, and times out at 2.0s
SELECT public.reorder_tasks(jsonb_build_array(
  jsonb_build_object('id', '11111111-0000-0000-0000-000000000001', 'date', '2026-11-10', 'order_index', 5)
));
-- Expect SQLSTATE 55P03: canceling statement due to lock timeout
ROLLBACK;
*/

-- [EXPECTED OUTCOME]
-- Session 2 fails after 2000ms with SQLSTATE 55P03.
-- Transaction rolls back with zero partial changes.


-- ==============================================================================
-- SCENARIO 3: Concurrent Deletion During Reorder (TOCTOU Race Prevention)
--
-- Objective:
-- Prove that if a targeted task is concurrently deleted while a reorder request
-- is processing, the reorder request aborts atomically with SQLSTATE 42501,
-- rolling back all modifications to previously locked tasks in the batch.
--
-- Mechanism:
-- In Migration 007:
--   PERFORM 1 FROM public.tasks WHERE id = v_lock_id AND user_id = v_user_id FOR NO KEY UPDATE;
--   IF NOT FOUND THEN
--     RAISE EXCEPTION 'One or more tasks not found or not owned by authenticated user'
--       USING ERRCODE = '42501';
--   END IF;
--
-- Synchronization & Verified Lock Contention (Workstream B):
-- 1. Session 1 signals a deterministic filesystem barrier ($S3_READY_FILE) via psql \!
--    immediately after completing DELETE FROM public.tasks WHERE id = Task 2, while holding
--    the row lock inside an open transaction.
-- 2. The runner launches Session 2 and observes PostgreSQL's pg_stat_activity using
--    pg_blocking_pids:
--      SELECT count(*) FROM pg_stat_activity a2
--      JOIN pg_stat_activity a1 ON a1.pid = ANY(pg_blocking_pids(a2.pid))
--      WHERE a2.application_name = 'wkly_s3_session2_...'
--        AND a1.application_name = 'wkly_s3_session1_...';
-- 3. Only after this lock wait is empirically verified does the runner signal Session 1
--    ($S3_RELEASE_FILE) to execute COMMIT.
-- 4. Session 2 unblocks under Read Committed MVCC, evaluates NOT FOUND on Task 2, and
--    aborts with SQLSTATE 42501.
--
-- Note on Rollback Verification:
-- Scenario 3 proves pre-write TOCTOU lock contention & rejection: Session 2 is rejected
-- at Step 10 before Step 11 UPDATE is executed. Genuine mid-mutation partial-write rollback
-- is verified by Assertion 14 in atomic_reorder_rpc_test.sql.
-- ==============================================================================

-- [SESSION 1 - Step 1]
-- Delete Task 2, signal readiness barrier, and hold transaction until release signal
/*
BEGIN;
SELECT set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', true);
DELETE FROM public.tasks WHERE id = '22222222-0000-0000-0000-000000000002';
\! [ -n "$S3_READY_FILE" ] && touch "$S3_READY_FILE" || true
\echo S3_SESSION1_DELETE_COMPLETE
\! max_iter=60; iter=0; while [ -n "$S3_RELEASE_FILE" ] && [ ! -f "$S3_RELEASE_FILE" ]; do sleep 0.05; iter=$((iter+1)); if [ "$iter" -ge "$max_iter" ]; then echo "S3_SESSION1_TIMEOUT" >&2; exit 1; fi; done
COMMIT;
*/

-- [SESSION 2 - Step 2]
-- Attempt reorder targeting [Task 1, Task 2]
/*
BEGIN;
SELECT set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', true);
SELECT public.reorder_tasks(jsonb_build_array(
  jsonb_build_object('id', '11111111-0000-0000-0000-000000000001', 'date', '2026-11-10', 'order_index', 99),
  jsonb_build_object('id', '22222222-0000-0000-0000-000000000002', 'date', '2026-11-10', 'order_index', 1)
));
-- Expect SQLSTATE 42501: One or more tasks not found or not owned by authenticated user
ROLLBACK;
*/

-- [EXPECTED OUTCOME]
-- Session 2 fails with SQLSTATE 42501 at Step 10 before any UPDATE executes.
-- Task 1 order_index remains 0 (pre-write TOCTOU rejection).


-- ==============================================================================
-- SCENARIO 4: Concurrent Foreign Key Verification (FOR NO KEY UPDATE non-blocking)
--
-- Objective:
-- Demonstrate that FOR NO KEY UPDATE permits concurrent sessions to acquire
-- FOR KEY SHARE locks (e.g. inserting related records with foreign keys referencing tasks).
--
-- Mechanism:
-- FOR NO KEY UPDATE does not conflict with FOR KEY SHARE locks taken by
-- PostgreSQL foreign key integrity checks.
-- ==============================================================================

-- [SESSION 1 - Step 1]
-- Lock Task 1 using reorder_tasks inside an uncommitted transaction
/*
BEGIN;
SELECT set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', true);
SELECT public.reorder_tasks(jsonb_build_array(
  jsonb_build_object('id', '11111111-0000-0000-0000-000000000001', 'date', '2026-11-10', 'order_index', 9)
));
-- Keep transaction open
SELECT pg_sleep(2);
COMMIT;
*/

-- [SESSION 2 - Step 2 (Run while Session 1 is in pg_sleep)]
-- Concurrently create a subtask referencing Task 1 (requires FOR KEY SHARE on tasks)
/*
BEGIN;
SELECT set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', true);
INSERT INTO public.subtasks (id, task_id, title, completed, order_index)
VALUES ('99999999-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001', 'Subtask under reordering task', false, 0);
COMMIT;
*/

-- [EXPECTED OUTCOME]
-- Session 2 does NOT block on Session 1! It commits immediately because
-- FOR NO KEY UPDATE does not conflict with FOR KEY SHARE.
