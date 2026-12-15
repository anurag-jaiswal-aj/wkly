-- Migration 021: Publish public.tags to supabase_realtime and sync tasks.version in tag-association RPCs

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = 'tags'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.tags;
    END IF;
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.add_tag_to_task(
  p_task_id UUID,
  p_tag_id UUID
) RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id UUID := auth.uid();
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '28000';
  END IF;

  PERFORM 1 FROM public.tasks
  WHERE id = p_task_id AND user_id = v_user_id
  FOR NO KEY UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Task not found' USING ERRCODE = 'PT404';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.tags WHERE id = p_tag_id AND user_id = v_user_id) THEN
    RAISE EXCEPTION 'Tag not found' USING ERRCODE = 'PT404';
  END IF;

  INSERT INTO public.task_tags (task_id, tag_id)
  VALUES (p_task_id, p_tag_id)
  ON CONFLICT DO NOTHING;

  IF FOUND THEN
    UPDATE public.tasks
    SET version = version + 1
    WHERE id = p_task_id AND user_id = v_user_id;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.remove_tag_from_task(
  p_task_id UUID,
  p_tag_id UUID
) RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id UUID := auth.uid();
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '28000';
  END IF;

  PERFORM 1 FROM public.tasks
  WHERE id = p_task_id AND user_id = v_user_id
  FOR NO KEY UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Task not found' USING ERRCODE = 'PT404';
  END IF;

  DELETE FROM public.task_tags
  WHERE task_id = p_task_id AND tag_id = p_tag_id;

  IF FOUND THEN
    UPDATE public.tasks
    SET version = version + 1
    WHERE id = p_task_id AND user_id = v_user_id;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.add_tag_to_task(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.add_tag_to_task(UUID, UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.remove_tag_from_task(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.remove_tag_from_task(UUID, UUID) TO authenticated;
