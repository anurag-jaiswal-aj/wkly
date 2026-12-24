-- M239: Add 'knowledge_hub' to user_workspace_state category allowlist and RPCs
-- Forward-only migration extending 026_user_workspace_state.sql and 027_workspace_state_read_and_tombstone_guard.sql.

ALTER TABLE public.user_workspace_state
  DROP CONSTRAINT IF EXISTS chk_uws_category_allowed;

ALTER TABLE public.user_workspace_state
  ADD CONSTRAINT chk_uws_category_allowed CHECK (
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
      'daily_capacities',
      'knowledge_hub'
    )
  );

DROP FUNCTION IF EXISTS public.upsert_workspace_state(text, text, jsonb, integer, integer, text);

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

  IF v_mutation_id IS NOT NULL THEN
    SELECT * INTO v_existing_log
    FROM public.client_mutation_log
    WHERE user_id = v_user_id
      AND mutation_id = v_mutation_id;
    IF FOUND THEN
      SELECT * INTO v_result
      FROM public.user_workspace_state
      WHERE user_id = v_user_id
        AND category = p_category;
      RETURN v_result;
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
    IF p_expected_version IS NOT NULL AND v_existing.version <> p_expected_version THEN
      RAISE EXCEPTION 'Version conflict: expected %, actual %', p_expected_version, v_existing.version USING ERRCODE = 'PT409';
    END IF;

    UPDATE public.user_workspace_state
    SET data = p_data,
        version = v_existing.version + 1,
        schema_version = GREATEST(v_existing.schema_version, COALESCE(p_schema_version, v_existing.schema_version)),
        deleted_at = NULL,
        updated_at = now()
    WHERE user_id = v_user_id
      AND category = p_category
    RETURNING * INTO v_result;
  ELSE
    INSERT INTO public.user_workspace_state (user_id, category, data, version, schema_version)
    VALUES (v_user_id, p_category, p_data, 1, COALESCE(p_schema_version, 1))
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

DROP FUNCTION IF EXISTS public.list_workspace_state(text[]);

CREATE OR REPLACE FUNCTION public.list_workspace_state(
  p_categories TEXT[] DEFAULT NULL
)
RETURNS TABLE (
  category TEXT,
  data JSONB,
  schema_version INTEGER,
  version BIGINT,
  updated_at TIMESTAMPTZ,
  deleted_at TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_cat TEXT;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '28000';
  END IF;

  IF p_categories IS NOT NULL THEN
    FOREACH v_cat IN ARRAY p_categories LOOP
      IF v_cat IS NULL OR v_cat NOT IN (
        'work_preferences', 'home_sections', 'onboarding_state', 'dismissed_calibrations',
        'inbox_triage', 'task_templates', 'task_estimates', 'projects_goals',
        'habits_routines_defs', 'saved_views', 'daily_plans', 'daily_capacities',
        'knowledge_hub'
      ) THEN
        RAISE EXCEPTION 'Invalid workspace category: %', COALESCE(v_cat, '<null>') USING ERRCODE = '22023';
      END IF;
    END LOOP;
  END IF;

  RETURN QUERY
  SELECT
    uws.category,
    uws.data,
    uws.schema_version,
    uws.version,
    uws.updated_at,
    uws.deleted_at
  FROM public.user_workspace_state uws
  WHERE uws.user_id = v_user_id
    AND (p_categories IS NULL OR uws.category = ANY(p_categories))
  ORDER BY uws.category ASC;
END;
$$;

REVOKE ALL ON FUNCTION public.list_workspace_state(text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_workspace_state(text[]) TO authenticated;
