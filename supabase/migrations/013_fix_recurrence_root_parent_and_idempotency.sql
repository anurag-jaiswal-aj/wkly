-- 013_fix_recurrence_root_parent_and_idempotency.sql
-- Preserve root recurrence_parent_id across multi-generation completions and enforce
-- server-side idempotency so reopening/re-completing cannot spawn duplicate occurrences.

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
        reminder_time, recurrence, recurrence_parent_id, version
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
