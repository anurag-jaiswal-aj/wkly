-- Migration 020: Fix get_outbox_sync_state NULL v_last_seq on missing counter rows & cursor normalization

CREATE OR REPLACE FUNCTION public.get_outbox_sync_state(
  p_after_seq BIGINT DEFAULT 0,
  p_limit INT DEFAULT 200
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_after_seq BIGINT := GREATEST(COALESCE(p_after_seq, 0), 0);
  v_last_seq BIGINT := 0;
  v_min_seq BIGINT := NULL;
  v_limit INT := LEAST(GREATEST(COALESCE(p_limit, 200), 1), 500);
  v_events JSONB := '[]'::jsonb;
  v_first_seq BIGINT := NULL;
  v_count INT := 0;
  v_needs_resync BOOLEAN := FALSE;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '28000';
  END IF;

  SELECT last_seq
    INTO v_last_seq
    FROM public.user_event_counters
   WHERE user_id = v_user_id;

  v_last_seq := COALESCE(v_last_seq, 0);

  SELECT MIN(seq)
    INTO v_min_seq
    FROM public.user_events
   WHERE user_id = v_user_id;

  SELECT COALESCE(jsonb_agg(e ORDER BY e.seq ASC), '[]'::jsonb),
         MIN(e.seq),
         COUNT(*)
    INTO v_events, v_first_seq, v_count
    FROM (
      SELECT id, seq, event_type, entity_type, entity_id, metadata, created_at
        FROM public.user_events
       WHERE user_id = v_user_id
         AND seq > v_after_seq
       ORDER BY seq ASC
       LIMIT v_limit
    ) e;

  v_needs_resync := (
    v_after_seq <= 0
    OR v_after_seq > v_last_seq
    OR (v_last_seq > v_after_seq AND v_count = 0)
    OR (v_first_seq IS NOT NULL AND v_first_seq > v_after_seq + 1)
    OR (v_count = v_limit AND v_last_seq > (v_after_seq + v_count))
  );

  RETURN jsonb_build_object(
    'current_last_seq', v_last_seq,
    'min_seq', v_min_seq,
    'needs_snapshot_resync', v_needs_resync,
    'events', v_events
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_outbox_sync_state(BIGINT, INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_outbox_sync_state(BIGINT, INT) TO authenticated;
