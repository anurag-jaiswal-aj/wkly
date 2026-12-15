-- ==============================================================================
-- Wkly SQL Verification: Priority Persistence Across RPCs (Migration 014)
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
  'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
  '00000000-0000-0000-0000-000000000000',
  'authenticated',
  'authenticated',
  'priority-5g@wkly-test.internal',
  '',
  now(), now(), now(),
  '{"provider":"email","providers":["email"]}',
  '{}',
  false
)
ON CONFLICT (id) DO NOTHING;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', true);

DO $$
DECLARE
  v_high public.tasks;
  v_default public.tasks;
  v_updated public.tasks;
  v_spawned public.tasks;
BEGIN
  -- 1. create_task persists explicit 'high' priority
  v_high := public.create_task(
    jsonb_build_object(
      'title', 'Critical Incident',
      'date', '2026-12-05',
      'priority', 'high',
      'recurrence', 'weekly'
    )
  );
  ASSERT v_high.priority = 'high', 'create_task must persist high priority';

  -- 2. create_task defaults omitted priority to 'medium'
  v_default := public.create_task(
    jsonb_build_object(
      'title', 'Default Task',
      'date', '2026-12-05'
    )
  );
  ASSERT v_default.priority = 'medium', 'create_task must default omitted priority to medium';

  -- 3. update_task updates priority to 'low' and then clears to NULL
  v_updated := public.update_task(
    v_default.id,
    v_default.version,
    jsonb_build_object('priority', 'low')
  );
  ASSERT v_updated.priority = 'low', 'update_task must update priority to low';

  v_updated := public.update_task(
    v_updated.id,
    v_updated.version,
    jsonb_build_object('priority', NULL)
  );
  ASSERT v_updated.priority IS NULL, 'update_task must allow clearing priority to NULL';

  -- 4. toggle_task_complete preserves 'high' priority on spawned recurring occurrence
  PERFORM public.toggle_task_complete(
    v_high.id,
    v_high.version,
    true,
    jsonb_build_object(
      'title', 'Critical Incident',
      'date', '2026-12-12',
      'recurrence', 'weekly',
      'priority', 'high'
    )
  );

  SELECT * INTO v_spawned
  FROM public.tasks
  WHERE recurrence_parent_id = v_high.id AND date = DATE '2026-12-12';
  ASSERT FOUND, 'Spawned recurring task must exist';
  ASSERT v_spawned.priority = 'high', 'Spawned recurring task must preserve high priority';

  -- 5. Invalid priority fails CHECK constraint (23514)
  BEGIN
    PERFORM public.create_task(
      jsonb_build_object('title', 'Bad', 'date', '2026-12-05', 'priority', 'invalid')
    );
    RAISE EXCEPTION 'Expected check_violation (23514) for invalid priority';
  EXCEPTION
    WHEN SQLSTATE '23514' THEN
      NULL;
  END;

  RAISE NOTICE 'ALL_PRIORITY_SQL_TESTS_PASSED';
END;
$$;

-- Verify reminder_enabled persistence across create_task, update_task, and toggle_task_complete
DO $$
DECLARE
  v_rem_task public.tasks;
  v_rem_spawned public.tasks;
BEGIN
  v_rem_task := public.create_task(
    '{"title":"Reminder Persistence","date":"2026-12-01","recurrence":"daily","reminder_time":"2026-12-01T09:00:00Z","reminder_enabled":true}'::jsonb
  );
  IF NOT v_rem_task.reminder_enabled THEN
    RAISE EXCEPTION 'create_task failed to persist reminder_enabled=true';
  END IF;

  v_rem_task := public.update_task(v_rem_task.id, v_rem_task.version, '{"title":"Reminder Updated"}'::jsonb);
  IF NOT v_rem_task.reminder_enabled THEN
    RAISE EXCEPTION 'update_task reset reminder_enabled when omitted';
  END IF;

  v_rem_task := public.update_task(v_rem_task.id, v_rem_task.version, '{"reminder_enabled":false}'::jsonb);
  IF v_rem_task.reminder_enabled THEN
    RAISE EXCEPTION 'update_task failed to set reminder_enabled=false';
  END IF;

  v_rem_task := public.update_task(v_rem_task.id, v_rem_task.version, '{"reminder_enabled":true}'::jsonb);
  PERFORM public.toggle_task_complete(
    v_rem_task.id,
    v_rem_task.version,
    true,
    '{"title":"Reminder Updated","date":"2026-12-02","recurrence":"daily","reminder_time":"2026-12-02T09:00:00Z"}'::jsonb
  );

  SELECT * INTO v_rem_spawned
  FROM public.tasks
  WHERE recurrence_parent_id = v_rem_task.id AND date = '2026-12-02';
  IF v_rem_spawned.id IS NULL OR NOT v_rem_spawned.reminder_enabled THEN
    RAISE EXCEPTION 'toggle_task_complete failed to inherit reminder_enabled=true on spawned occurrence';
  END IF;
END $$;

ROLLBACK;
