-- Migration 018: Recurrence deletion preservation & 006 RLS policy qualification
-- 1. Fix column shadowing in tasks INSERT/UPDATE RLS policies (tasks.recurrence_parent_id).
-- 2. Replace ON DELETE CASCADE with column-specific ON DELETE SET NULL (recurrence_parent_id).
-- 3. Detach existing occurrences (clearing recurrence and incrementing version) on root delete.

DROP POLICY IF EXISTS "Users can create their own tasks" ON public.tasks;
CREATE POLICY "Users can create their own tasks"
  ON public.tasks FOR INSERT
  WITH CHECK (
    auth.uid() = user_id
    AND (
      recurrence_parent_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.tasks parent
        WHERE parent.id = tasks.recurrence_parent_id
          AND parent.user_id = auth.uid()
      )
    )
  );

DROP POLICY IF EXISTS "Users can update their own tasks" ON public.tasks;
CREATE POLICY "Users can update their own tasks"
  ON public.tasks FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (
    auth.uid() = user_id
    AND (
      recurrence_parent_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.tasks parent
        WHERE parent.id = tasks.recurrence_parent_id
          AND parent.user_id = auth.uid()
      )
    )
  );

ALTER TABLE public.tasks
  DROP CONSTRAINT IF EXISTS fk_tasks_recurrence_parent_tenant;

ALTER TABLE public.tasks
  ADD CONSTRAINT fk_tasks_recurrence_parent_tenant
  FOREIGN KEY (user_id, recurrence_parent_id)
  REFERENCES public.tasks(user_id, id)
  ON DELETE SET NULL (recurrence_parent_id);

-- Defense-in-depth BEFORE DELETE trigger for direct SQL deletes (e.g., migrations/service_role).
-- When delete_task RPC runs, children are already detached before DELETE so this trigger updates 0 rows.
CREATE OR REPLACE FUNCTION public.trg_tasks_detach_recurrence_children()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
BEGIN
  -- Skip detachment during auth.users cascade deletion
  IF NOT EXISTS (SELECT 1 FROM auth.users WHERE id = OLD.user_id) THEN
    RETURN OLD;
  END IF;

  -- Detach in deterministic ascending ID order to avoid lock-order inversion with reorder_tasks_occ
  PERFORM 1
  FROM public.tasks
  WHERE user_id = OLD.user_id
    AND recurrence_parent_id = OLD.id
  ORDER BY id ASC
  FOR NO KEY UPDATE;

  UPDATE public.tasks
  SET
    recurrence_parent_id = NULL,
    recurrence = NULL,
    version = version + 1
  WHERE user_id = OLD.user_id
    AND recurrence_parent_id = OLD.id;

  RETURN OLD;
END;
$$;

REVOKE ALL ON FUNCTION public.trg_tasks_detach_recurrence_children() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_tasks_detach_recurrence_children ON public.tasks;
CREATE TRIGGER trg_tasks_detach_recurrence_children
  BEFORE DELETE ON public.tasks
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_tasks_detach_recurrence_children();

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
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '28000';
  END IF;
  IF p_expected_version IS NULL OR p_expected_version < 1 THEN
    RAISE EXCEPTION 'Valid p_expected_version (>= 1) is required' USING ERRCODE = '22023';
  END IF;

  -- Acquire row locks in strict ascending UUID order across {p_id} U {direct children}
  -- (both root and legacy pre-013 non-root parents) to prevent deadlocks with reorder_tasks_occ.
  FOR v_lock_id IN
    SELECT id
    FROM public.tasks
    WHERE user_id = v_user_id
      AND (id = p_id OR recurrence_parent_id = p_id)
    ORDER BY id ASC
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

  -- Ensure any child committed just before p_id was locked is also locked in ascending order before UPDATE
  FOR v_lock_id IN
    SELECT id
    FROM public.tasks
    WHERE user_id = v_user_id
      AND recurrence_parent_id = p_id
    ORDER BY id ASC
  LOOP
    PERFORM 1 FROM public.tasks WHERE id = v_lock_id FOR NO KEY UPDATE;
  END LOOP;

  UPDATE public.tasks
  SET
    recurrence_parent_id = NULL,
    recurrence = NULL,
    version = version + 1
  WHERE user_id = v_user_id
    AND recurrence_parent_id = p_id;

  DELETE FROM public.tasks WHERE id = p_id AND user_id = v_user_id;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_task(UUID, BIGINT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_task(UUID, BIGINT) TO authenticated;
