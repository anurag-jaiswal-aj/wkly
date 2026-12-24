-- M252: Harden workspace state RPCs (OCC, idempotency, schema version, and anon/PUBLIC privileges)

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
    'habits_routines_defs', 'saved_views', 'daily_plans', 'daily_capacities',
    'knowledge_hub'
  ) THEN
    RAISE EXCEPTION 'Invalid workspace category: %', COALESCE(p_category, '<null>') USING ERRCODE = '22023';
  END IF;

  IF p_schema_version IS NULL OR p_schema_version < 1 THEN
    RAISE EXCEPTION 'Invalid schema_version: %', COALESCE(p_schema_version::text, '<null>') USING ERRCODE = '22023';
  END IF;

  IF p_expected_version IS NULL OR p_expected_version < 0 THEN
    RAISE EXCEPTION 'Invalid expected_version: %', COALESCE(p_expected_version::text, '<null>') USING ERRCODE = '22023';
  END IF;

  IF p_data IS NULL OR jsonb_typeof(p_data) NOT IN ('object', 'array') THEN
    RAISE EXCEPTION 'Workspace data must be a JSON object or array' USING ERRCODE = '22023';
  END IF;

  IF p_data::text ~ '"(__proto__|constructor|prototype)"\s*:' THEN
    RAISE EXCEPTION 'Unsafe key in workspace payload' USING ERRCODE = '22023';
  END IF;

  v_data_bytes := octet_length(p_data::text);
  IF v_data_bytes > 524288 THEN
    RAISE EXCEPTION 'Workspace category payload exceeds 512 KB limit' USING ERRCODE = '22023';
  END IF;

  SET LOCAL lock_timeout = '2s';
  PERFORM pg_catalog.pg_advisory_xact_lock(
    hashtextextended(v_user_id::text || ':ws:' || p_category, 0)
  );

  IF v_mutation_id IS NOT NULL THEN
    SELECT * INTO v_existing_log
    FROM public.client_mutation_log
    WHERE user_id = v_user_id
      AND mutation_id = v_mutation_id;
    IF FOUND THEN
      IF v_existing_log.rpc_name <> 'upsert_workspace_state' THEN
        RAISE EXCEPTION 'Mutation ID % already used for %', v_mutation_id, v_existing_log.rpc_name USING ERRCODE = '22023';
      END IF;
      RETURN jsonb_populate_record(NULL::public.user_workspace_state, v_existing_log.result_json);
    END IF;
  END IF;

  SELECT COALESCE(SUM(octet_length(uws.data::text)), 0)
  INTO v_total_bytes
  FROM public.user_workspace_state uws
  WHERE uws.user_id = v_user_id
    AND uws.category <> p_category;

  IF v_total_bytes + v_data_bytes > 5242880 THEN
    RAISE EXCEPTION 'Total workspace state exceeds 5 MB limit' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_existing
  FROM public.user_workspace_state
  WHERE user_id = v_user_id
    AND category = p_category
  FOR UPDATE;

  IF FOUND THEN
    IF p_expected_version = 0 OR v_existing.version <> p_expected_version THEN
      RAISE EXCEPTION 'Version conflict: expected %, actual %', p_expected_version, v_existing.version USING ERRCODE = 'PT409';
    END IF;

    IF p_schema_version < v_existing.schema_version THEN
      RAISE EXCEPTION 'Schema version downgrade rejected: % < %', p_schema_version, v_existing.schema_version USING ERRCODE = '22023';
    END IF;

    UPDATE public.user_workspace_state
    SET data = p_data,
        version = v_existing.version + 1,
        schema_version = p_schema_version,
        deleted_at = NULL,
        updated_at = now()
    WHERE user_id = v_user_id
      AND category = p_category
    RETURNING * INTO v_result;
  ELSE
    IF p_expected_version <> 0 THEN
      RAISE EXCEPTION 'Workspace category % not found for expected_version %', p_category, p_expected_version USING ERRCODE = 'PT404';
    END IF;

    INSERT INTO public.user_workspace_state (user_id, category, data, version, schema_version)
    VALUES (v_user_id, p_category, p_data, 1, p_schema_version)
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

REVOKE ALL ON FUNCTION public.upsert_workspace_state(text, jsonb, integer, bigint, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.upsert_workspace_state(text, jsonb, integer, bigint, text) TO authenticated;

REVOKE ALL ON FUNCTION public.list_workspace_state(text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_workspace_state(text[]) TO authenticated;
