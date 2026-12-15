-- M84: Subtree recurrence detachment for nested pre-013 chains and cycle-safe locking.
-- Ensures deleting any ancestor task (root or non-root parent) preserves all descendant
-- occurrences, detaches the full remaining subtree, clears recurrence configuration so
-- no descendant can become a standalone root or continue spawning under an invalidated
-- parent, increments version once, and emits one task.updated outbox event per detached task.

CREATE OR REPLACE FUNCTION public.trg_tasks_detach_recurrence_children()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_descendant_ids UUID[];
BEGIN
  -- Skip detachment during auth.users cascade deletion
  IF NOT EXISTS (SELECT 1 FROM auth.users WHERE id = OLD.user_id) THEN
    RETURN OLD;
  END IF;

  -- Lock and collect all transitive descendants in deterministic ascending ID order.
  -- Cycle guard (id <> OLD.id and NOT (t.id = ANY(s.path))) prevents infinite recursion
  -- and ensures OLD.id itself is never updated inside BEFORE DELETE.
  WITH RECURSIVE subtree AS (
    SELECT id, ARRAY[OLD.id, id] AS path
    FROM public.tasks
    WHERE user_id = OLD.user_id
      AND recurrence_parent_id = OLD.id
      AND id <> OLD.id
    UNION ALL
    SELECT t.id, s.path || t.id
    FROM public.tasks t
    JOIN subtree s ON t.recurrence_parent_id = s.id
    WHERE t.user_id = OLD.user_id
      AND NOT (t.id = ANY(s.path))
  ),
  locked AS (
    SELECT t.id
    FROM public.tasks t
    JOIN subtree s ON s.id = t.id
    WHERE t.user_id = OLD.user_id
    ORDER BY t.id ASC
    FOR NO KEY UPDATE OF t
  )
  SELECT array_agg(id) INTO v_descendant_ids FROM locked;

  IF v_descendant_ids IS NOT NULL AND array_length(v_descendant_ids, 1) > 0 THEN
    UPDATE public.tasks
    SET
      recurrence_parent_id = NULL,
      recurrence = NULL,
      version = version + 1
    WHERE user_id = OLD.user_id
      AND id = ANY(v_descendant_ids);
  END IF;

  RETURN OLD;
END;
$$;

REVOKE ALL ON FUNCTION public.trg_tasks_detach_recurrence_children() FROM PUBLIC, anon, authenticated;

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
  v_lock_id UUID;
  v_descendant_ids UUID[];
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '28000';
  END IF;
  IF p_expected_version IS NULL OR p_expected_version < 1 THEN
    RAISE EXCEPTION 'Valid p_expected_version (>= 1) is required' USING ERRCODE = '22023';
  END IF;

  -- Acquire row locks in strict ascending UUID order across {p_id} U {all subtree descendants}
  -- to prevent deadlocks with reorder_tasks_occ and toggle_task_complete.
  FOR v_lock_id IN
    WITH RECURSIVE subtree AS (
      SELECT id, ARRAY[p_id, id] AS path
      FROM public.tasks
      WHERE user_id = v_user_id
        AND recurrence_parent_id = p_id
        AND id <> p_id
      UNION ALL
      SELECT t.id, s.path || t.id
      FROM public.tasks t
      JOIN subtree s ON t.recurrence_parent_id = s.id
      WHERE t.user_id = v_user_id
        AND NOT (t.id = ANY(s.path))
    ),
    all_targets AS (
      SELECT p_id AS id
      UNION
      SELECT id FROM subtree
    )
    SELECT t.id
    FROM public.tasks t
    JOIN all_targets a ON a.id = t.id
    WHERE t.user_id = v_user_id
    ORDER BY t.id ASC
  LOOP
    IF v_lock_id = p_id THEN
      PERFORM 1 FROM public.tasks WHERE id = v_lock_id FOR UPDATE;
    ELSE
      PERFORM 1 FROM public.tasks WHERE id = v_lock_id FOR NO KEY UPDATE;
    END IF;
  END LOOP;

  SELECT * INTO v_existing
  FROM public.tasks
  WHERE id = p_id AND user_id = v_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Task not found' USING ERRCODE = 'PT404';
  END IF;

  IF v_existing.version <> p_expected_version THEN
    RAISE EXCEPTION 'Version conflict: expected %, actual %', p_expected_version, v_existing.version
      USING ERRCODE = 'PT409';
  END IF;

  -- Re-scan and lock any descendant committed just before p_id was locked in ascending order
  WITH RECURSIVE subtree AS (
    SELECT id, ARRAY[p_id, id] AS path
    FROM public.tasks
    WHERE user_id = v_user_id
      AND recurrence_parent_id = p_id
      AND id <> p_id
    UNION ALL
    SELECT t.id, s.path || t.id
    FROM public.tasks t
    JOIN subtree s ON t.recurrence_parent_id = s.id
    WHERE t.user_id = v_user_id
      AND NOT (t.id = ANY(s.path))
  ),
  locked AS (
    SELECT t.id
    FROM public.tasks t
    JOIN subtree s ON s.id = t.id
    WHERE t.user_id = v_user_id
    ORDER BY t.id ASC
    FOR NO KEY UPDATE OF t
  )
  SELECT array_agg(id) INTO v_descendant_ids FROM locked;

  IF v_descendant_ids IS NOT NULL AND array_length(v_descendant_ids, 1) > 0 THEN
    UPDATE public.tasks
    SET
      recurrence_parent_id = NULL,
      recurrence = NULL,
      version = version + 1
    WHERE user_id = v_user_id
      AND id = ANY(v_descendant_ids);
  END IF;

  DELETE FROM public.tasks WHERE id = p_id AND user_id = v_user_id;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_task(UUID, BIGINT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_task(UUID, BIGINT) TO authenticated;
