-- 014_fix_priority_persistence.sql
-- Persist task priority across create_task, update_task, and toggle_task_complete
-- while preserving existing defaults, nullable priority clearing, OCC, and 013 recurrence semantics.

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
    reminder_time, recurrence, recurrence_parent_id, priority, version
  )
  VALUES (
    v_user_id,
    p_task->>'title',
    p_task->>'description',
    (p_task->>'date')::DATE,
    COALESCE((p_task->>'completed')::BOOLEAN, false),
    COALESCE((p_task->>'order_index')::INTEGER, 0),
    (p_task->>'reminder_time')::TIMESTAMPTZ,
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
  SET completed = p_completed, version = version + 1
  WHERE id = p_id AND user_id = v_user_id
  RETURNING * INTO v_updated;

  IF p_completed AND NOT v_existing.completed AND p_next_task IS NOT NULL THEN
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
        reminder_time, recurrence, recurrence_parent_id, priority, version
      )
      VALUES (
        v_user_id,
        p_next_task->>'title',
        p_next_task->>'description',
        v_next_date,
        false,
        COALESCE((p_next_task->>'order_index')::INTEGER, 0),
        (p_next_task->>'reminder_time')::TIMESTAMPTZ,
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
