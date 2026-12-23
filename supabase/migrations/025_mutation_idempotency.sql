-- M217.1: Client-generated mutation_id idempotency for create_task, update_task, and toggle_task_complete.
-- 1. Stores per-user mutation_id -> (rpc_name, result_json) in public.client_mutation_log.
-- 2. Revokes all direct access from PUBLIC, anon, authenticated; only SECURITY DEFINER RPCs access it.
-- 3. Adds optional trailing p_mutation_id TEXT DEFAULT NULL to create_task, update_task, toggle_task_complete.
-- 4. Legacy calls without p_mutation_id (NULL) execute normally for full backward compatibility.

CREATE TABLE IF NOT EXISTS public.client_mutation_log (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  mutation_id TEXT NOT NULL,
  rpc_name TEXT NOT NULL,
  result_json JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, mutation_id)
);

ALTER TABLE public.client_mutation_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.client_mutation_log FROM PUBLIC, anon, authenticated;

DROP FUNCTION IF EXISTS public.create_task(JSONB, JSONB, UUID[]);
CREATE OR REPLACE FUNCTION public.create_task(
  p_task JSONB,
  p_subtasks JSONB DEFAULT '[]'::JSONB,
  p_tag_ids UUID[] DEFAULT ARRAY[]::UUID[],
  p_mutation_id TEXT DEFAULT NULL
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
  v_parent_id UUID;
  v_parent RECORD;
  v_mutation_id TEXT := NULLIF(btrim(COALESCE(p_mutation_id, '')), '');
  v_existing_log RECORD;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '28000';
  END IF;

  -- Tier 0 per-user recurrence & idempotency coordination lock (before any row locks)
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_user_id::text || ':recurrence', 0)
  );

  IF v_mutation_id IS NOT NULL THEN
    SELECT rpc_name, result_json
    INTO v_existing_log
    FROM public.client_mutation_log
    WHERE user_id = v_user_id AND mutation_id = v_mutation_id;

    IF FOUND THEN
      IF v_existing_log.rpc_name <> 'create_task' THEN
        RAISE EXCEPTION 'Mutation ID already used for another operation' USING ERRCODE = '22023';
      END IF;
      RETURN jsonb_populate_record(NULL::public.tasks, v_existing_log.result_json);
    END IF;
  END IF;

  v_parent_id := (NULLIF(p_task->>'recurrence_parent_id', ''))::UUID;
  IF v_parent_id IS NOT NULL THEN
    SELECT id, recurrence, recurrence_parent_id
    INTO v_parent
    FROM public.tasks
    WHERE id = v_parent_id AND user_id = v_user_id
    FOR KEY SHARE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Recurrence parent task not found' USING ERRCODE = 'PT404';
    END IF;

    IF v_parent.recurrence IS NULL OR v_parent.recurrence = 'none' THEN
      RAISE EXCEPTION 'Cannot attach occurrence to a non-recurring parent task' USING ERRCODE = '22023';
    END IF;

    IF v_parent.recurrence_parent_id IS NOT NULL THEN
      RAISE EXCEPTION 'Cannot attach occurrence to a non-root recurring task' USING ERRCODE = '22023';
    END IF;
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
    v_parent_id,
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

  IF v_mutation_id IS NOT NULL THEN
    INSERT INTO public.client_mutation_log (user_id, mutation_id, rpc_name, result_json)
    VALUES (v_user_id, v_mutation_id, 'create_task', to_jsonb(v_task))
    ON CONFLICT (user_id, mutation_id) DO NOTHING;
  END IF;

  RETURN v_task;
END;
$$;

