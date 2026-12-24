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

CREATE OR REPLACE FUNCTION public.upsert_workspace_state(
  p_category text,
  p_scope_key text DEFAULT '',
  p_data jsonb DEFAULT '{}'::jsonb,
  p_expected_version integer DEFAULT NULL,
  p_schema_version integer DEFAULT 1,
  p_mutation_id text DEFAULT NULL
)
RETURNS TABLE (
  category text,
  scope_key text,
  data jsonb,
  version integer,
  schema_version integer,
  updated_at timestamptz,
  conflict boolean
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_scope text := COALESCE(p_scope_key, '');
  v_existing public.user_workspace_state%ROWTYPE;
  v_payload_bytes integer;
  v_total_bytes integer;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;

  IF p_category IS NULL OR p_category NOT IN (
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
  ) THEN
    RAISE EXCEPTION 'Invalid workspace category: %', COALESCE(p_category, '<null>') USING ERRCODE = '22023';
  END IF;

  IF p_data IS NULL OR jsonb_typeof(p_data) NOT IN ('object', 'array') THEN
    RAISE EXCEPTION 'Workspace payload must be a JSON object or array' USING ERRCODE = '22023';
  END IF;

  IF p_data::text ~ '"(__proto__|constructor|prototype)"\s*:' THEN
    RAISE EXCEPTION 'Unsafe key in workspace payload' USING ERRCODE = '22023';
  END IF;

  v_payload_bytes := octet_length(p_data::text);
  IF v_payload_bytes > 524288 THEN
    RAISE EXCEPTION 'Workspace category payload exceeds 512 KB limit' USING ERRCODE = '22023';
  END IF;

  SELECT COALESCE(SUM(octet_length(uws.data::text)), 0)
  INTO v_total_bytes
  FROM public.user_workspace_state uws
  WHERE uws.user_id = v_user_id
    AND NOT (uws.category = p_category AND uws.scope_key = v_scope);

  IF v_total_bytes + v_payload_bytes > 5242880 THEN
    RAISE EXCEPTION 'Total workspace state exceeds 5 MB limit' USING ERRCODE = '22023';
  END IF;

  SELECT *
  INTO v_existing
  FROM public.user_workspace_state uws
  WHERE uws.user_id = v_user_id
    AND uws.category = p_category
    AND uws.scope_key = v_scope
  FOR UPDATE;

  IF FOUND THEN
    IF p_mutation_id IS NOT NULL AND v_existing.last_mutation_id = p_mutation_id THEN
      RETURN QUERY
      SELECT v_existing.category, v_existing.scope_key, v_existing.data, v_existing.version, v_existing.schema_version, v_existing.updated_at, false;
      RETURN;
    END IF;

    IF p_expected_version IS NOT NULL AND v_existing.version <> p_expected_version THEN
      RETURN QUERY
      SELECT v_existing.category, v_existing.scope_key, v_existing.data, v_existing.version, v_existing.schema_version, v_existing.updated_at, true;
      RETURN;
    END IF;

    UPDATE public.user_workspace_state uws
    SET data = p_data,
        version = v_existing.version + 1,
        schema_version = COALESCE(p_schema_version, v_existing.schema_version),
        last_mutation_id = p_mutation_id,
        updated_at = now()
    WHERE uws.id = v_existing.id
    RETURNING uws.category, uws.scope_key, uws.data, uws.version, uws.schema_version, uws.updated_at, false
    INTO category, scope_key, data, version, schema_version, updated_at, conflict;

    RETURN NEXT;
    RETURN;
  END IF;

  INSERT INTO public.user_workspace_state (user_id, category, scope_key, data, version, schema_version, last_mutation_id)
  VALUES (v_user_id, p_category, v_scope, p_data, 1, COALESCE(p_schema_version, 1), p_mutation_id)
  RETURNING user_workspace_state.category, user_workspace_state.scope_key, user_workspace_state.data, user_workspace_state.version, user_workspace_state.schema_version, user_workspace_state.updated_at, false
  INTO category, scope_key, data, version, schema_version, updated_at, conflict;

  RETURN NEXT;
END;
$$;

DROP FUNCTION IF EXISTS public.list_workspace_state(text[]);

CREATE OR REPLACE FUNCTION public.list_workspace_state(
  p_categories text[] DEFAULT NULL
)
RETURNS TABLE (
  category text,
  scope_key text,
  data jsonb,
  version integer,
  schema_version integer,
  updated_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_cat text;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;

  IF p_categories IS NOT NULL THEN
    FOREACH v_cat IN ARRAY p_categories LOOP
      IF v_cat IS NULL OR v_cat NOT IN (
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
      ) THEN
        RAISE EXCEPTION 'Invalid workspace category: %', COALESCE(v_cat, '<null>') USING ERRCODE = '22023';
      END IF;
    END LOOP;
  END IF;

  RETURN QUERY
  SELECT uws.category, uws.scope_key, uws.data, uws.version, uws.schema_version, uws.updated_at
  FROM public.user_workspace_state uws
  WHERE uws.user_id = v_user_id
    AND (p_categories IS NULL OR uws.category = ANY(p_categories))
  ORDER BY uws.category, uws.scope_key;
END;
$$;

REVOKE ALL ON FUNCTION public.list_workspace_state(text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_workspace_state(text[]) TO authenticated;
