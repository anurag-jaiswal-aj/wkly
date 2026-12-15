-- SQL Regression Suite for M81 Remediation (Recurrence Preservation, Outbox, Tags Realtime)
BEGIN;

INSERT INTO auth.users (id, email)
VALUES
  ('11111111-1111-1111-1111-111111111111', 'm81-a@example.com'),
  ('22222222-2222-2222-2222-222222222222', 'm81-b@example.com')
ON CONFLICT (id) DO NOTHING;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', true);

-- 1. Outbox boundary matrix (missing counter row + NULL/-5/0/5)
DO $$
DECLARE
  v_res JSONB;
BEGIN
  FOREACH v_res IN ARRAY ARRAY[
    public.get_outbox_sync_state(NULL, 200),
    public.get_outbox_sync_state(-5, 200),
    public.get_outbox_sync_state(0, 200),
    public.get_outbox_sync_state(5, 200)
  ] LOOP
    IF (v_res->>'needs_snapshot_resync') IS DISTINCT FROM 'true' THEN
      RAISE EXCEPTION 'Expected needs_snapshot_resync=true on missing counter row, got %', v_res;
    END IF;
  END LOOP;
END $$;

-- 2. Recurrence root deletion preservation + no future spawn + tag version sync
DO $$
DECLARE
  v_tag public.tags;
  v_root public.tasks;
  v_gen1 public.tasks;
  v_gen2 public.tasks;
  v_preserved public.tasks;
  v_sub_cnt int;
  v_tag_cnt int;
  v_outbox JSONB;
  v_ver_before bigint;
  v_ver_after bigint;