DROP FUNCTION IF EXISTS public.update_task(UUID, BIGINT, JSONB, JSONB, UUID[]);
CREATE OR REPLACE FUNCTION public.update_task(
  p_id UUID,
  p_expected_version BIGINT,
  p_patch JSONB,
  p_subtasks JSONB DEFAULT NULL,
  p_tag_ids UUID[] DEFAULT NULL,
  p_mutation_id TEXT DEFAULT NULL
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
  v_lock_id UUID;
  v_descendant_ids UUID[] := ARRAY[]::UUID[];
  v_new_recurrence TEXT;
  v_mutation_id TEXT := NULLIF(btrim(COALESCE(p_mutation_id, '')), '');
  v_existing_log RECORD;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '28000';
  END IF;
  IF p_expected_version IS NULL OR p_expected_version < 1 THEN
    RAISE EXCEPTION 'Valid p_expected_version (>= 1) is required' USING ERRCODE = '22023';
  END IF;

  -- Tier 0 per-user recurrence & idempotency coordination lock (before any row locks)
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_user_id::text || ':recurrence', 0)
  );

  IF v_mutation_id IS NOT NULL THEN
    SELECT rpc_name, result_json
    INTO v_existing_log
    FROM public.client_mutation_log
    WHERE user_id = v_user_id AND mutation_id = v_mutation_id;

    IF FOUND THEN
      IF v_existing_log.rpc_name <> 'update_task' THEN
        RAISE EXCEPTION 'Mutation ID already used for another operation' USING ERRCODE = '22023';
      END IF;
      RETURN jsonb_populate_record(NULL::public.tasks, v_existing_log.result_json);
    END IF;
  END IF;

  -- Tier 1: Lock {p_id} U {transitive descendants} in strict ascending UUID order
  FOR v_lock_id IN
    WITH RECURSIVE subtree AS (
      SELECT id, ARRAY[p_id, id] AS path
      FROM public.tasks
      WHERE user_id = v_user_id
        AND recurrence_parent_id = p_id
      UNION ALL
      SELECT t.id, s.path || t.id
      FROM public.tasks t
      JOIN subtree s ON t.recurrence_parent_id = s.id
      WHERE t.user_id = v_user_id
        AND NOT (t.id = ANY(s.path))
    ),
    lock_targets AS (
      SELECT p_id AS id
      UNION
      SELECT id FROM subtree
    )
    SELECT id FROM lock_targets ORDER BY id ASC
  LOOP
    IF v_lock_id = p_id THEN
      SELECT * INTO v_existing
      FROM public.tasks
      WHERE id = p_id AND user_id = v_user_id
      FOR NO KEY UPDATE;
    ELSE
      PERFORM 1
      FROM public.tasks
      WHERE id = v_lock_id AND user_id = v_user_id
      FOR NO KEY UPDATE;
      v_descendant_ids := array_append(v_descendant_ids, v_lock_id);
    END IF;
  END LOOP;

  IF v_existing.id IS NULL THEN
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
    reminder_enabled = CASE WHEN p_patch ? 'reminder_enabled' THEN (p_patch->>'reminder_enabled')::BOOLEAN ELSE reminder_enabled END,
    recurrence = CASE WHEN p_patch ? 'recurrence' THEN p_patch->>'recurrence' ELSE recurrence END,
    recurrence_parent_id = CASE WHEN p_patch ? 'recurrence_parent_id' THEN (NULLIF(p_patch->>'recurrence_parent_id', ''))::UUID ELSE recurrence_parent_id END,
    priority = CASE WHEN p_patch ? 'priority' THEN NULLIF(p_patch->>'priority', '') ELSE priority END,
    version = version + 1
  WHERE id = p_id AND user_id = v_user_id
  RETURNING * INTO v_updated;

  -- Propagate recurrence changes to descendants
  IF p_patch ? 'recurrence' AND array_length(v_descendant_ids, 1) > 0 THEN
    v_new_recurrence := p_patch->>'recurrence';
    IF v_new_recurrence IS NULL OR v_new_recurrence = 'none' THEN
      UPDATE public.tasks
      SET
        recurrence = NULL,
        recurrence_parent_id = NULL,
        version = version + 1
      WHERE user_id = v_user_id
        AND id = ANY(v_descendant_ids);
    ELSIF v_new_recurrence IS DISTINCT FROM v_existing.recurrence THEN
      UPDATE public.tasks
      SET
        recurrence = v_new_recurrence,
        version = version + 1
      WHERE user_id = v_user_id
        AND id = ANY(v_descendant_ids)
        AND completed = false;
    END IF;
  END IF;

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
    IF array_length(p_tag_ids, 1) > 0 THEN
      FOREACH v_tag_id IN ARRAY p_tag_ids LOOP
        INSERT INTO public.task_tags (task_id, tag_id)
        VALUES (p_id, v_tag_id)
        ON CONFLICT DO NOTHING;
      END LOOP;
    END IF;
  END IF;

  IF v_mutation_id IS NOT NULL THEN
    INSERT INTO public.client_mutation_log (user_id, mutation_id, rpc_name, result_json)
    VALUES (v_user_id, v_mutation_id, 'update_task', to_jsonb(v_updated))
    ON CONFLICT (user_id, mutation_id) DO NOTHING;
  END IF;

  RETURN v_updated;
END;
$$;

