-- Migration 009: Tenant-Isolated User Event Outbox
-- Implements user_event_counters, user_events, MVCC cascade-suppressed triggers, and 7-day retention.

CREATE TABLE IF NOT EXISTS public.user_event_counters (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  last_seq BIGINT NOT NULL DEFAULT 0 CHECK (last_seq >= 0)
);

ALTER TABLE public.user_event_counters ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.user_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  seq BIGINT NOT NULL,
  event_type TEXT NOT NULL,
  entity_type TEXT NOT NULL CHECK (entity_type IN ('task', 'subtask')),
  entity_id UUID NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, seq)
);

CREATE INDEX IF NOT EXISTS idx_user_events_created_at
  ON public.user_events(created_at);

ALTER TABLE public.user_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view their own events" ON public.user_events;
CREATE POLICY "Users can view their own events"
  ON public.user_events FOR SELECT
  USING (auth.uid() = user_id);

-- Add user_events to supabase_realtime publication if not already present
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'user_events'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.user_events;
    END IF;
  END IF;
END $$;

-- Per-tenant sequence allocation + outbox insertion helper
CREATE OR REPLACE FUNCTION public.emit_user_event(
  p_user_id UUID,
  p_event_type TEXT,
  p_entity_type TEXT,
  p_entity_id UUID,
  p_metadata JSONB DEFAULT '{}'::jsonb
) RETURNS BIGINT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_seq BIGINT;
BEGIN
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

-- Trigger function for public.tasks (uses MVCC parent-existence check for recurrence cascade suppression)
CREATE OR REPLACE FUNCTION public.trg_tasks_outbox()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM public.emit_user_event(NEW.user_id, 'task.inserted', 'task', NEW.id, jsonb_build_object('version', NEW.version));
    RETURN NEW;
  ELSIF TG_OP = 'UPDATE' THEN
    PERFORM public.emit_user_event(NEW.user_id, 'task.updated', 'task', NEW.id, jsonb_build_object('version', NEW.version));
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    -- Suppress redundant child cascade delete when recurrence parent was deleted in same tx
    IF OLD.recurrence_parent_id IS NULL OR EXISTS (SELECT 1 FROM public.tasks WHERE id = OLD.recurrence_parent_id) THEN
      PERFORM public.emit_user_event(OLD.user_id, 'task.deleted', 'task', OLD.id, '{}'::jsonb);
    END IF;
    RETURN OLD;
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_tasks_outbox ON public.tasks;
CREATE TRIGGER trg_tasks_outbox
  AFTER INSERT OR UPDATE OR DELETE ON public.tasks
  FOR EACH ROW EXECUTE FUNCTION public.trg_tasks_outbox();

-- Trigger function for public.subtasks (uses MVCC parent-existence check for cascade suppression)
CREATE OR REPLACE FUNCTION public.trg_subtasks_outbox()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM public.emit_user_event(NEW.user_id, 'subtask.inserted', 'subtask', NEW.id, jsonb_build_object('task_id', NEW.task_id, 'version', NEW.version));
    RETURN NEW;
  ELSIF TG_OP = 'UPDATE' THEN
    PERFORM public.emit_user_event(NEW.user_id, 'subtask.updated', 'subtask', NEW.id, jsonb_build_object('task_id', NEW.task_id, 'version', NEW.version));
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    IF EXISTS (SELECT 1 FROM public.tasks WHERE id = OLD.task_id) THEN
      PERFORM public.emit_user_event(OLD.user_id, 'subtask.deleted', 'subtask', OLD.id, jsonb_build_object('task_id', OLD.task_id));
    END IF;
    RETURN OLD;
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_subtasks_outbox ON public.subtasks;
CREATE TRIGGER trg_subtasks_outbox
  AFTER INSERT OR UPDATE OR DELETE ON public.subtasks
  FOR EACH ROW EXECUTE FUNCTION public.trg_subtasks_outbox();

-- 7-day retention purge function (validates interval, uses clock_timestamp() after lock)
CREATE OR REPLACE FUNCTION public.purge_expired_user_events(
  p_retention INTERVAL DEFAULT interval '7 days'
) RETURNS BIGINT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_cutoff TIMESTAMPTZ;
  v_deleted BIGINT;
BEGIN
  IF p_retention IS NULL OR p_retention <= interval '0' OR p_retention > interval '365 days' THEN
    RAISE EXCEPTION 'Invalid retention interval' USING ERRCODE = '22023';
  END IF;

  LOCK TABLE public.user_events IN SHARE ROW EXCLUSIVE MODE;
  v_cutoff := clock_timestamp() - p_retention;

  DELETE FROM public.user_events
  WHERE created_at < v_cutoff;

  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN v_deleted;
END;
$$;

REVOKE ALL ON FUNCTION public.emit_user_event(UUID, TEXT, TEXT, UUID, JSONB) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.purge_expired_user_events(INTERVAL) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.purge_expired_user_events(INTERVAL) TO service_role;
