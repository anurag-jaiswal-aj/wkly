-- SQL Regression Tests for Migrations 008, 009, and 010
BEGIN;

CREATE SCHEMA IF NOT EXISTS auth;
INSERT INTO auth.users (id) VALUES ('11111111-1111-1111-1111-111111111111') ON CONFLICT DO NOTHING;
INSERT INTO auth.users (id) VALUES ('22222222-2222-2222-2222-222222222222') ON CONFLICT DO NOTHING;

-- 1. Test Migration 010 create_task + 008 versioning & subtask ownership
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', true);

DO $$
DECLARE
  v_task public.tasks;
  v_updated public.tasks;
  v_sub_uid UUID;
  v_sub_ver BIGINT;
  v_seq_before BIGINT;
  v_seq_after BIGINT;
BEGIN
  -- create_task
  v_task := public.create_task(
    '{"title":"Phase 5.1 Task","date":"2026-12-01","order_index":1}'::jsonb,
    '[{"title":"Sub 1","completed":false,"order_index":0}]'::jsonb,
    '{}'::uuid[]
  );
  IF v_task.version <> 1 THEN
    RAISE EXCEPTION 'Expected initial version 1, got %', v_task.version;
  END IF;

  SELECT user_id, version INTO v_sub_uid, v_sub_ver FROM public.subtasks WHERE task_id = v_task.id;
  IF v_sub_uid <> '11111111-1111-1111-1111-111111111111' OR v_sub_ver <> 1 THEN
    RAISE EXCEPTION 'Subtask ownership/version mismatch';
  END IF;

  -- update_task with valid expected_version = 1 -> version = 2
  v_updated := public.update_task(v_task.id, 1, '{"title":"Updated Title"}'::jsonb, NULL, NULL);
  IF v_updated.version <> 2 OR v_updated.title <> 'Updated Title' THEN
    RAISE EXCEPTION 'update_task failed to increment version';
  END IF;

  -- update_task with stale expected_version = 1 -> PT409
  BEGIN
    PERFORM public.update_task(v_task.id, 1, '{"title":"Stale"}'::jsonb, NULL, NULL);
    RAISE EXCEPTION 'Expected PT409 on stale version';
  EXCEPTION WHEN SQLSTATE 'PT409' THEN
    NULL;
  END;

  -- update_task with NULL expected_version -> 22023
  BEGIN
    PERFORM public.update_task(v_task.id, NULL, '{"title":"NullVer"}'::jsonb, NULL, NULL);
    RAISE EXCEPTION 'Expected 22023 on NULL expected_version';
  EXCEPTION WHEN SQLSTATE '22023' THEN
    NULL;
  END;

  -- Cross-tenant update_task -> PT404
  PERFORM set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', true);
  BEGIN
    PERFORM public.update_task(v_task.id, 2, '{"title":"Hijack"}'::jsonb, NULL, NULL);
    RAISE EXCEPTION 'Expected PT404 on cross-tenant update';
  EXCEPTION WHEN SQLSTATE 'PT404' THEN
    NULL;
  END;

  -- Switch back to User 1 and test delete_task MVCC cascade suppression
  PERFORM set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', true);
  SELECT last_seq INTO v_seq_before FROM public.user_event_counters WHERE user_id = '11111111-1111-1111-1111-111111111111';
  PERFORM public.delete_task(v_task.id, 2);
  SELECT last_seq INTO v_seq_after FROM public.user_event_counters WHERE user_id = '11111111-1111-1111-1111-111111111111';

  -- Only 1 event (task.deleted) should be emitted; subtask.deleted suppressed by MVCC check
  IF v_seq_after <> v_seq_before + 1 THEN
    RAISE EXCEPTION 'Expected 1 event on parent delete (MVCC cascade suppression), got %', (v_seq_after - v_seq_before);
  END IF;
END $$;

RESET ROLE;

-- 2. Test retention interval validation
DO $$
BEGIN
  BEGIN
    PERFORM public.purge_expired_user_events(interval '-1 day');
    RAISE EXCEPTION 'Expected 22023 on negative retention';
  EXCEPTION WHEN SQLSTATE '22023' THEN
    NULL;
  END;
  PERFORM public.purge_expired_user_events(interval '7 days');

  -- 3. Verify legacy reorder_tasks(jsonb) is revoked from authenticated/anon/PUBLIC and reorder_tasks_occ is granted
  IF has_function_privilege('authenticated', 'public.reorder_tasks(jsonb)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Legacy reorder_tasks(jsonb) must NOT be executable by authenticated';
  END IF;
  IF has_function_privilege('anon', 'public.reorder_tasks(jsonb)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Legacy reorder_tasks(jsonb) must NOT be executable by anon';
  END IF;
  IF NOT has_function_privilege('authenticated', 'public.reorder_tasks_occ(jsonb)', 'EXECUTE') THEN
    RAISE EXCEPTION 'reorder_tasks_occ(jsonb) must be executable by authenticated';
  END IF;
END $$;

ROLLBACK;
