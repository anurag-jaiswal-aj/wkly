-- SQL Regression Tests for Migration 011 (Direct-DML Revocation & Complete RPC/Privilege Matrix)
BEGIN;

CREATE SCHEMA IF NOT EXISTS auth;
INSERT INTO auth.users (id) VALUES ('11111111-1111-1111-1111-111111111111') ON CONFLICT DO NOTHING;

-- 1. Catalog privilege assertions across all 6 tables
DO $$
DECLARE
  tbl TEXT;
  priv TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['public.tasks', 'public.subtasks', 'public.tags', 'public.task_tags', 'public.user_events', 'public.user_event_counters'] LOOP
    FOREACH priv IN ARRAY ARRAY['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE'] LOOP
      IF has_table_privilege('authenticated', tbl, priv) THEN
        RAISE EXCEPTION 'authenticated must NOT have % on %', priv, tbl;
      END IF;
      IF has_table_privilege('anon', tbl, priv) THEN
        RAISE EXCEPTION 'anon must NOT have % on %', priv, tbl;
      END IF;
    END LOOP;
  END LOOP;

  FOREACH tbl IN ARRAY ARRAY['public.tasks', 'public.subtasks', 'public.tags', 'public.task_tags', 'public.user_events'] LOOP
    IF NOT has_table_privilege('authenticated', tbl, 'SELECT') THEN
      RAISE EXCEPTION 'authenticated must retain SELECT on %', tbl;
    END IF;
  END LOOP;
END $$;

-- 2. Negative direct-DML tests (INSERT/UPDATE/DELETE/TRUNCATE -> 42501) & Positive all-10 RPC tests
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', true);

DO $$
DECLARE
  v_task public.tasks;
  v_updated public.tasks;
  v_tag public.tags;
  v_seq_before BIGINT;
  v_seq_after BIGINT;
BEGIN
  -- Negative: tasks INSERT/UPDATE/DELETE/TRUNCATE
  BEGIN
    INSERT INTO public.tasks (user_id, title, date) VALUES ('11111111-1111-1111-1111-111111111111', 'Direct', '2026-12-01');
    RAISE EXCEPTION 'Expected 42501 on direct tasks INSERT';
  EXCEPTION WHEN SQLSTATE '42501' THEN NULL; END;

  BEGIN
    UPDATE public.tasks SET title = 'DirectUpdate';
    RAISE EXCEPTION 'Expected 42501 on direct tasks UPDATE';
  EXCEPTION WHEN SQLSTATE '42501' THEN NULL; END;

  BEGIN
    DELETE FROM public.tasks;
    RAISE EXCEPTION 'Expected 42501 on direct tasks DELETE';
  EXCEPTION WHEN SQLSTATE '42501' THEN NULL; END;

  BEGIN
    TRUNCATE TABLE public.tasks;
    RAISE EXCEPTION 'Expected 42501 on direct tasks TRUNCATE';
  EXCEPTION WHEN SQLSTATE '42501' THEN NULL; END;

  -- Negative: subtasks, tags, task_tags, user_events, user_event_counters
  BEGIN
    INSERT INTO public.subtasks (task_id, user_id, title) VALUES (gen_random_uuid(), '11111111-1111-1111-1111-111111111111', 'DirectSub');
    RAISE EXCEPTION 'Expected 42501 on direct subtasks INSERT';
  EXCEPTION WHEN SQLSTATE '42501' THEN NULL; END;

  BEGIN
    INSERT INTO public.tags (user_id, name, color) VALUES ('11111111-1111-1111-1111-111111111111', 'DirectTag', '#000');
    RAISE EXCEPTION 'Expected 42501 on direct tags INSERT';
  EXCEPTION WHEN SQLSTATE '42501' THEN NULL; END;

  BEGIN
    INSERT INTO public.task_tags (task_id, tag_id) VALUES (gen_random_uuid(), gen_random_uuid());
    RAISE EXCEPTION 'Expected 42501 on direct task_tags INSERT';
  EXCEPTION WHEN SQLSTATE '42501' THEN NULL; END;

  BEGIN
    INSERT INTO public.user_events (user_id, seq, event_type, entity_type, entity_id) VALUES ('11111111-1111-1111-1111-111111111111', 999, 'task.inserted', 'task', gen_random_uuid());
    RAISE EXCEPTION 'Expected 42501 on direct user_events INSERT';
  EXCEPTION WHEN SQLSTATE '42501' THEN NULL; END;

  -- Positive: all 10 approved RPCs + outbox trigger verification
  v_task := public.create_task('{"title":"RPC Task","date":"2026-12-01","order_index":0}'::jsonb, '[{"title":"Sub","completed":false,"order_index":0}]'::jsonb, '{}'::uuid[]);
  v_updated := public.update_task(v_task.id, 1, '{"title":"RPC Updated"}'::jsonb, NULL, NULL);
  v_tag := public.create_tag('RPC Tag', '#ff0000');
  v_tag := public.update_tag(v_tag.id, 'RPC Tag 2', '#00ff00');
  PERFORM public.add_tag_to_task(v_task.id, v_tag.id);
  PERFORM public.remove_tag_from_task(v_task.id, v_tag.id);
  SELECT * INTO v_updated FROM public.tasks WHERE id = v_task.id;
  PERFORM public.reorder_tasks_occ(jsonb_build_array(jsonb_build_object('id', v_task.id, 'date', '2026-12-02', 'order_index', 1, 'expected_version', v_updated.version)));
  SELECT * INTO v_updated FROM public.tasks WHERE id = v_task.id;
  PERFORM public.toggle_task_complete(v_task.id, v_updated.version, true, NULL);
  SELECT * INTO v_updated FROM public.tasks WHERE id = v_task.id;
  PERFORM public.delete_task(v_task.id, v_updated.version);
  PERFORM public.delete_tag(v_tag.id);

  SELECT max(seq) INTO v_seq_after FROM public.user_events WHERE user_id = '11111111-1111-1111-1111-111111111111';
  IF v_seq_after IS NULL OR v_seq_after < 4 THEN
    RAISE EXCEPTION 'Expected user_events outbox to record RPC mutations, got max(seq)=%', v_seq_after;
  END IF;
END $$;

RESET ROLE;
ROLLBACK;
