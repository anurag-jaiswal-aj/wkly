-- Milestone 8B: Prevent outbox trigger FK violation (23503) during auth.users cascade delete.
-- When a user is deleted from auth.users, ON DELETE CASCADE deletes public.tasks/subtasks,
-- firing trg_tasks_outbox / trg_subtasks_outbox -> emit_user_event().
-- If the auth.users row no longer exists, skip inserting into user_event_counters / user_events.

CREATE OR REPLACE FUNCTION public.emit_user_event(
  p_user_id UUID,
  p_event_type TEXT,
  p_entity_type TEXT,
  p_entity_id UUID,
  p_metadata JSONB DEFAULT '{}'::jsonb
)
RETURNS BIGINT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_seq BIGINT;
BEGIN
  IF p_user_id IS NULL THEN
    RETURN 0;
  END IF;

  -- Skip outbox emission if the user row is being deleted (cascade delete)
  IF NOT EXISTS (SELECT 1 FROM auth.users WHERE id = p_user_id) THEN
    RETURN 0;
  END IF;

  INSERT INTO public.user_event_counters (user_id, last_seq)
  VALUES (p_user_id, 1)
  ON CONFLICT (user_id) DO UPDATE
    SET last_seq = public.user_event_counters.last_seq + 1
  RETURNING last_seq INTO v_seq;

  INSERT INTO public.user_events (user_id, seq, event_type, entity_type, entity_id, metadata)
  VALUES (p_user_id, v_seq, p_event_type, p_entity_type, p_entity_id, COALESCE(p_metadata, '{}'::jsonb));

  RETURN v_seq;
END;
$$;