BEGIN
  v_tag := public.create_tag('Focus', '#111111');
  v_root := public.create_task(
    '{"title":"Daily Review","date":"2026-12-10","priority":"high","recurrence":"daily","reminder_time":"2026-12-10T09:00:00Z","reminder_enabled":true}'::jsonb,
    '[{"title":"Check inbox","completed":false,"order_index":0}]'::jsonb,
    ARRAY[v_tag.id]
  );

  v_root := public.toggle_task_complete(v_root.id, v_root.version, true, '{"title":"Daily Review","date":"2026-12-11","recurrence":"daily","reminder_time":"2026-12-11T09:00:00Z"}'::jsonb);
  SELECT * INTO v_gen1 FROM public.tasks WHERE recurrence_parent_id = v_root.id AND date = '2026-12-11';
  v_gen1 := public.toggle_task_complete(v_gen1.id, v_gen1.version, true, '{"title":"Daily Review","date":"2026-12-12","recurrence":"daily","reminder_time":"2026-12-12T09:00:00Z"}'::jsonb);
  SELECT * INTO v_gen2 FROM public.tasks WHERE recurrence_parent_id = v_root.id AND date = '2026-12-12';

  -- Stale version on delete_task -> PT409
  BEGIN
    PERFORM public.delete_task(v_root.id, 1);
    RAISE EXCEPTION 'Expected PT409 on stale delete_task';
  EXCEPTION WHEN SQLSTATE 'PT409' THEN NULL;
  END;

  -- Valid delete_task -> preserves Gen1 & Gen2
  PERFORM public.delete_task(v_root.id, v_root.version);

  -- Repeat delete_task -> PT404
  BEGIN
    PERFORM public.delete_task(v_root.id, v_root.version);
    RAISE EXCEPTION 'Expected PT404 on repeat delete_task';
  EXCEPTION WHEN SQLSTATE 'PT404' THEN NULL;
  END;

  SELECT * INTO v_preserved FROM public.tasks WHERE id = v_gen2.id;
  IF v_preserved.id IS NULL
     OR v_preserved.user_id <> '11111111-1111-1111-1111-111111111111'
     OR v_preserved.recurrence_parent_id IS NOT NULL
     OR v_preserved.recurrence IS NOT NULL
     OR v_preserved.version <> v_gen2.version + 1
     OR NOT v_preserved.reminder_enabled THEN
    RAISE EXCEPTION 'Preserved occurrence invalid after root deletion: %', v_preserved;
  END IF;

  SELECT count(*) INTO v_sub_cnt FROM public.subtasks WHERE task_id = v_preserved.id;
  SELECT count(*) INTO v_tag_cnt FROM public.task_tags WHERE task_id = v_preserved.id;
  IF v_sub_cnt <> 1 OR v_tag_cnt <> 1 THEN
    RAISE EXCEPTION 'Expected 1 subtask and 1 tag on preserved occurrence, got %/%', v_sub_cnt, v_tag_cnt;
  END IF;

  -- Completing detached occurrence must not spawn Gen 3
  v_preserved := public.toggle_task_complete(v_preserved.id, v_preserved.version, true, '{"title":"Daily Review","date":"2026-12-13","recurrence":"daily"}'::jsonb);
  IF EXISTS (SELECT 1 FROM public.tasks WHERE date = '2026-12-13') THEN
    RAISE EXCEPTION 'Detached occurrence spawned a new series!';
  END IF;

  -- Tag association RPCs bump version only when FOUND (test both remove_tag_from_task and add_tag_to_task)
  v_ver_before := v_preserved.version;
  PERFORM public.remove_tag_from_task(v_preserved.id, v_tag.id);
  SELECT version INTO v_ver_after FROM public.tasks WHERE id = v_preserved.id;
  IF v_ver_after <> v_ver_before + 1 THEN
    RAISE EXCEPTION 'remove_tag_from_task did not bump version';
  END IF;

  PERFORM public.remove_tag_from_task(v_preserved.id, v_tag.id);
  SELECT version INTO v_ver_before FROM public.tasks WHERE id = v_preserved.id;
  IF v_ver_before <> v_ver_after THEN
    RAISE EXCEPTION 'No-op remove_tag_from_task bumped version unexpectedly';
  END IF;

  PERFORM public.add_tag_to_task(v_preserved.id, v_tag.id);
  SELECT version INTO v_ver_after FROM public.tasks WHERE id = v_preserved.id;
  IF v_ver_after <> v_ver_before + 1 THEN
    RAISE EXCEPTION 'add_tag_to_task did not bump version on insert';
  END IF;

  PERFORM public.add_tag_to_task(v_preserved.id, v_tag.id);
  SELECT version INTO v_ver_before FROM public.tasks WHERE id = v_preserved.id;
  IF v_ver_before <> v_ver_after THEN
    RAISE EXCEPTION 'Duplicate add_tag_to_task bumped version unexpectedly';
  END IF;

  -- Outbox: cursor ahead of server (v_after_seq > v_last_seq), valid incremental, and pagination limit overflow
  v_outbox := public.get_outbox_sync_state(999999, 200);
  IF (v_outbox->>'needs_snapshot_resync') IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION 'Expected needs_snapshot_resync=true for cursor ahead of server, got %', v_outbox;
  END IF;

  v_outbox := public.get_outbox_sync_state(1, 2);
  IF (v_outbox->>'needs_snapshot_resync') IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION 'Expected needs_snapshot_resync=true on p_limit=2 overflow, got %', v_outbox;
  END IF;

  v_outbox := public.get_outbox_sync_state(1, 200);
  IF (v_outbox->>'needs_snapshot_resync') IS DISTINCT FROM 'false' THEN
    RAISE EXCEPTION 'Expected incremental outbox sync false, got %', v_outbox;
  END IF;
END $$;

-- 2b. Cross-tenant isolation as User B + pg_temp shadowing check
SELECT set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', true);
DO $$
DECLARE
  v_b_task public.tasks;
  v_a_tag_id UUID;
BEGIN
  v_b_task := public.create_task('{"title":"User B Task","date":"2026-12-15"}'::jsonb);
  -- Create malicious pg_temp.tasks / pg_temp.tags tables to verify trigger/RPC immunity
  CREATE TEMP TABLE tasks (id UUID, user_id UUID);
  CREATE TEMP TABLE tags (id UUID, user_id UUID);

  -- Cross-tenant tag attachment via add_tag_to_task must fail PT404
  SELECT id INTO v_a_tag_id FROM public.tags WHERE user_id = '11111111-1111-1111-1111-111111111111' LIMIT 1;
  IF v_a_tag_id IS NOT NULL THEN
    BEGIN
      PERFORM public.add_tag_to_task(v_b_task.id, v_a_tag_id);
      RAISE EXCEPTION 'Cross-tenant add_tag_to_task succeeded unexpectedly!';
    EXCEPTION WHEN SQLSTATE 'PT404' THEN NULL;
    END;
  END IF;

  DROP TABLE IF EXISTS pg_temp.tasks;
  DROP TABLE IF EXISTS pg_temp.tags;
