-- M99: Reject empty or whitespace-only tag names in create_tag and update_tag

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
  v_trimmed_name TEXT := btrim(p_name);
  v_tag public.tags;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '28000';
  END IF;

  IF v_trimmed_name IS NULL OR v_trimmed_name = '' THEN
    RAISE EXCEPTION 'Tag name cannot be empty' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.tags (user_id, name, color)
  VALUES (v_user_id, v_trimmed_name, p_color)
  RETURNING * INTO v_tag;

  RETURN v_tag;
END;
$$;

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
  v_trimmed_name TEXT := CASE WHEN p_name IS NULL THEN NULL ELSE btrim(p_name) END;
  v_tag public.tags;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '28000';
  END IF;

  IF v_trimmed_name IS NOT NULL AND v_trimmed_name = '' THEN
    RAISE EXCEPTION 'Tag name cannot be empty' USING ERRCODE = '22023';
  END IF;

  UPDATE public.tags
  SET
    name = COALESCE(v_trimmed_name, name),
    color = COALESCE(p_color, color)
  WHERE id = p_id AND user_id = v_user_id
  RETURNING * INTO v_tag;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Tag not found' USING ERRCODE = 'PT404';
  END IF;

  RETURN v_tag;
END;
$$;

REVOKE ALL ON FUNCTION public.create_tag(TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_tag(TEXT, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.update_tag(UUID, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_tag(UUID, TEXT, TEXT) TO authenticated;
