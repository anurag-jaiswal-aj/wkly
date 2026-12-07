-- Migration 010: Secure Mutation RPCs with Mandatory OCC (PT409 / PT404)
-- Migration 011 (direct-DML revocation) is intentionally NOT included in this milestone.

-- 1. create_task: atomic task + subtasks + task_tags creation
CREATE OR REPLACE FUNCTION public.create_task(
  p_task JSONB,
  p_subtasks JSONB DEFAULT '[]'::jsonb,
  p_tag_ids UUID[] DEFAULT '{}'::uuid[]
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
    reminder_time, recurrence, recurrence_parent_id, version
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

-- 2. update_task: mandatory expected_version OCC + optional atomic subtask/tag sync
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

-- 3. delete_task: mandatory expected_version OCC
CREATE OR REPLACE FUNCTION public.delete_task(
  p_id UUID,
  p_expected_version BIGINT
) RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_existing public.tasks;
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
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Task not found' USING ERRCODE = 'PT404';
  END IF;

  IF v_existing.version <> p_expected_version THEN
    RAISE EXCEPTION 'Version conflict: expected %, actual %', p_expected_version, v_existing.version
      USING ERRCODE = 'PT409';
  END IF;

  DELETE FROM public.tasks WHERE id = p_id AND user_id = v_user_id;
END;
$$;

-- 4. toggle_task_complete: atomic completion toggle + optional recurrence spawn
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

  IF p_completed AND p_next_task IS NOT NULL THEN
    INSERT INTO public.tasks (
      user_id, title, description, date, completed, order_index,
      reminder_time, recurrence, recurrence_parent_id, version
    )
    VALUES (
      v_user_id,
      p_next_task->>'title',
      p_next_task->>'description',
      (p_next_task->>'date')::DATE,
      false,
      COALESCE((p_next_task->>'order_index')::INTEGER, 0),
      (p_next_task->>'reminder_time')::TIMESTAMPTZ,
      p_next_task->>'recurrence',
      p_id,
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

  RETURN v_updated;
END;
$$;

-- Grants
REVOKE ALL ON FUNCTION public.create_task(JSONB, JSONB, UUID[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_task(JSONB, JSONB, UUID[]) TO authenticated;

REVOKE ALL ON FUNCTION public.update_task(UUID, BIGINT, JSONB, JSONB, UUID[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_task(UUID, BIGINT, JSONB, JSONB, UUID[]) TO authenticated;

REVOKE ALL ON FUNCTION public.delete_task(UUID, BIGINT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_task(UUID, BIGINT) TO authenticated;

REVOKE ALL ON FUNCTION public.toggle_task_complete(UUID, BIGINT, BOOLEAN, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.toggle_task_complete(UUID, BIGINT, BOOLEAN, JSONB) TO authenticated;

-- 5. add_tag_to_task: tenant-verified tag association
CREATE OR REPLACE FUNCTION public.add_tag_to_task(
  p_task_id UUID,
  p_tag_id UUID
) RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id UUID := auth.uid();
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '28000';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.tasks WHERE id = p_task_id AND user_id = v_user_id) THEN
    RAISE EXCEPTION 'Task not found' USING ERRCODE = 'PT404';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.tags WHERE id = p_tag_id AND user_id = v_user_id) THEN
    RAISE EXCEPTION 'Tag not found' USING ERRCODE = 'PT404';
  END IF;

  INSERT INTO public.task_tags (task_id, tag_id)
  VALUES (p_task_id, p_tag_id)
  ON CONFLICT DO NOTHING;
END;
$$;

-- 6. remove_tag_from_task: tenant-verified tag disassociation
CREATE OR REPLACE FUNCTION public.remove_tag_from_task(
  p_task_id UUID,
  p_tag_id UUID
) RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id UUID := auth.uid();
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '28000';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.tasks WHERE id = p_task_id AND user_id = v_user_id) THEN
    RAISE EXCEPTION 'Task not found' USING ERRCODE = 'PT404';
  END IF;

  DELETE FROM public.task_tags
  WHERE task_id = p_task_id AND tag_id = p_tag_id;
END;
$$;

-- 7. reorder_tasks_occ: atomic, ascending-UUID-locked, expected_version-checked reorder
CREATE OR REPLACE FUNCTION public.reorder_tasks_occ(
  p_updates JSONB
) RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_count INTEGER;
  v_rec RECORD;
  v_actual_version BIGINT;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '28000';
  END IF;

  IF p_updates IS NULL OR jsonb_typeof(p_updates) <> 'array' THEN
    RAISE EXCEPTION 'p_updates must be a JSON array' USING ERRCODE = '22023';
  END IF;

  v_count := jsonb_array_length(p_updates);
  IF v_count = 0 THEN
    RETURN;
  END IF;
  IF v_count > 100 THEN
    RAISE EXCEPTION 'Batch size exceeds 100' USING ERRCODE = '22023';
  END IF;

  SET LOCAL lock_timeout = '2s';

  -- Reject duplicate task IDs
  IF EXISTS (
    SELECT lower(elem->>'id')
    FROM jsonb_array_elements(p_updates) AS elem
    GROUP BY lower(elem->>'id')
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'Duplicate task IDs in reorder batch' USING ERRCODE = '22023';
  END IF;

  -- Lock all rows in ascending UUID order and validate expected_version BEFORE any UPDATE
  FOR v_rec IN
    SELECT
      (elem->>'id')::UUID AS id,
      (elem->>'expected_version')::BIGINT AS expected_version
    FROM jsonb_array_elements(p_updates) AS elem
    ORDER BY (elem->>'id')::UUID ASC
  LOOP
    IF v_rec.expected_version IS NULL OR v_rec.expected_version < 1 THEN
      RAISE EXCEPTION 'Valid expected_version (>= 1) is required for every item' USING ERRCODE = '22023';
    END IF;

    SELECT version INTO v_actual_version
    FROM public.tasks
    WHERE id = v_rec.id AND user_id = v_user_id
    FOR NO KEY UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Task not found: %', v_rec.id USING ERRCODE = 'PT404';
    END IF;

    IF v_actual_version <> v_rec.expected_version THEN
      RAISE EXCEPTION 'Version conflict on task %: expected %, actual %', v_rec.id, v_rec.expected_version, v_actual_version
        USING ERRCODE = 'PT409';
    END IF;
  END LOOP;

  -- All versions verified; perform atomic update
  UPDATE public.tasks AS t
  SET
    date = (u.elem->>'date')::DATE,
    order_index = (u.elem->>'order_index')::INTEGER,
    reminder_time = CASE
      WHEN u.elem ? 'reminder_time' THEN (u.elem->>'reminder_time')::TIMESTAMPTZ
      ELSE t.reminder_time
    END,
    version = t.version + 1
  FROM jsonb_array_elements(p_updates) AS u(elem)
  WHERE t.id = (u.elem->>'id')::UUID
    AND t.user_id = v_user_id;
END;
$$;

REVOKE ALL ON FUNCTION public.add_tag_to_task(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.add_tag_to_task(UUID, UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.remove_tag_from_task(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.remove_tag_from_task(UUID, UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.reorder_tasks_occ(JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reorder_tasks_occ(JSONB) TO authenticated;

-- 8. create_tag: tenant-scoped tag creation
CREATE OR REPLACE FUNCTION public.create_tag(
  p_name TEXT,
  p_color TEXT
) RETURNS public.tags
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_tag public.tags;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '28000';
  END IF;

  INSERT INTO public.tags (user_id, name, color)
  VALUES (v_user_id, p_name, p_color)
  RETURNING * INTO v_tag;

  RETURN v_tag;
END;
$$;

-- 9. update_tag: tenant-scoped tag update
CREATE OR REPLACE FUNCTION public.update_tag(
  p_id UUID,
  p_name TEXT DEFAULT NULL,
  p_color TEXT DEFAULT NULL
) RETURNS public.tags
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_tag public.tags;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '28000';
  END IF;

  UPDATE public.tags
  SET
    name = COALESCE(p_name, name),
    color = COALESCE(p_color, color)
  WHERE id = p_id AND user_id = v_user_id
  RETURNING * INTO v_tag;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Tag not found' USING ERRCODE = 'PT404';
  END IF;

  RETURN v_tag;
END;
$$;

-- 10. delete_tag: tenant-scoped tag deletion
CREATE OR REPLACE FUNCTION public.delete_tag(
  p_id UUID
) RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id UUID := auth.uid();
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '28000';
  END IF;

  DELETE FROM public.tags
  WHERE id = p_id AND user_id = v_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Tag not found' USING ERRCODE = 'PT404';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.create_tag(TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_tag(TEXT, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.update_tag(UUID, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_tag(UUID, TEXT, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.delete_tag(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_tag(UUID) TO authenticated;

-- Revoke legacy reorder_tasks(jsonb) from authenticated so clients cannot bypass OCC;
-- new frontend code uses reorder_tasks_occ(jsonb).
REVOKE ALL ON FUNCTION public.reorder_tasks(JSONB) FROM PUBLIC, anon, authenticated;