END $$;

RESET ROLE;

-- 3. Direct SQL DELETE on root exercises trg_tasks_detach_recurrence_children cleanly (1 version bump, 1 outbox event)
--    and auth.users cascade deletion skips detachment without FK errors
DO $$
DECLARE
  v_root_id UUID := '33333333-3333-3333-3333-333333333301';
  v_child_id UUID := '33333333-3333-3333-3333-333333333302';
  v_child_ver bigint;
  v_upd_events int;
BEGIN
  INSERT INTO public.tasks (id, user_id, title, date, recurrence, version)
  VALUES (v_root_id, '11111111-1111-1111-1111-111111111111', 'Direct Root', '2026-12-15', 'daily', 1);
  INSERT INTO public.tasks (id, user_id, title, date, recurrence, recurrence_parent_id, version)
  VALUES (v_child_id, '11111111-1111-1111-1111-111111111111', 'Direct Child', '2026-12-16', 'daily', v_root_id, 1);

  DELETE FROM public.tasks WHERE id = v_root_id;

  SELECT version INTO v_child_ver
  FROM public.tasks
  WHERE id = v_child_id AND recurrence_parent_id IS NULL AND recurrence IS NULL;
  IF v_child_ver IS DISTINCT FROM 2 THEN
    RAISE EXCEPTION 'Direct SQL DELETE expected child version=2 and detached, got %', v_child_ver;
  END IF;

  SELECT count(*) INTO v_upd_events
  FROM public.user_events
  WHERE entity_id = v_child_id AND event_type = 'task.updated';
  IF v_upd_events <> 1 THEN
    RAISE EXCEPTION 'Expected exactly 1 task.updated outbox event for direct SQL root delete, got %', v_upd_events;
  END IF;

  -- Account deletion cascade with recurring root + child must succeed cleanly
  INSERT INTO auth.users (id, email) VALUES ('44444444-4444-4444-4444-444444444444', 'm82-del@example.com');
  INSERT INTO public.tasks (id, user_id, title, date, recurrence)
  VALUES ('44444444-4444-4444-4444-444444444401', '44444444-4444-4444-4444-444444444444', 'Acct Root', '2026-12-15', 'daily');
  INSERT INTO public.tasks (id, user_id, title, date, recurrence, recurrence_parent_id)
  VALUES ('44444444-4444-4444-4444-444444444402', '44444444-4444-4444-4444-444444444444', 'Acct Child', '2026-12-16', 'daily', '44444444-4444-4444-4444-444444444401');

  DELETE FROM auth.users WHERE id = '44444444-4444-4444-4444-444444444444';
  IF EXISTS (SELECT 1 FROM public.tasks WHERE user_id = '44444444-4444-4444-4444-444444444444') THEN
    RAISE EXCEPTION 'Account deletion left orphaned tasks behind';
  END IF;
END $$;

-- 4. Verify public.tags is published to supabase_realtime (and task_tags is not)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'tags'
  ) THEN
    RAISE EXCEPTION 'public.tags missing from supabase_realtime';
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'task_tags'
  ) THEN
    RAISE EXCEPTION 'public.task_tags must not be published directly';
  END IF;
END $$;

-- 5. Legacy nested recurrence chain (Root A -> Child B -> Grandchild C -> GreatGrandchild D)
--    Deleting non-root parent B (RPC) must detach the entire remaining subtree {C, D},
--    clear recurrence on all descendants, bump version once, and emit exactly 1 task.updated outbox event each.
DO $$
DECLARE
  v_orig_role text := current_user;
  v_user_id uuid := '11111111-1111-1111-1111-111111111111';
  v_a uuid := 'aaaa0000-0000-0000-0000-000000000001';
  v_b uuid := 'aaaa0000-0000-0000-0000-000000000002';
  v_c uuid := 'aaaa0000-0000-0000-0000-000000000003';
  v_d uuid := 'aaaa0000-0000-0000-0000-000000000004';
  v_c_ver bigint;
  v_d_ver bigint;
  v_c_events int;
  v_d_events int;
