-- M218.1: Cross-device workspace state foundation, OCC RPCs, idempotency retention, and tombstones.

CREATE TABLE IF NOT EXISTS public.user_workspace_state (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  category TEXT NOT NULL,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  schema_version INTEGER NOT NULL DEFAULT 1,
  version BIGINT NOT NULL DEFAULT 1,
  deleted_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, category),
  CONSTRAINT chk_uws_category_allowed CHECK (
    category IN (
      'work_preferences',
      'home_sections',
      'onboarding_state',
      'dismissed_calibrations',
      'inbox_triage',
      'task_templates',
      'task_estimates',
      'projects_goals',
      'habits_routines_defs',
      'saved_views',
      'daily_plans',
      'daily_capacities'
    )
  ),
  CONSTRAINT chk_uws_schema_version_positive CHECK (schema_version >= 1),
  CONSTRAINT chk_uws_version_positive CHECK (version >= 1),
  CONSTRAINT chk_uws_data_type CHECK (jsonb_typeof(data) IN ('object', 'array')),
  CONSTRAINT chk_uws_data_max_bytes CHECK (octet_length(data::text) <= 524288)
);

CREATE INDEX IF NOT EXISTS idx_uws_user_updated_at
  ON public.user_workspace_state (user_id, updated_at DESC);

ALTER TABLE public.user_workspace_state ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view their own workspace state" ON public.user_workspace_state;
CREATE POLICY "Users can view their own workspace state"
  ON public.user_workspace_state FOR SELECT
  USING (auth.uid() = user_id);

REVOKE ALL ON TABLE public.user_workspace_state FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.user_workspace_state TO authenticated;

ALTER PUBLICATION supabase_realtime ADD TABLE public.user_workspace_state;

-- Close M217.1 client_mutation_log retention gap
CREATE INDEX IF NOT EXISTS idx_client_mutation_log_created_at
  ON public.client_mutation_log (created_at);

CREATE OR REPLACE FUNCTION public.purge_expired_client_mutations(
  p_retention INTERVAL DEFAULT interval '7 days'
) RETURNS BIGINT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_deleted BIGINT;
BEGIN
  DELETE FROM public.client_mutation_log
  WHERE created_at < now() - p_retention;
  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN v_deleted;
END;
$$;

REVOKE ALL ON FUNCTION public.purge_expired_client_mutations(INTERVAL) FROM PUBLIC, anon, authenticated;

