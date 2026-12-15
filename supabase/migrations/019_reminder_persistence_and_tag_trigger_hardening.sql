-- Migration 019: Reminder persistence in task RPCs, recurrence lock/guard hardening, and 016 trigger search_path
-- Note: Does NOT backfill historical reminder_enabled values.

CREATE OR REPLACE FUNCTION public.create_task(
  p_task JSONB,
  p_subtasks JSONB DEFAULT '[]'::JSONB,
  p_tag_ids UUID[] DEFAULT ARRAY[]::UUID[]
) RETURNS public.tasks
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_task public.tasks;
  v_sub JSONB;
  v_tag_id UUID;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '28000';
  END IF;

  INSERT INTO public.tasks (
    user_id, title, description, date, completed, order_index,
    reminder_time, reminder_enabled, recurrence, recurrence_parent_id, priority, version
  )
  VALUES (
    v_user_id,
    p_task->>'title',
    p_task->>'description',
    (p_task->>'date')::DATE,
    COALESCE((p_task->>'completed')::BOOLEAN, false),
    COALESCE((p_task->>'order_index')::INTEGER, 0),
    (p_task->>'reminder_time')::TIMESTAMPTZ,
    COALESCE((p_task->>'reminder_enabled')::BOOLEAN, false),
    p_task->>'recurrence',
    (p_task->>'recurrence_parent_id')::UUID,
    CASE WHEN p_task ? 'priority' THEN NULLIF(p_task->>'priority', '') ELSE 'medium' END,
    1
  )
  RETURNING * INTO v_task;

  IF p_subtasks IS NOT NULL AND jsonb_typeof(p_subtasks) = 'array' THEN
    FOR v_sub IN SELECT * FROM jsonb_array_elements(p_subtasks) LOOP
      INSERT INTO public.subtasks (task_id, user_id, title, completed, order_index, version)
      VALUES (
        v_task.id,
        v_user_id,
        v_sub->>'title',
        COALESCE((v_sub->>'completed')::BOOLEAN, false),
        COALESCE((v_sub->>'order_index')::INTEGER, 0),
        1
      );
    END LOOP;
  END IF;

  IF p_tag_ids IS NOT NULL AND array_length(p_tag_ids, 1) > 0 THEN
    FOREACH v_tag_id IN ARRAY p_tag_ids LOOP
      INSERT INTO public.task_tags (task_id, tag_id)
      VALUES (v_task.id, v_tag_id)
      ON CONFLICT DO NOTHING;
    END LOOP;
  END IF;

  RETURN v_task;
END;
$$;

CREATE OR REPLACE FUNCTION public.update_task(
  p_id UUID,
  p_expected_version BIGINT,
  p_patch JSONB,
  p_subtasks JSONB DEFAULT NULL,
  p_tag_ids UUID[] DEFAULT NULL
) RETURNS public.tasks
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_existing public.tasks;
  v_updated public.tasks;
  v_sub JSONB;
  v_tag_id UUID;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '28000';
  END IF;
  IF p_expected_version IS NULL OR p_expected_version < 1 THEN
    RAISE EXCEPTION 'Valid p_expected_version (>= 1) is required' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_existing
  FROM public.tasks
  WHERE id = p_id AND user_id = v_user_id
  FOR NO KEY UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Task not found' USING ERRCODE = 'PT404';
  END IF;

  IF v_existing.version <> p_expected_version THEN
    RAISE EXCEPTION 'Version conflict: expected %, actual %', p_expected_version, v_existing.version
      USING ERRCODE = 'PT409';
  END IF;

  UPDATE public.tasks
  SET
    title = COALESCE(p_patch->>'title', title),
    description = CASE WHEN p_patch ? 'description' THEN p_patch->>'description' ELSE description END,
    date = CASE WHEN p_patch ? 'date' THEN (p_patch->>'date')::DATE ELSE date END,
    completed = CASE WHEN p_patch ? 'completed' THEN (p_patch->>'completed')::BOOLEAN ELSE completed END,
    order_index = CASE WHEN p_patch ? 'order_index' THEN (p_patch->>'order_index')::INTEGER ELSE order_index END,
    reminder_time = CASE WHEN p_patch ? 'reminder_time' THEN (p_patch->>'reminder_time')::TIMESTAMPTZ ELSE reminder_time END,
    reminder_enabled = CASE WHEN p_patch ? 'reminder_enabled' THEN COALESCE((p_patch->>'reminder_enabled')::BOOLEAN, false) ELSE reminder_enabled END,
    recurrence = CASE WHEN p_patch ? 'recurrence' THEN p_patch->>'recurrence' ELSE recurrence END,
    priority = CASE WHEN p_patch ? 'priority' THEN NULLIF(p_patch->>'priority', '') ELSE priority END,
    version = version + 1
  WHERE id = p_id AND user_id = v_user_id
  RETURNING * INTO v_updated;

  IF p_subtasks IS NOT NULL AND jsonb_typeof(p_subtasks) = 'array' THEN
    DELETE FROM public.subtasks WHERE task_id = p_id AND user_id = v_user_id;
    FOR v_sub IN SELECT * FROM jsonb_array_elements(p_subtasks) LOOP
      INSERT INTO public.subtasks (task_id, user_id, title, completed, order_index, version)
      VALUES (
        p_id,
        v_user_id,
        v_sub->>'title',
        COALESCE((v_sub->>'completed')::BOOLEAN, false),
        COALESCE((v_sub->>'order_index')::INTEGER, 0),
        1
      );
    END LOOP;
  END IF;

  IF p_tag_ids IS NOT NULL THEN
    DELETE FROM public.task_tags WHERE task_id = p_id;
    FOREACH v_tag_id IN ARRAY p_tag_ids LOOP
      INSERT INTO public.task_tags (task_id, tag_id)
      VALUES (p_id, v_tag_id)
      ON CONFLICT DO NOTHING;
    END LOOP;
  END IF;

  RETURN v_updated;