BEGIN
  INSERT INTO public.tasks (id, user_id, title, date, completed, recurrence, recurrence_parent_id, version)
  VALUES
    (v_a, v_user_id, 'Legacy Root A', '2026-12-01', true, 'weekly', NULL, 1),
    (v_b, v_user_id, 'Legacy Child B', '2026-12-08', true, 'weekly', v_a, 1),
    (v_c, v_user_id, 'Legacy Grandchild C', '2026-12-15', false, 'weekly', v_b, 1),
    (v_d, v_user_id, 'Legacy GreatGrandchild D', '2026-12-22', false, 'weekly', v_c, 1);

  -- Delete non-root parent B via delete_task RPC as authenticated user
  PERFORM set_config('role', 'authenticated', true);
  PERFORM set_config('request.jwt.claim.sub', v_user_id::text, true);
  PERFORM public.delete_task(v_b, 1);
  PERFORM set_config('role', v_orig_role, true);

  IF NOT EXISTS (SELECT 1 FROM public.tasks WHERE id = v_a AND recurrence = 'weekly' AND recurrence_parent_id IS NULL) THEN
    RAISE EXCEPTION 'Root A should remain intact after deleting Child B';
  END IF;
  IF EXISTS (SELECT 1 FROM public.tasks WHERE id = v_b) THEN
    RAISE EXCEPTION 'Child B should be deleted';
  END IF;

  SELECT version INTO v_c_ver
  FROM public.tasks
  WHERE id = v_c AND user_id = v_user_id AND recurrence_parent_id IS NULL AND recurrence IS NULL;
  IF v_c_ver IS DISTINCT FROM 2 THEN
    RAISE EXCEPTION 'Grandchild C expected detached, recurrence=NULL, version=2 after delete_task(B), got %', v_c_ver;
  END IF;

  SELECT version INTO v_d_ver
  FROM public.tasks
  WHERE id = v_d AND user_id = v_user_id AND recurrence_parent_id IS NULL AND recurrence IS NULL;
  IF v_d_ver IS DISTINCT FROM 2 THEN
    RAISE EXCEPTION 'GreatGrandchild D expected detached, recurrence=NULL, version=2 after delete_task(B), got %', v_d_ver;
  END IF;

  SELECT count(*) INTO v_c_events
  FROM public.user_events
  WHERE entity_id = v_c AND event_type = 'task.updated';
  IF v_c_events <> 1 THEN
    RAISE EXCEPTION 'Expected exactly 1 task.updated outbox event for Grandchild C, got %', v_c_events;
  END IF;

  SELECT count(*) INTO v_d_events
  FROM public.user_events
  WHERE entity_id = v_d AND event_type = 'task.updated';
  IF v_d_events <> 1 THEN
    RAISE EXCEPTION 'Expected exactly 1 task.updated outbox event for GreatGrandchild D, got %', v_d_events;
  END IF;

  -- Direct SQL DELETE of a 5-level branching subtree root (R -> X1 -> X2 -> X3 -> X4, R -> Y1 -> Y2)
  INSERT INTO public.tasks (id, user_id, title, date, completed, recurrence, recurrence_parent_id, version)
  VALUES
    ('bbbb0000-0000-0000-0000-000000000001', v_user_id, 'Subtree R', '2026-12-01', true, 'daily', NULL, 1),
    ('bbbb0000-0000-0000-0000-000000000002', v_user_id, 'Subtree X1', '2026-12-02', true, 'daily', 'bbbb0000-0000-0000-0000-000000000001', 1),
    ('bbbb0000-0000-0000-0000-000000000003', v_user_id, 'Subtree X2', '2026-12-03', false, 'daily', 'bbbb0000-0000-0000-0000-000000000002', 1),
    ('bbbb0000-0000-0000-0000-000000000004', v_user_id, 'Subtree X3', '2026-12-04', false, 'daily', 'bbbb0000-0000-0000-0000-000000000003', 1),
    ('bbbb0000-0000-0000-0000-000000000005', v_user_id, 'Subtree X4', '2026-12-05', false, 'daily', 'bbbb0000-0000-0000-0000-000000000004', 1),
    ('bbbb0000-0000-0000-0000-000000000006', v_user_id, 'Subtree Y1', '2026-12-06', false, 'daily', 'bbbb0000-0000-0000-0000-000000000001', 1),
    ('bbbb0000-0000-0000-0000-000000000007', v_user_id, 'Subtree Y2', '2026-12-07', false, 'daily', 'bbbb0000-0000-0000-0000-000000000006', 1);

  DELETE FROM public.tasks WHERE id = 'bbbb0000-0000-0000-0000-000000000001';

  IF EXISTS (
    SELECT 1 FROM public.tasks
    WHERE id IN (
      'bbbb0000-0000-0000-0000-000000000002',
      'bbbb0000-0000-0000-0000-000000000003',
      'bbbb0000-0000-0000-0000-000000000004',
      'bbbb0000-0000-0000-0000-000000000005',
      'bbbb0000-0000-0000-0000-000000000006',
      'bbbb0000-0000-0000-0000-000000000007'
    )
    AND (recurrence_parent_id IS NOT NULL OR recurrence IS NOT NULL OR version <> 2)
  ) THEN
    RAISE EXCEPTION 'Direct SQL DELETE of 5-level branching root failed to detach full subtree cleanly';
  END IF;