DROP FUNCTION IF EXISTS public.toggle_task_complete(UUID, BIGINT, BOOLEAN, JSONB);
CREATE OR REPLACE FUNCTION public.toggle_task_complete(
  p_id UUID,
  p_expected_version BIGINT,
  p_completed BOOLEAN,
  p_next_task JSONB DEFAULT NULL,
  p_mutation_id TEXT DEFAULT NULL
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
  v_parent_active BOOLEAN := true;
  v_mutation_id TEXT := NULLIF(btrim(COALESCE(p_mutation_id, '')), '');
  v_existing_log RECORD;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '28000';
  END IF;
  IF p_expected_version IS NULL OR p_expected_version < 1 THEN
    RAISE EXCEPTION 'Valid p_expected_version (>= 1) is required' USING ERRCODE = '22023';
  END IF;

  -- Tier 0 per-user recurrence & idempotency coordination lock (before any row locks)
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_user_id::text || ':recurrence', 0)
  );

  IF v_mutation_id IS NOT NULL THEN
    SELECT rpc_name, result_json
    INTO v_existing_log
    FROM public.client_mutation_log
    WHERE user_id = v_user_id AND mutation_id = v_mutation_id;

    IF FOUND THEN
      IF v_existing_log.rpc_name <> 'toggle_task_complete' THEN
        RAISE EXCEPTION 'Mutation ID already used for another operation' USING ERRCODE = '22023';
      END IF;
      RETURN jsonb_populate_record(NULL::public.tasks, v_existing_log.result_json);
    END IF;
  END IF;

  -- Tier 1: Lock {p_id, v_prelock_parent_id} in strict ascending UUID order
  SELECT recurrence_parent_id INTO v_prelock_parent_id
  FROM public.tasks
  WHERE id = p_id AND user_id = v_user_id;

  IF v_prelock_parent_id IS NOT NULL AND v_prelock_parent_id < p_id THEN
    PERFORM 1 FROM public.tasks
    WHERE id = v_prelock_parent_id AND user_id = v_user_id
    FOR KEY SHARE;

    SELECT * INTO v_existing
    FROM public.tasks
    WHERE id = p_id AND user_id = v_user_id
    FOR NO KEY UPDATE;
  ELSE
    SELECT * INTO v_existing
    FROM public.tasks
    WHERE id = p_id AND user_id = v_user_id
    FOR NO KEY UPDATE;

    IF FOUND AND v_existing.recurrence_parent_id IS NOT NULL THEN
      PERFORM 1 FROM public.tasks
      WHERE id = v_existing.recurrence_parent_id AND user_id = v_user_id
      FOR KEY SHARE;
    END IF;
  END IF;

  IF v_existing.id IS NULL THEN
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

  -- Spawn next recurring occurrence only if parent recurrence is still active
  IF p_completed = true AND p_next_task IS NOT NULL THEN
    v_root_parent_id := COALESCE(v_existing.recurrence_parent_id, v_existing.id);

    IF v_existing.recurrence_parent_id IS NOT NULL THEN
      SELECT (recurrence IS NOT NULL AND recurrence <> 'none')
      INTO v_parent_active
      FROM public.tasks
      WHERE id = v_existing.recurrence_parent_id AND user_id = v_user_id;

      v_parent_active := COALESCE(v_parent_active, false);
    ELSE
      v_parent_active := (v_updated.recurrence IS NOT NULL AND v_updated.recurrence <> 'none');
    END IF;

    IF v_parent_active THEN
      v_next_date := (p_next_task->>'date')::DATE;

      SELECT id INTO v_next_id
      FROM public.tasks
      WHERE user_id = v_user_id
        AND recurrence_parent_id = v_root_parent_id
        AND date = v_next_date
      LIMIT 1;

      IF NOT FOUND THEN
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
          COALESCE((p_next_task->>'reminder_enabled')::BOOLEAN, false),
          p_next_task->>'recurrence',
          v_root_parent_id,
          CASE WHEN p_next_task ? 'priority' THEN NULLIF(p_next_task->>'priority', '') ELSE 'medium' END,
          1
        )
        RETURNING id INTO v_next_id;

        INSERT INTO public.subtasks (task_id, user_id, title, completed, order_index, version)
        SELECT v_next_id, v_user_id, title, false, order_index, 1
        FROM public.subtasks
        WHERE task_id = p_id AND user_id = v_user_id;

        IF p_next_task ? 'tag_ids' AND jsonb_typeof(p_next_task->'tag_ids') = 'array' THEN
          INSERT INTO public.task_tags (task_id, tag_id)
          SELECT v_next_id, (elem)::UUID
          FROM jsonb_array_elements_text(p_next_task->'tag_ids') AS elem
          ON CONFLICT DO NOTHING;
        END IF;
      END IF;
    END IF;
  END IF;

  IF v_mutation_id IS NOT NULL THEN
    INSERT INTO public.client_mutation_log (user_id, mutation_id, rpc_name, result_json)
    VALUES (v_user_id, v_mutation_id, 'toggle_task_complete', to_jsonb(v_updated))
    ON CONFLICT (user_id, mutation_id) DO NOTHING;
  END IF;

  RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.create_task(JSONB, JSONB, UUID[], TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_task(JSONB, JSONB, UUID[], TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.update_task(UUID, BIGINT, JSONB, JSONB, UUID[], TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_task(UUID, BIGINT, JSONB, JSONB, UUID[], TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.toggle_task_complete(UUID, BIGINT, BOOLEAN, JSONB, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.toggle_task_complete(UUID, BIGINT, BOOLEAN, JSONB, TEXT) TO authenticated;