-- Upsert single workspace category with OCC, schema downgrade protection, 512KB/5MB quotas, and idempotency
CREATE OR REPLACE FUNCTION public.upsert_workspace_state(
  p_category TEXT,
  p_data JSONB,
  p_schema_version INTEGER DEFAULT 1,
  p_expected_version BIGINT DEFAULT 0,
  p_mutation_id TEXT DEFAULT NULL
) RETURNS public.user_workspace_state
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_existing public.user_workspace_state;
  v_result public.user_workspace_state;
  v_mutation_id TEXT := NULLIF(btrim(COALESCE(p_mutation_id, '')), '');
  v_existing_log RECORD;
  v_data_bytes INTEGER;
  v_total_bytes BIGINT;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '28000';
  END IF;

  IF p_category IS NULL OR p_category NOT IN (
    'work_preferences', 'home_sections', 'onboarding_state', 'dismissed_calibrations',
    'inbox_triage', 'task_templates', 'task_estimates', 'projects_goals',
    'habits_routines_defs', 'saved_views', 'daily_plans', 'daily_capacities'
  ) THEN
    RAISE EXCEPTION 'Invalid workspace category: %', COALESCE(p_category, '<null>') USING ERRCODE = '22023';
  END IF;

  IF p_data IS NULL OR jsonb_typeof(p_data) NOT IN ('object', 'array') THEN
    RAISE EXCEPTION 'Workspace data must be a JSON object or array' USING ERRCODE = '22023';
  END IF;

  IF p_schema_version IS NULL OR p_schema_version < 1 THEN
    RAISE EXCEPTION 'Valid p_schema_version (>= 1) is required' USING ERRCODE = '22023';
  END IF;

  IF p_expected_version IS NULL OR p_expected_version < 0 THEN
    RAISE EXCEPTION 'Valid p_expected_version (>= 0) is required' USING ERRCODE = '22023';
  END IF;

  IF p_data::text ~ '"(__proto__|constructor|prototype)"\s*:' THEN
    RAISE EXCEPTION 'Unsafe JSON key detected in workspace payload' USING ERRCODE = '22023';
  END IF;

  v_data_bytes := octet_length(p_data::text);
  IF v_data_bytes > 524288 THEN
    RAISE EXCEPTION 'Workspace category payload exceeds 512 KB limit (% bytes)', v_data_bytes USING ERRCODE = '22023';
  END IF;

  SET LOCAL lock_timeout = '2s';

  -- Per-user/category advisory lock (distinct :ws: namespace from :recurrence)
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_user_id::text || ':ws:' || p_category, 0)
  );

  IF v_mutation_id IS NOT NULL THEN
    SELECT rpc_name, result_json
    INTO v_existing_log
    FROM public.client_mutation_log
    WHERE user_id = v_user_id AND mutation_id = v_mutation_id;

    IF FOUND THEN
      IF v_existing_log.rpc_name <> 'upsert_workspace_state' THEN
        RAISE EXCEPTION 'Mutation ID already used for another operation' USING ERRCODE = '22023';
      END IF;
      RETURN jsonb_populate_record(NULL::public.user_workspace_state, v_existing_log.result_json);
    END IF;
  END IF;

  SELECT * INTO v_existing
  FROM public.user_workspace_state
  WHERE user_id = v_user_id AND category = p_category
  FOR NO KEY UPDATE;

  IF NOT FOUND THEN
    IF p_expected_version <> 0 THEN
      RAISE EXCEPTION 'Workspace category not found: %', p_category USING ERRCODE = 'PT404';
    END IF;

    SELECT COALESCE(SUM(octet_length(data::text)), 0)
    INTO v_total_bytes
    FROM public.user_workspace_state
    WHERE user_id = v_user_id;

    IF v_total_bytes + v_data_bytes > 5242880 THEN
      RAISE EXCEPTION 'Aggregate workspace storage exceeds 5 MB limit' USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.user_workspace_state (user_id, category, data, schema_version, version, deleted_at)
    VALUES (v_user_id, p_category, p_data, p_schema_version, 1, NULL)
    RETURNING * INTO v_result;
  ELSE
    IF p_expected_version = 0 OR v_existing.version <> p_expected_version THEN
      RAISE EXCEPTION 'Version conflict: expected %, actual %', p_expected_version, v_existing.version
        USING ERRCODE = 'PT409';
    END IF;

    IF p_schema_version < v_existing.schema_version THEN
      RAISE EXCEPTION 'Schema version downgrade rejected (% < %)', p_schema_version, v_existing.schema_version
        USING ERRCODE = '22023';
    END IF;

    SELECT COALESCE(SUM(octet_length(data::text)), 0) - octet_length(v_existing.data::text)
    INTO v_total_bytes
    FROM public.user_workspace_state
    WHERE user_id = v_user_id;

    IF v_total_bytes + v_data_bytes > 5242880 THEN
      RAISE EXCEPTION 'Aggregate workspace storage exceeds 5 MB limit' USING ERRCODE = '22023';
    END IF;

    UPDATE public.user_workspace_state
    SET
      data = p_data,
      schema_version = p_schema_version,
      version = version + 1,
      deleted_at = NULL,
      updated_at = now()
    WHERE user_id = v_user_id AND category = p_category
    RETURNING * INTO v_result;
  END IF;

  IF v_mutation_id IS NOT NULL THEN
    INSERT INTO public.client_mutation_log (user_id, mutation_id, rpc_name, result_json)
    VALUES (v_user_id, v_mutation_id, 'upsert_workspace_state', to_jsonb(v_result))
    ON CONFLICT (user_id, mutation_id) DO NOTHING;
  END IF;

  RETURN v_result;
END;
$$;

