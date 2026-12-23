-- M218.2: Secure read RPC list_workspace_state + tombstone resurrection guard in upsert_workspace_state.

CREATE OR REPLACE FUNCTION public.list_workspace_state(
  p_categories TEXT[] DEFAULT NULL
) RETURNS TABLE (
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
        'habits_routines_defs', 'saved_views', 'daily_plans', 'daily_capacities'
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

REVOKE ALL ON FUNCTION public.list_workspace_state(TEXT[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_workspace_state(TEXT[]) TO authenticated;
