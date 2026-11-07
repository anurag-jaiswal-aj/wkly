-- ==============================================================================
-- Migration 006: Recurrence Tenant Isolation and Realtime Subtasks Publication
-- 
-- 1. Enforces strict multi-tenant isolation on recurrence_parent_id by:
--    a. Adding a composite UNIQUE constraint on tasks(user_id, id).
--    b. Sanitizing any pre-existing cross-tenant or orphaned recurrence references.
--    c. Replacing the un-scoped tasks_recurrence_parent_id_fkey foreign key with a
--       tenant-scoped composite foreign key (user_id, recurrence_parent_id) -> tasks(user_id, id).
--    d. Hardening tasks INSERT and UPDATE RLS policies with explicit recurrence parent checks.
-- 2. Adds public.subtasks to the supabase_realtime publication to enable multi-device checklist syncing.
-- ==============================================================================

-- 1. Add composite UNIQUE constraint on (user_id, id) to enable composite foreign key target
ALTER TABLE public.tasks
  ADD CONSTRAINT uq_tasks_user_id_id UNIQUE (user_id, id);

-- 2. Data Cleanup: Set recurrence_parent_id to NULL on any existing tasks where the parent
-- does not belong to the same user or does not exist
UPDATE public.tasks child
SET recurrence_parent_id = NULL
WHERE recurrence_parent_id IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM public.tasks parent
    WHERE parent.id = child.recurrence_parent_id
      AND parent.user_id = child.user_id
  );

-- 3. Drop legacy un-scoped single-column foreign key
ALTER TABLE public.tasks
  DROP CONSTRAINT IF EXISTS tasks_recurrence_parent_id_fkey;

-- 4. Add tenant-scoped composite foreign key
-- Enforces that recurrence_parent_id must belong to the exact same user_id.
-- Under standard SQL MATCH SIMPLE (default), if recurrence_parent_id IS NULL, the check succeeds.
ALTER TABLE public.tasks
  ADD CONSTRAINT fk_tasks_recurrence_parent_tenant
  FOREIGN KEY (user_id, recurrence_parent_id)
  REFERENCES public.tasks(user_id, id)
  ON DELETE CASCADE;

-- 5. Harden tasks Row-Level Security policies with explicit recurrence parent ownership validation
DROP POLICY IF EXISTS "Users can create their own tasks" ON public.tasks;
CREATE POLICY "Users can create their own tasks"
  ON public.tasks FOR INSERT
  WITH CHECK (
    auth.uid() = user_id
    AND (
      recurrence_parent_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.tasks parent
        WHERE parent.id = recurrence_parent_id
          AND parent.user_id = auth.uid()
      )
    )
  );

DROP POLICY IF EXISTS "Users can update their own tasks" ON public.tasks;
CREATE POLICY "Users can update their own tasks"
  ON public.tasks FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (
    auth.uid() = user_id
    AND (
      recurrence_parent_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.tasks parent
        WHERE parent.id = recurrence_parent_id
          AND parent.user_id = auth.uid()
      )
    )
  );

-- 6. Add public.subtasks to supabase_realtime publication for cross-client subtask synchronization
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime'
  ) THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = 'subtasks'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.subtasks;
    END IF;
  END IF;
END $$;

-- ==============================================================================
-- ROLLBACK INSTRUCTIONS (Reference Only — Do NOT execute automatically):
--
-- ALTER PUBLICATION supabase_realtime DROP TABLE IF EXISTS public.subtasks;
--
-- DROP POLICY IF EXISTS "Users can create their own tasks" ON public.tasks;
-- CREATE POLICY "Users can create their own tasks"
--   ON public.tasks FOR INSERT
--   WITH CHECK (auth.uid() = user_id);
--
-- DROP POLICY IF EXISTS "Users can update their own tasks" ON public.tasks;
-- CREATE POLICY "Users can update their own tasks"
--   ON public.tasks FOR UPDATE
--   USING (auth.uid() = user_id)
--   WITH CHECK (auth.uid() = user_id);
--
-- ALTER TABLE public.tasks DROP CONSTRAINT IF EXISTS fk_tasks_recurrence_parent_tenant;
-- ALTER TABLE public.tasks ADD CONSTRAINT tasks_recurrence_parent_id_fkey
--   FOREIGN KEY (recurrence_parent_id) REFERENCES public.tasks(id) ON DELETE CASCADE;
-- ALTER TABLE public.tasks DROP CONSTRAINT IF EXISTS uq_tasks_user_id_id;
-- ==============================================================================