-- Atomic all-or-nothing batch upsert
CREATE OR REPLACE FUNCTION public.batch_upsert_workspace_state(
  p_items JSONB,
  p_mutation_id TEXT DEFAULT NULL
) RETURNS SETOF public.user_workspace_state
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_rec RECORD;
  v_row public.user_workspace_state;
  v_results public.user_workspace_state[] := ARRAY[]::public.user_workspace_state[];
  v_mutation_id TEXT := NULLIF(btrim(COALESCE(p_mutation_id, '')), '');
  v_existing_log RECORD;
  v_total_bytes BIGINT;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '28000';
  END IF;

  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' THEN
    RAISE EXCEPTION 'p_items must be a JSON array' USING ERRCODE = '22023';
  END IF;

  IF jsonb_array_length(p_items) = 0 THEN
    RETURN;
  END IF;

  IF jsonb_array_length(p_items) > 20 THEN
    RAISE EXCEPTION 'Batch size exceeds 20 categories' USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT elem->>'category'
    FROM jsonb_array_elements(p_items) AS elem
    GROUP BY elem->>'category'
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'Duplicate categories in batch_upsert_workspace_state' USING ERRCODE = '22023';
  END IF;

  SET LOCAL lock_timeout = '2s';

  IF v_mutation_id IS NOT NULL THEN
    SELECT rpc_name, result_json
    INTO v_existing_log
    FROM public.client_mutation_log
    WHERE user_id = v_user_id AND mutation_id = v_mutation_id;

    IF FOUND THEN
      IF v_existing_log.rpc_name <> 'batch_upsert_workspace_state' THEN
        RAISE EXCEPTION 'Mutation ID already used for another operation' USING ERRCODE = '22023';
      END IF;
      RETURN QUERY
        SELECT (jsonb_populate_record(NULL::public.user_workspace_state, item)).*
        FROM jsonb_array_elements(v_existing_log.result_json) AS item;
      RETURN;
    END IF;
  END IF;

  FOR v_rec IN
    SELECT
      elem->>'category' AS category,
      elem->'data' AS data,
      COALESCE((elem->>'schema_version')::INTEGER, 1) AS schema_version,
      COALESCE((elem->>'expected_version')::BIGINT, 0) AS expected_version
    FROM jsonb_array_elements(p_items) AS elem
    ORDER BY elem->>'category' ASC
  LOOP
    v_row := public.upsert_workspace_state(
      v_rec.category,
      v_rec.data,
      v_rec.schema_version,
      v_rec.expected_version,
      NULL
    );
    v_results := array_append(v_results, v_row);
  END LOOP;

  SELECT COALESCE(SUM(octet_length(data::text)), 0)
  INTO v_total_bytes
  FROM public.user_workspace_state
  WHERE user_id = v_user_id;

  IF v_total_bytes > 5242880 THEN
    RAISE EXCEPTION 'Aggregate workspace storage exceeds 5 MB limit' USING ERRCODE = '22023';
  END IF;

  IF v_mutation_id IS NOT NULL THEN
    INSERT INTO public.client_mutation_log (user_id, mutation_id, rpc_name, result_json)
    VALUES (v_user_id, v_mutation_id, 'batch_upsert_workspace_state', to_jsonb(v_results))
    ON CONFLICT (user_id, mutation_id) DO NOTHING;
  END IF;

  RETURN QUERY SELECT * FROM unnest(v_results);
END;
$$;

-- Soft-tombstone delete so stale offline devices receive PT409 instead of silently resurrecting
CREATE OR REPLACE FUNCTION public.delete_workspace_state(
  p_category TEXT,
  p_expected_version BIGINT,
  p_mutation_id TEXT DEFAULT NULL
) RETURNS public.user_workspace_state
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_existing public.user_workspace_state;
  v_result public.user_workspace_state;
  v_mutation_id TEXT := NULLIF(btrim(COALESCE(p_mutation_id, '')), '');
  v_existing_log RECORD;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '28000';
  END IF;

  IF p_expected_version IS NULL OR p_expected_version < 1 THEN
    RAISE EXCEPTION 'Valid p_expected_version (>= 1) is required' USING ERRCODE = '22023';
  END IF;

  SET LOCAL lock_timeout = '2s';

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_user_id::text || ':ws:' || COALESCE(p_category, ''), 0)
  );

  IF v_mutation_id IS NOT NULL THEN
    SELECT rpc_name, result_json
    INTO v_existing_log
    FROM public.client_mutation_log
    WHERE user_id = v_user_id AND mutation_id = v_mutation_id;

    IF FOUND THEN
      IF v_existing_log.rpc_name <> 'delete_workspace_state' THEN
        RAISE EXCEPTION 'Mutation ID already used for another operation' USING ERRCODE = '22023';
      END IF;
      RETURN jsonb_populate_record(NULL::public.user_workspace_state, v_existing_log.result_json);
    END IF;
  END IF;

  SELECT * INTO v_existing
  FROM public.user_workspace_state
  WHERE user_id = v_user_id AND category = p_category
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Workspace category not found: %', COALESCE(p_category, '<null>') USING ERRCODE = 'PT404';
  END IF;

  IF v_existing.version <> p_expected_version THEN
    RAISE EXCEPTION 'Version conflict: expected %, actual %', p_expected_version, v_existing.version
      USING ERRCODE = 'PT409';
  END IF;

  UPDATE public.user_workspace_state
  SET
    data = '{}'::jsonb,
    version = version + 1,
    deleted_at = now(),
    updated_at = now()
  WHERE user_id = v_user_id AND category = p_category
  RETURNING * INTO v_result;

  IF v_mutation_id IS NOT NULL THEN
    INSERT INTO public.client_mutation_log (user_id, mutation_id, rpc_name, result_json)
    VALUES (v_user_id, v_mutation_id, 'delete_workspace_state', to_jsonb(v_result))
    ON CONFLICT (user_id, mutation_id) DO NOTHING;
  END IF;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.upsert_workspace_state(TEXT, JSONB, INTEGER, BIGINT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.upsert_workspace_state(TEXT, JSONB, INTEGER, BIGINT, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.batch_upsert_workspace_state(JSONB, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.batch_upsert_workspace_state(JSONB, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.delete_workspace_state(TEXT, BIGINT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_workspace_state(TEXT, BIGINT, TEXT) TO authenticated;
