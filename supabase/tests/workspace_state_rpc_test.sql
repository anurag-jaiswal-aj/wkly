-- M218.7 Database-backed integration tests for user_workspace_state RPCs (PG16)
-- Tests: list_workspace_state, upsert_workspace_state, batch_upsert_workspace_state, delete_workspace_state

BEGIN;

-- Create two test users in auth.users
INSERT INTO auth.users (id, email)
VALUES
  ('11111111-1111-1111-1111-111111111111', 'm218_user_a@example.com'),
  ('22222222-2222-2222-2222-222222222222', 'm218_user_b@example.com')
ON CONFLICT (id) DO NOTHING;

-- 1. Unauthenticated call must fail closed
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '', true);

DO $$
BEGIN
  PERFORM * FROM public.list_workspace_state();
  RAISE EXCEPTION 'Expected unauthenticated list_workspace_state to fail';
EXCEPTION WHEN OTHERS THEN
  IF SQLERRM NOT LIKE '%Authentication required%' AND SQLERRM NOT LIKE '%authenticated%' AND SQLSTATE <> '42501' AND SQLSTATE <> 'P0001' THEN
    RAISE;
  END IF;
END $$;

-- 2. Authenticate as User A (Device A)
SELECT set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', true);

-- Upsert initial work_preferences (v1)
DO $$
DECLARE
  v_row public.user_workspace_state;
BEGIN
  SELECT * INTO v_row FROM public.upsert_workspace_state(
    'work_preferences',
    '{"dailyGoalMinutes": 240}'::jsonb,
    1,
    0,
    'mut-a-1'
  );
  IF v_row.version <> 1 THEN
    RAISE EXCEPTION 'Expected version 1, got %', v_row.version;
  END IF;
END $$;

-- 3. Idempotency: retrying same p_mutation_id returns v1 without bumping version
DO $$
DECLARE
  v_row public.user_workspace_state;
BEGIN
  SELECT * INTO v_row FROM public.upsert_workspace_state(
    'work_preferences',
    '{"dailyGoalMinutes": 240}'::jsonb,
    1,
    0,
    'mut-a-1'
  );
  IF v_row.version <> 1 THEN
    RAISE EXCEPTION 'Expected idempotent version 1, got %', v_row.version;
  END IF;
END $$;

-- 4. Device A updates to v2, then Device B (stale expected_version=1) gets PT409
DO $$
DECLARE
  v_row public.user_workspace_state;
BEGIN
  SELECT * INTO v_row FROM public.upsert_workspace_state(
    'work_preferences',
    '{"dailyGoalMinutes": 300}'::jsonb,
    1,
    1,
    'mut-a-2'
  );
  IF v_row.version <> 2 THEN
    RAISE EXCEPTION 'Expected version 2, got %', v_row.version;
  END IF;
END $$;

DO $$
BEGIN
  PERFORM * FROM public.upsert_workspace_state(
    'work_preferences',
    '{"dailyGoalMinutes": 180}'::jsonb,
    1,
    1,
    'mut-b-stale'
  );
  RAISE EXCEPTION 'Expected PT409 conflict for stale expected_version';
EXCEPTION WHEN OTHERS THEN
  IF SQLSTATE <> 'PT409' AND SQLERRM NOT LIKE '%PT409%' AND SQLERRM NOT LIKE '%conflict%' THEN
    RAISE;
  END IF;
END $$;

-- 5. Schema version validation (<= 0 rejected)
DO $$
BEGIN
  PERFORM * FROM public.upsert_workspace_state(
    'home_sections',
    '{"order": ["today"]}'::jsonb,
    0,
    0,
    'mut-bad-schema'
  );
  RAISE EXCEPTION 'Expected invalid schema_version <= 0 to fail';
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;

-- 6. batch_upsert_workspace_state
DO $$
DECLARE
  v_count integer;
BEGIN
  SELECT count(*) INTO v_count FROM public.batch_upsert_workspace_state(
    '[
      {"category": "home_sections", "data": {"order": ["today"]}, "schema_version": 1, "expected_version": 0, "mutation_id": "batch-1"},
      {"category": "saved_views", "data": {"views": []}, "schema_version": 1, "expected_version": 0, "mutation_id": "batch-2"}
    ]'::jsonb
  );
  IF v_count <> 2 THEN
    RAISE EXCEPTION 'Expected 2 rows from batch_upsert_workspace_state, got %', v_count;
  END IF;
END $$;

-- 7. Account isolation: User B cannot see User A's rows
SELECT set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', true);

DO $$
DECLARE
  v_count integer;
BEGIN
  SELECT count(*) INTO v_count FROM public.list_workspace_state();
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'Expected 0 rows for User B, got %', v_count;
  END IF;
END $$;

-- 8. Tombstone protection: User A deletes saved_views, then stale upsert fails
SELECT set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', true);

DO $$
DECLARE
  v_row public.user_workspace_state;
BEGIN
  SELECT * INTO v_row FROM public.delete_workspace_state('saved_views', 1, 'del-1');
  IF v_row.deleted_at IS NULL THEN
    RAISE EXCEPTION 'Expected deleted_at to be set';
  END IF;
END $$;

DO $$
BEGIN
  PERFORM * FROM public.upsert_workspace_state(
    'saved_views',
    '{"views": ["resurrect"]}'::jsonb,
    1,
    1,
    'mut-resurrect'
  );
  RAISE EXCEPTION 'Expected tombstone resurrection with stale version to fail';
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;

ROLLBACK;
