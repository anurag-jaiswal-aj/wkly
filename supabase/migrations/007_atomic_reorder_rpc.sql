-- ==============================================================================
-- Migration 007: Hardened Atomic Reorder RPC Function
-- File: supabase/migrations/007_atomic_reorder_rpc.sql
--
-- Introduces public.reorder_tasks(p_updates jsonb) for atomic, multi-task reordering
-- within columns and across calendar dates.
--
-- Key Security and Architecture Guarantees:
-- 1. SECURITY INVOKER: Runs with caller privileges and enforces Row-Level Security.
-- 2. Explicit Authentication: Validates auth.uid() IS NOT NULL (raises SQLSTATE 28000).
-- 3. Input Validation & Batch Ceiling:
--    - Enforces a hard ceiling of 100 tasks per batch (raises SQLSTATE 22023).
--    - Handles SQL NULL, JSON null, and empty array as clean NO-OP (immediate RETURN).
--    - Rejects non-array payloads and non-object elements (raises 22023).
--    - Validates each element has valid UUID id, ISO YYYY-MM-DD date, and non-negative order_index.
--    - Subtransaction-Free Validation: Fast-path vector validation eliminates per-element savepoint
--      SLRU thrashing in pg_subtrans.
-- 4. Case-Insensitive Duplicate ID Prevention: Rejects payloads with duplicate UUIDs (raises 22023).
-- 5. Sequential Deterministic Row Locking (Deadlock Risk Reduction & TOCTOU Protection):
--    - Sorts unique task IDs in strictly ascending UUID order.
--    - Locks each targeted row sequentially using FOR NO KEY UPDATE in a PL/pgSQL loop.
--    - Reduces deadlock risk between cooperating reorder calls by enforcing identical global lock acquisition order.
--    - Note: Deadlocks are not impossible; uncoordinated external queries can still create deadlock cycles.
--    - Validates row existence and tenant ownership (auth.uid() = user_id) during lock acquisition.
--    - Sets LOCAL lock_timeout = '2s' to fail fast with SQLSTATE 55P03 if lock contention occurs.
--    - FOR NO KEY UPDATE permits concurrent foreign key checks (FOR KEY SHARE) to proceed unblocked.
-- 6. Precise Column Modification:
--    - Updates ONLY date, order_index, and conditionally reminder_time.
--    - Preserves existing reminder_time when property is omitted from JSON object.
--    - Sets reminder_time to NULL when explicit JSON null is provided.
--    - Preserves title, description, completed, recurrence, recurrence_parent_id, priority, etc.
-- 7. All-or-Nothing Atomicity:
--    - Executes within a single transaction; failure rolls back all updates completely.
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.reorder_tasks(p_updates jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid;
  v_total_items integer;
  v_duplicate_id text;
  v_lock_id uuid;
  v_updated_rows integer;
  v_elem jsonb;
  v_diag_sqlstate text;
BEGIN
  -- 1. Concurrency Guard: Fast Lock Timeout (SQLSTATE 55P03 on lock contention)
  -- Applies only to the current transaction. Fails fast instead of hanging indefinitely.
  SET LOCAL lock_timeout = '2s';

  -- 2. Authentication Check (SQLSTATE 28000: invalid_authorization_specification)
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'User must be authenticated to reorder tasks'
      USING ERRCODE = '28000';
  END IF;

  -- 3. Clean NO-OP Check for SQL NULL or JSON null payload
  IF p_updates IS NULL OR p_updates = 'null'::jsonb THEN
    RETURN;
  END IF;

  -- 4. Structure Check: Payload must be a JSON array
  IF jsonb_typeof(p_updates) <> 'array' THEN
    RAISE EXCEPTION 'Payload must be a JSON array, got: %', jsonb_typeof(p_updates)
      USING ERRCODE = '22023';
  END IF;

  -- 5. Clean NO-OP Check for empty array
  v_total_items := jsonb_array_length(p_updates);
  IF v_total_items = 0 THEN
    RETURN;
  END IF;

  -- 6. Batch Ceiling Enforcement (P1: Resource Exhaustion Guard)
  IF v_total_items > 100 THEN
    RAISE EXCEPTION 'Payload exceeds maximum limit of 100 tasks, got: %', v_total_items
      USING ERRCODE = '22023';
  END IF;

  -- 7. Syntactic Element Validation (Pure string & regex checks without subtransactions)
  FOR v_elem IN SELECT * FROM jsonb_array_elements(p_updates)
  LOOP
    -- 7a. Element must be a JSON object
    IF jsonb_typeof(v_elem) <> 'object' THEN
      RAISE EXCEPTION 'Array element must be a JSON object, got: %', jsonb_typeof(v_elem)
        USING ERRCODE = '22023';
    END IF;

    -- 7b. Validate 'id' (required UUID string)
    IF NOT (v_elem ? 'id') OR v_elem->>'id' IS NULL THEN
      RAISE EXCEPTION 'Missing required field: id'
        USING ERRCODE = '22023';
    END IF;

    IF jsonb_typeof(v_elem->'id') <> 'string' THEN
      RAISE EXCEPTION 'Task id must be a string'
        USING ERRCODE = '22023';
    END IF;

    IF (v_elem->>'id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
      RAISE EXCEPTION 'Invalid UUID format for id: %', v_elem->>'id'
        USING ERRCODE = '22023';
    END IF;

    -- 7c. Validate 'date' (required ISO date format YYYY-MM-DD)
    IF NOT (v_elem ? 'date') OR v_elem->>'date' IS NULL THEN
      RAISE EXCEPTION 'Missing required field: date'
        USING ERRCODE = '22023';
    END IF;

    IF jsonb_typeof(v_elem->'date') <> 'string' THEN
      RAISE EXCEPTION 'date must be an ISO date string (YYYY-MM-DD)'
        USING ERRCODE = '22023';
    END IF;

    IF (v_elem->>'date') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN
      RAISE EXCEPTION 'Invalid date format: %. Expected YYYY-MM-DD', v_elem->>'date'
        USING ERRCODE = '22007';
    END IF;

    -- 7d. Validate 'order_index' (required non-negative integer)
    IF NOT (v_elem ? 'order_index') OR v_elem->>'order_index' IS NULL THEN
      RAISE EXCEPTION 'Missing required field: order_index'
        USING ERRCODE = '22023';
    END IF;

    IF jsonb_typeof(v_elem->'order_index') NOT IN ('number', 'string') THEN
      RAISE EXCEPTION 'order_index must be an integer'
        USING ERRCODE = '22023';
    END IF;

    IF (v_elem->>'order_index') !~ '^[0-9]+$' THEN
      RAISE EXCEPTION 'Invalid order_index: %. Expected non-negative integer', v_elem->>'order_index'
        USING ERRCODE = '22023';
    END IF;

    -- 7e. Validate 'reminder_time' (optional: omitted, explicit null, or ISO string with timezone)
    IF v_elem ? 'reminder_time' THEN
      IF jsonb_typeof(v_elem->'reminder_time') NOT IN ('string', 'null') THEN
        RAISE EXCEPTION 'reminder_time must be an ISO timestamptz string or null, got: %', jsonb_typeof(v_elem->'reminder_time')
          USING ERRCODE = '22023';
      END IF;

      IF jsonb_typeof(v_elem->'reminder_time') = 'string' THEN
        IF trim(v_elem->>'reminder_time') = '' THEN
          RAISE EXCEPTION 'reminder_time cannot be an empty string; use null or valid ISO timestamptz'
            USING ERRCODE = '22007';
        END IF;

        -- Require explicit ISO-8601 format with timezone designator (Z or +/-HH[:MM])
        -- Rejects bare time values (e.g. "14:00") and datetime values without timezone (e.g. "2026-11-10T14:00:00")
        IF (v_elem->>'reminder_time') !~* '^[0-9]{4}-[0-9]{2}-[0-9]{2}[Tt][0-9]{2}:[0-9]{2}(:[0-9]{2}(\.[0-9]+)?)?(Z|[+-][0-9]{2}(:?[0-9]{2})?)$' THEN
          RAISE EXCEPTION 'Invalid reminder_time format: %. Must be an ISO-8601 timestamp with explicit timezone designator (Z or +/-HH:MM)', v_elem->>'reminder_time'
            USING ERRCODE = '22007';
        END IF;
      END IF;
    END IF;
  END LOOP;

  -- 8. Vectorized Semantic Validation (O(1) Savepoints total for entire batch)
  -- 8a. Calendar date validity check
  BEGIN
    PERFORM (elem->>'date')::date
    FROM jsonb_array_elements(p_updates) AS elem;
  EXCEPTION WHEN datetime_field_overflow OR invalid_datetime_format THEN
    FOR v_elem IN SELECT * FROM jsonb_array_elements(p_updates) LOOP
      BEGIN
        PERFORM (v_elem->>'date')::date;
      EXCEPTION WHEN OTHERS THEN
        GET STACKED DIAGNOSTICS v_diag_sqlstate = RETURNED_SQLSTATE;
        RAISE EXCEPTION 'Invalid calendar date: %', v_elem->>'date'
          USING ERRCODE = v_diag_sqlstate;
      END;
    END LOOP;
  END;

  -- 8b. Integer overflow check for order_index
  BEGIN
    PERFORM (elem->>'order_index')::integer
    FROM jsonb_array_elements(p_updates) AS elem;
  EXCEPTION WHEN numeric_value_out_of_range THEN
    FOR v_elem IN SELECT * FROM jsonb_array_elements(p_updates) LOOP
      BEGIN
        PERFORM (v_elem->>'order_index')::integer;
      EXCEPTION WHEN OTHERS THEN
        RAISE EXCEPTION 'order_index out of integer range: %', v_elem->>'order_index'
          USING ERRCODE = '22003';
      END;
    END LOOP;
  END;

  -- 8c. Timestamptz validity check for reminder_time (detects impossible dates, invalid hours/minutes/offsets)
  BEGIN
    PERFORM (elem->>'reminder_time')::timestamptz
    FROM jsonb_array_elements(p_updates) AS elem
    WHERE (elem ? 'reminder_time') AND (elem->>'reminder_time' IS NOT NULL);
  EXCEPTION WHEN datetime_field_overflow OR invalid_datetime_format THEN
    FOR v_elem IN SELECT * FROM jsonb_array_elements(p_updates) LOOP
      IF (v_elem ? 'reminder_time') AND (v_elem->>'reminder_time' IS NOT NULL) THEN
        BEGIN
          PERFORM (v_elem->>'reminder_time')::timestamptz;
        EXCEPTION WHEN OTHERS THEN
          GET STACKED DIAGNOSTICS v_diag_sqlstate = RETURNED_SQLSTATE;
          RAISE EXCEPTION 'Invalid timestamptz for reminder_time "%": %', v_elem->>'reminder_time', SQLERRM
            USING ERRCODE = v_diag_sqlstate;
        END;
      END IF;
    END LOOP;
  END;

  -- 9. Duplicate Task ID Prevention (Case-insensitive UUID matching)
  SELECT lower(elem->>'id')
  INTO v_duplicate_id
  FROM jsonb_array_elements(p_updates) AS elem
  GROUP BY lower(elem->>'id')
  HAVING count(*) > 1
  LIMIT 1;

  IF v_duplicate_id IS NOT NULL THEN
    RAISE EXCEPTION 'Duplicate task ID detected in reorder payload: %', v_duplicate_id
      USING ERRCODE = '22023';
  END IF;

  -- 10. Sequential Deterministic Row Locking (P0 Concurrency Hardening)
  -- Strategy: To prevent deadlock cycles (SQLSTATE 40P01) between cooperating concurrent reorder_tasks
  -- calls, all target rows are locked in identical, deterministic ascending UUID order.
  -- Unique task IDs are sorted in ascending UUID order and an individual FOR NO KEY UPDATE lock
  -- is acquired on each row sequentially via a PL/pgSQL loop.
  --
  -- Why this reduces deadlock risk between cooperating calls:
  -- All cooperating reorder_tasks transactions request row locks in the same global linear sequence (T1 < T2 < ... < Tn).
  -- This guarantees an acyclic wait graph between concurrent reorder_tasks calls.
  --
  -- Why FOR NO KEY UPDATE?
  -- reorder_tasks modifies date, order_index, and reminder_time, which are not key columns.
  -- Unlike FOR UPDATE, FOR NO KEY UPDATE does not block concurrent foreign key checks
  -- (which acquire FOR KEY SHARE locks, e.g. from subtask or recurrence inserts).
  --
  -- Why PL/pgSQL loop instead of multi-row SELECT ... ORDER BY ... FOR UPDATE?
  -- In PostgreSQL, if the query planner chooses a Bitmap Heap Scan, tuples are locked
  -- in physical disk block (TID) order before the ORDER BY sort is applied. A loop over
  -- sorted IDs forces single-row primary-key index lookups in strictly ascending UUID order.
  --
  -- Concurrency Limitations (Deadlocks are NOT impossible):
  -- 1. Sequential ordering eliminates deadlocks ONLY between cooperating transactions that acquire locks
  --    in ascending UUID order.
  -- 2. If an unrelated or uncoordinated transaction (e.g. ad-hoc migration, bulk update, or background job)
  --    locks multiple tasks in non-UUID order or locks across multiple tables, a cross-transaction
  --    deadlock cycle (SQLSTATE 40P01) can still occur.
  -- 3. What the 2-second lock_timeout guarantees:
  --    SET LOCAL lock_timeout = '2s' does not prevent deadlocks or serialization failures. Instead,
  --    it guarantees that any blocked transaction aborts cleanly with SQLSTATE 55P03 (lock_not_available)
  --    after 2000ms instead of hanging database worker connections or pooling infrastructure indefinitely.
  -- 4. Unverified concurrency scenarios:
  --    Multi-session high-throughput concurrent reorders against distributed read replicas, or under
  --    concurrent DDL (table-level locks), have not been validated against a live database cluster.
  FOR v_lock_id IN
    SELECT DISTINCT (elem->>'id')::uuid
    FROM jsonb_array_elements(p_updates) AS elem
    ORDER BY 1 ASC
  LOOP
    PERFORM 1
    FROM public.tasks
    WHERE id = v_lock_id
      AND user_id = v_user_id
    FOR NO KEY UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'One or more tasks not found or not owned by authenticated user'
        USING ERRCODE = '42501';
    END IF;
  END LOOP;

  -- 11. Atomic Batch Update
  -- Updates ONLY date, order_index, and conditionally reminder_time.
  -- Preserves title, description, completed, recurrence, recurrence_parent_id,
  -- priority, reminder_enabled, created_at, and user_id.
  UPDATE public.tasks AS t
  SET
    date = u.new_date,
    order_index = u.new_order_index,
    reminder_time = CASE
      WHEN u.has_reminder_time THEN u.new_reminder_time
      ELSE t.reminder_time
    END
  FROM (
    SELECT
      (elem->>'id')::uuid AS task_id,
      (elem->>'date')::date AS new_date,
      (elem->>'order_index')::integer AS new_order_index,
      (elem ? 'reminder_time') AS has_reminder_time,
      CASE
        WHEN (elem ? 'reminder_time') AND (elem->>'reminder_time' IS NOT NULL)
          THEN (elem->>'reminder_time')::timestamptz
        ELSE NULL
      END AS new_reminder_time
    FROM jsonb_array_elements(p_updates) AS elem
  ) AS u
  WHERE t.id = u.task_id
    AND t.user_id = v_user_id;

  -- 12. Verification: Ensure all targeted rows were updated
  GET DIAGNOSTICS v_updated_rows = ROW_COUNT;
  IF v_updated_rows <> v_total_items THEN
    RAISE EXCEPTION 'Failed to update all tasks: expected %, updated %', v_total_items, v_updated_rows
      USING ERRCODE = '40001';
  END IF;

END;
$$;

-- Permissions configuration
-- Revoke all privileges from public and anon roles
REVOKE ALL ON FUNCTION public.reorder_tasks(jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.reorder_tasks(jsonb) FROM anon;

-- Grant execution to authenticated users
GRANT EXECUTE ON FUNCTION public.reorder_tasks(jsonb) TO authenticated;

-- ==============================================================================
-- ROLLBACK INSTRUCTIONS (Reference Only — Do NOT execute automatically):
--
-- DROP FUNCTION IF EXISTS public.reorder_tasks(jsonb);
-- ==============================================================================
