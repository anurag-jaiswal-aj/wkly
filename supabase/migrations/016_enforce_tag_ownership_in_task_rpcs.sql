-- Forward-only migration: enforce same-owner invariant on public.task_tags
-- Prevents cross-tenant tag_id attachment via SECURITY DEFINER RPCs (create_task / update_task).

CREATE OR REPLACE FUNCTION public.enforce_task_tag_same_owner()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_task_owner UUID;
  v_tag_owner UUID;
BEGIN
  SELECT user_id INTO v_task_owner FROM public.tasks WHERE id = NEW.task_id;
  SELECT user_id INTO v_tag_owner FROM public.tags WHERE id = NEW.tag_id;

  IF v_task_owner IS NULL OR v_tag_owner IS NULL OR v_task_owner <> v_tag_owner THEN
    RAISE EXCEPTION 'Cross-tenant tag attachment rejected' USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_task_tag_same_owner ON public.task_tags;
CREATE TRIGGER trg_enforce_task_tag_same_owner
  BEFORE INSERT OR UPDATE ON public.task_tags
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_task_tag_same_owner();