END $$;

-- 6. M85 Recurrence Lifecycle: create_task validation, update_task subtree propagation,
--    and toggle_task_complete parent-recurrence guard.
DO $$
DECLARE
  v_orig_role text := current_user;
  v_user_id uuid := '11111111-1111-1111-1111-111111111111';
  v_other_user uuid := '22222222-2222-2222-2222-222222222222';
  v_root public.tasks;
  v_child public.tasks;
  v_other_task uuid := 'cccc0000-0000-0000-0000-000000000099';
  v_upd_root uuid := 'cccc0000-0000-0000-0000-000000000001';
  v_upd_done uuid := 'cccc0000-0000-0000-0000-000000000002';
  v_upd_open uuid := 'cccc0000-0000-0000-0000-000000000003';
  v_upd_grand uuid := 'cccc0000-0000-0000-0000-000000000004';
  v_nonrec_parent uuid := 'cccc0000-0000-0000-0000-000000000010';
  v_orphan_child uuid := 'cccc0000-0000-0000-0000-000000000011';
  v_spawn_count int;
BEGIN
  INSERT INTO auth.users (id, email) VALUES (v_other_user, 'm85-other@example.com') ON CONFLICT DO NOTHING;
  INSERT INTO public.tasks (id, user_id, title, date, recurrence, version)
  VALUES (v_other_task, v_other_user, 'Other User Root', '2026-12-01', 'weekly', 1);

  PERFORM set_config('role', 'authenticated', true);
  PERFORM set_config('request.jwt.claim.sub', v_user_id::text, true);

  -- 6a. create_task under valid root succeeds
  v_root := public.create_task('{"title":"M85 Root","date":"2026-12-01","recurrence":"daily"}'::jsonb);
  v_child := public.create_task(jsonb_build_object(
    'title', 'M85 Child',
    'date', '2026-12-02',
    'recurrence', 'daily',
    'recurrence_parent_id', v_root.id
  ));
  IF v_child.recurrence_parent_id <> v_root.id THEN
    RAISE EXCEPTION 'create_task failed to attach valid occurrence to root';
  END IF;

  -- 6b. create_task under non-root recurring task must fail with 22023
  BEGIN
    PERFORM public.create_task(jsonb_build_object(
      'title', 'Bad Grandchild',
      'date', '2026-12-03',
      'recurrence', 'daily',
      'recurrence_parent_id', v_child.id
    ));
    RAISE EXCEPTION 'Expected 22023 for non-root recurrence_parent_id';
  EXCEPTION WHEN SQLSTATE '22023' THEN NULL;
  END;

  -- 6c. create_task under another user's root must fail with PT404
  BEGIN
    PERFORM public.create_task(jsonb_build_object(
      'title', 'Cross Tenant Child',
      'date', '2026-12-03',
      'recurrence', 'daily',
      'recurrence_parent_id', v_other_task
    ));
    RAISE EXCEPTION 'Expected PT404 for cross-tenant recurrence_parent_id';
  EXCEPTION WHEN SQLSTATE 'PT404' THEN NULL;
  END;

  -- 6d. update_task disabling recurrence on root detaches child & rejects subsequent create_task under it
  PERFORM public.update_task(v_root.id, 1, '{"recurrence":null}'::jsonb);
  IF EXISTS (
    SELECT 1 FROM public.tasks
    WHERE id = v_child.id AND (recurrence_parent_id IS NOT NULL OR recurrence IS NOT NULL OR version <> 2)
  ) THEN
    RAISE EXCEPTION 'update_task disabling recurrence failed to detach child cleanly';
  END IF;

  BEGIN
    PERFORM public.create_task(jsonb_build_object(
      'title', 'Under NonRecurring',
      'date', '2026-12-04',
      'recurrence', 'daily',
      'recurrence_parent_id', v_root.id
    ));
    RAISE EXCEPTION 'Expected 22023 for non-recurring parent';
  EXCEPTION WHEN SQLSTATE '22023' THEN NULL;
  END;

  PERFORM set_config('role', v_orig_role, true);

  -- 6e. update_task changing cadence propagates to uncompleted descendants only, preserving completed history
  INSERT INTO public.tasks (id, user_id, title, date, completed, recurrence, recurrence_parent_id, version)
  VALUES
    (v_upd_root, v_user_id, 'Cadence Root', '2026-12-01', true, 'daily', NULL, 1),
    (v_upd_done, v_user_id, 'Cadence Done', '2026-12-02', true, 'daily', v_upd_root, 1),
    (v_upd_open, v_user_id, 'Cadence Open', '2026-12-03', false, 'daily', v_upd_root, 1),
    (v_upd_grand, v_user_id, 'Cadence Grand', '2026-12-04', false, 'daily', v_upd_open, 1);

  PERFORM set_config('role', 'authenticated', true);
  PERFORM set_config('request.jwt.claim.sub', v_user_id::text, true);
  PERFORM public.update_task(v_upd_root, 1, '{"recurrence":"weekly"}'::jsonb);
  PERFORM set_config('role', v_orig_role, true);

  IF (SELECT recurrence FROM public.tasks WHERE id = v_upd_done) <> 'daily' THEN
    RAISE EXCEPTION 'Completed historical occurrence should keep daily recurrence';
  END IF;
  IF (SELECT recurrence FROM public.tasks WHERE id = v_upd_open) <> 'weekly'
     OR (SELECT recurrence FROM public.tasks WHERE id = v_upd_grand) <> 'weekly' THEN
    RAISE EXCEPTION 'Uncompleted descendants should inherit weekly cadence';
  END IF;

  -- 6f. toggle_task_complete does not spawn if parent has recurrence = NULL
  INSERT INTO public.tasks (id, user_id, title, date, completed, recurrence, recurrence_parent_id, version)
  VALUES
    (v_nonrec_parent, v_user_id, 'Stopped Parent', '2026-12-01', true, NULL, NULL, 1),
    (v_orphan_child, v_user_id, 'Stale Child', '2026-12-08', false, 'weekly', v_nonrec_parent, 1);

  PERFORM set_config('role', 'authenticated', true);
  PERFORM set_config('request.jwt.claim.sub', v_user_id::text, true);
  PERFORM public.toggle_task_complete(
    v_orphan_child,
    1,
    true,
    '{"title":"Should Not Spawn","date":"2026-12-15","recurrence":"weekly","order_index":0}'::jsonb
  );
  PERFORM set_config('role', v_orig_role, true);

  SELECT count(*) INTO v_spawn_count
  FROM public.tasks
  WHERE recurrence_parent_id = v_nonrec_parent AND date = '2026-12-15';
  IF v_spawn_count <> 0 THEN
    RAISE EXCEPTION 'toggle_task_complete spawned occurrence under non-recurring parent';
  END IF;
END $$;

ROLLBACK;
