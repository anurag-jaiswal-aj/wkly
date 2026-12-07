-- ==============================================================================
-- Wkly SQL Verification: Recurrence Root-Parent & Idempotency (Migration 013)
-- Runs inside a rolled-back transaction against the disposable local DB harness.
-- ==============================================================================

\set ON_ERROR_STOP on

BEGIN;

INSERT INTO auth.users (
  id, instance_id, aud, role, email, encrypted_password,
  email_confirmed_at, created_at, updated_at, raw_app_meta_data,
  raw_user_meta_data, is_super_admin
)
VALUES (
  'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
  '00000000-0000-0000-0000-000000000000',
  'authenticated',
  'authenticated',
  'recurrence-5e@wkly-test.internal',
  '',
  now(), now(), now(),
  '{"provider":"email","providers":["email"]}',
  '{}',
  false
)
ON CONFLICT (id) DO NOTHING;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', true);

DO $$
DECLARE
  v_tag public.tags;
  v_root public.tasks;
  v_gen1 public.tasks;
  v_gen2 public.tasks;
  v_toggled public.tasks;
  v_count INTEGER;
  v_subtask_completed BOOLEAN;
BEGIN
  -- 1. Create a tag and root weekly task with 1 completed subtask
  v_tag := public.create_tag('RecurringTag', '#111827');

  v_root := public.create_task(
    jsonb_build_object(
      'title', 'Weekly Sync',
      'description', 'Team sync',
      'date', '2026-12-05',
      'completed', false,
      'order_index', 0,
      'recurrence', 'weekly'
    ),
    jsonb_build_array(
      jsonb_build_object('title', 'Prep agenda', 'completed', true, 'order_index', 0)
    ),
    ARRAY[v_tag.id]
  );

  -- 2. Complete root -> spawns Gen 1 on 2026-12-12 with recurrence_parent_id = v_root.id
  v_toggled := public.toggle_task_complete(
    v_root.id,
    v_root.version,
    true,
    jsonb_build_object(
      'title', 'Weekly Sync',
      'description', 'Team sync',
      'date', '2026-12-12',
      'order_index', 0,
      'recurrence', 'weekly'
    )
  );
  ASSERT v_toggled.completed = true, 'Root should be marked completed';
  ASSERT v_toggled.version = v_root.version + 1, 'Root version should increment';

  SELECT * INTO v_gen1
  FROM public.tasks
  WHERE recurrence_parent_id = v_root.id AND date = DATE '2026-12-12';
  ASSERT FOUND, 'Gen 1 must exist with recurrence_parent_id = root.id';

  SELECT completed INTO v_subtask_completed
  FROM public.subtasks WHERE task_id = v_gen1.id;
  ASSERT v_subtask_completed = false, 'Cloned subtask on Gen 1 must reset completed = false';

  SELECT COUNT(*) INTO v_count FROM public.task_tags WHERE task_id = v_gen1.id AND tag_id = v_tag.id;
  ASSERT v_count = 1, 'Tag must be cloned to Gen 1';

  -- 3. Complete Gen 1 -> spawns Gen 2 on 2026-12-19 with recurrence_parent_id = v_root.id (NOT v_gen1.id)
  v_toggled := public.toggle_task_complete(
    v_gen1.id,
    v_gen1.version,
    true,
    jsonb_build_object(
      'title', 'Weekly Sync',
      'description', 'Team sync',
      'date', '2026-12-19',
      'order_index', 0,
      'recurrence', 'weekly'
    )
  );

  SELECT * INTO v_gen2
  FROM public.tasks
  WHERE recurrence_parent_id = v_root.id AND date = DATE '2026-12-19';
  ASSERT FOUND, 'Gen 2 must preserve root recurrence_parent_id = v_root.id';
  ASSERT v_gen2.recurrence_parent_id = v_root.id, 'Gen 2 parent must equal root';

  -- 4. Reopen Gen 1 and re-complete Gen 1 -> must NOT spawn duplicate Gen 2
  v_toggled := public.toggle_task_complete(v_gen1.id, v_toggled.version, false, NULL);
  ASSERT v_toggled.completed = false, 'Gen 1 should reopen';

  v_toggled := public.toggle_task_complete(
    v_gen1.id,
    v_toggled.version,
    true,
    jsonb_build_object(
      'title', 'Weekly Sync',
      'description', 'Team sync',
      'date', '2026-12-19',
      'order_index', 0,
      'recurrence', 'weekly'
    )
  );

  SELECT COUNT(*) INTO v_count
  FROM public.tasks
  WHERE recurrence_parent_id = v_root.id AND date = DATE '2026-12-19';
  ASSERT v_count = 1, 'Re-completing Gen 1 must not duplicate Gen 2';

  -- 5. Stale p_expected_version must raise PT409
  BEGIN
    PERFORM public.toggle_task_complete(v_gen1.id, 1, false, NULL);
    RAISE EXCEPTION 'Expected PT409 on stale version';
  EXCEPTION
    WHEN SQLSTATE 'PT409' THEN
      NULL;
  END;

  -- 6. Deleting intermediate occurrence Gen 1 must leave root and Gen 2 intact
  PERFORM public.delete_task(v_gen1.id, v_toggled.version);

  SELECT COUNT(*) INTO v_count FROM public.tasks WHERE id IN (v_root.id, v_gen2.id);
  ASSERT v_count = 2, 'Deleting intermediate Gen 1 must not cascade-delete root or Gen 2';

  RAISE NOTICE 'ALL_RECURRENCE_SQL_TESTS_PASSED';
END;
$$;

ROLLBACK;