END;
$$;

CREATE OR REPLACE FUNCTION public.toggle_task_complete(
  p_id UUID,
  p_expected_version BIGINT,
  p_completed BOOLEAN,
  p_next_task JSONB DEFAULT NULL
) RETURNS public.tasks
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_existing public.tasks;
  v_updated public.tasks;
  v_next_id UUID;
  v_root_parent_id UUID;
  v_next_date DATE;
  v_prelock_parent_id UUID;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '28000';
  END IF;
  IF p_expected_version IS NULL OR p_expected_version < 1 THEN
    RAISE EXCEPTION 'Valid p_expected_version (>= 1) is required' USING ERRCODE = '22023';
  END IF;

  -- Lock {p_id, v_prelock_parent_id} in strict ascending UUID order to prevent deadlocks
  -- with both delete_task(root) and reorder_tasks_occ.
  SELECT recurrence_parent_id INTO v_prelock_parent_id
  FROM public.tasks
  WHERE id = p_id AND user_id = v_user_id;

  IF v_prelock_parent_id IS NOT NULL AND v_prelock_parent_id < p_id THEN
    PERFORM 1
    FROM public.tasks
    WHERE id = v_prelock_parent_id AND user_id = v_user_id
    FOR KEY SHARE;
  END IF;

  SELECT * INTO v_existing
  FROM public.tasks
  WHERE id = p_id AND user_id = v_user_id
  FOR NO KEY UPDATE;

  IF v_prelock_parent_id IS NOT NULL AND p_id < v_prelock_parent_id THEN
    PERFORM 1
    FROM public.tasks
    WHERE id = v_prelock_parent_id AND user_id = v_user_id
    FOR KEY SHARE;
  END IF;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Task not found' USING ERRCODE = 'PT404';
  END IF;

  IF v_existing.version <> p_expected_version THEN
    RAISE EXCEPTION 'Version conflict: expected %, actual %', p_expected_version, v_existing.version
      USING ERRCODE = 'PT409';
  END IF;

  UPDATE public.tasks
  SET completed = p_completed, version = version + 1
  WHERE id = p_id AND user_id = v_user_id
  RETURNING * INTO v_updated;

  IF p_completed
     AND NOT v_existing.completed
     AND p_next_task IS NOT NULL
     AND v_existing.recurrence IS NOT NULL
     AND v_existing.recurrence <> 'none' THEN
    v_root_parent_id := COALESCE(v_existing.recurrence_parent_id, p_id);
    v_next_date := (p_next_task->>'date')::DATE;

    IF NOT EXISTS (
      SELECT 1
      FROM public.tasks
      WHERE user_id = v_user_id
        AND recurrence_parent_id = v_root_parent_id
        AND date = v_next_date
    ) THEN
      INSERT INTO public.tasks (
        user_id, title, description, date, completed, order_index,
        reminder_time, reminder_enabled, recurrence, recurrence_parent_id, priority, version
      )
      VALUES (
        v_user_id,
        p_next_task->>'title',
        p_next_task->>'description',
        v_next_date,
        false,
        COALESCE((p_next_task->>'order_index')::INTEGER, 0),
        (p_next_task->>'reminder_time')::TIMESTAMPTZ,
        CASE WHEN p_next_task ? 'reminder_enabled' THEN COALESCE((p_next_task->>'reminder_enabled')::BOOLEAN, false) ELSE COALESCE(v_existing.reminder_enabled, false) END,
        p_next_task->>'recurrence',
        v_root_parent_id,
        CASE WHEN p_next_task ? 'priority' THEN NULLIF(p_next_task->>'priority', '') ELSE v_existing.priority END,
        1
      )
      RETURNING id INTO v_next_id;

      INSERT INTO public.subtasks (task_id, user_id, title, completed, order_index, version)
      SELECT v_next_id, v_user_id, title, false, order_index, 1
      FROM public.subtasks
      WHERE task_id = p_id AND user_id = v_user_id;

      INSERT INTO public.task_tags (task_id, tag_id)
      SELECT v_next_id, tag_id
      FROM public.task_tags
      WHERE task_id = p_id
      ON CONFLICT DO NOTHING;
    END IF;
  END IF;

  RETURN v_updated;
END;
$$;

ALTER FUNCTION public.enforce_task_tag_same_owner()
  SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION public.enforce_task_tag_same_owner() FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.create_task(JSONB, JSONB, UUID[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_task(JSONB, JSONB, UUID[]) TO authenticated;

REVOKE ALL ON FUNCTION public.update_task(UUID, BIGINT, JSONB, JSONB, UUID[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_task(UUID, BIGINT, JSONB, JSONB, UUID[]) TO authenticated;

REVOKE ALL ON FUNCTION public.toggle_task_complete(UUID, BIGINT, BOOLEAN, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.toggle_task_complete(UUID, BIGINT, BOOLEAN, JSONB) TO authenticated;
