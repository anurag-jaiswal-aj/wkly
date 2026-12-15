-- M99: Verify create_tag and update_tag reject empty/whitespace-only names
BEGIN;

DO $$
DECLARE
  v_user_id UUID := gen_random_uuid();
  v_tag public.tags;
  v_err TEXT;
BEGIN
  INSERT INTO auth.users (id, email)
  VALUES (v_user_id, 'm99-tag-test@example.com');

  PERFORM set_config('request.jwt.claim.sub', v_user_id::TEXT, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);

  -- 1. create_tag rejects whitespace-only name
  BEGIN
    PERFORM public.create_tag('   ', '#111111');
    RAISE EXCEPTION 'Expected create_tag to reject whitespace-only name';
  EXCEPTION WHEN SQLSTATE '22023' THEN
    NULL;
  END;

  -- 2. create_tag trims valid name
  v_tag := public.create_tag('  Work  ', '#111111');
  IF v_tag.name <> 'Work' THEN
    RAISE EXCEPTION 'Expected trimmed tag name Work, got %', v_tag.name;
  END IF;

  -- 3. update_tag rejects whitespace-only name
  BEGIN
    PERFORM public.update_tag(v_tag.id, '   ', NULL);
    RAISE EXCEPTION 'Expected update_tag to reject whitespace-only name';
  EXCEPTION WHEN SQLSTATE '22023' THEN
    NULL;
  END;

  -- 4. update_tag allows NULL p_name (color-only update)
  v_tag := public.update_tag(v_tag.id, NULL, '#222222');
  IF v_tag.name <> 'Work' OR v_tag.color <> '#222222' THEN
    RAISE EXCEPTION 'Expected color-only update to preserve name Work and update color';
  END IF;
END;
$$;

ROLLBACK;
