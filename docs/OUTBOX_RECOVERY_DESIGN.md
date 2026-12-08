# Outbox Recovery & Total-Purge Detection Design

## Why a `SECURITY DEFINER` RPC Is Required
- `public.user_event_counters` has RLS enabled with 0 policies and `SELECT` revoked from `authenticated` (`012_revoke_user_event_counters_select.sql`).
- `purge_expired_user_events` (`009_user_events_outbox.sql`) deletes `user_events` rows older than 7 days while preserving `user_event_counters.last_seq`.
- Consequently, an authenticated client with `lastSeq = 100` querying `SELECT * FROM user_events WHERE seq > 100` cannot distinguish:
  1. **No new events** (`last_seq === 100`, `events = []`), from
  2. **Total purge gap** (`last_seq === 150`, `101..150` all purged, `events = []`).

## Proposed RPC Signature & Security Contract
```sql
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

  SELECT COALESCE(last_seq, 0)
    INTO v_last_seq
    FROM public.user_event_counters
   WHERE user_id = v_user_id;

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
         AND seq > GREATEST(COALESCE(p_after_seq, 0), 0)
       ORDER BY seq ASC
       LIMIT v_limit
    ) e;

  v_needs_resync := (
    COALESCE(p_after_seq, 0) <= 0
    OR (v_last_seq > p_after_seq AND v_count = 0)
    OR (v_first_seq IS NOT NULL AND v_first_seq > p_after_seq + 1)
    OR (v_count = v_limit AND v_last_seq > (p_after_seq + v_count))
  );

  RETURN jsonb_build_object(
    'current_last_seq', COALESCE(v_last_seq, 0),
    'min_seq', v_min_seq,
    'needs_snapshot_resync', v_needs_resync,
    'events', v_events
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_outbox_sync_state(BIGINT, INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_outbox_sync_state(BIGINT, INT) TO authenticated;
```

## Key Invariants
1. **Caller identity:** Derived strictly from `auth.uid()`; never accepts a caller-supplied `user_id`.
2. **Total-purge detection:** `v_last_seq > p_after_seq AND v_count = 0` triggers `needs_snapshot_resync = true`.
3. **Retention-gap & truncation detection:** `v_first_seq > p_after_seq + 1` or hitting `v_limit` triggers `needs_snapshot_resync = true`.
4. **Missing counter row:** `COALESCE(v_last_seq, 0)` returns `0` safely without failing.
5. **Hosted status:** Not deployed to hosted Supabase; requires explicit authorization before applying.
