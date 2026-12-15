-- Migration 008: Subtask Ownership and Versioning
-- Adds user_id ownership + composite FK to subtasks, and OCC version columns to tasks & subtasks.

-- 1. Add user_id to public.subtasks and backfill from parent public.tasks
ALTER TABLE public.subtasks
  ADD COLUMN IF NOT EXISTS user_id UUID;

UPDATE public.subtasks s
SET user_id = t.user_id
FROM public.tasks t
WHERE s.task_id = t.id
  AND s.user_id IS NULL;

ALTER TABLE public.subtasks
  ALTER COLUMN user_id SET NOT NULL;

-- 2. Composite ownership FK (user_id, task_id) -> public.tasks(user_id, id) ON DELETE CASCADE
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'fk_subtasks_task_tenant'
  ) THEN
    ALTER TABLE public.subtasks
      ADD CONSTRAINT fk_subtasks_task_tenant
      FOREIGN KEY (user_id, task_id)
      REFERENCES public.tasks(user_id, id)
      ON DELETE CASCADE;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_subtasks_user_id_task_id
  ON public.subtasks(user_id, task_id);

-- 3. Add OCC version columns to public.tasks and public.subtasks
ALTER TABLE public.tasks
  ADD COLUMN IF NOT EXISTS version BIGINT NOT NULL DEFAULT 1;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_tasks_version_positive'
  ) THEN
    ALTER TABLE public.tasks
      ADD CONSTRAINT chk_tasks_version_positive CHECK (version >= 1);
  END IF;
END $$;

ALTER TABLE public.subtasks
  ADD COLUMN IF NOT EXISTS version BIGINT NOT NULL DEFAULT 1;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_subtasks_version_positive'
  ) THEN
    ALTER TABLE public.subtasks
      ADD CONSTRAINT chk_subtasks_version_positive CHECK (version >= 1);
  END IF;
END $$;
