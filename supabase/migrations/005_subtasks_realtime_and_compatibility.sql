-- Migration 005: Subtasks columns, Realtime security, and schema compatibility
-- Fixes missing subtasks columns, timestamp defaults, tags default ownership, and cleans redundant indexes.

-- 1. Add missing order_index and created_at columns to subtasks
ALTER TABLE public.subtasks
  ADD COLUMN IF NOT EXISTS order_index INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL;

-- Standardize tasks.created_at default to idiomatic now() (replaces timezone() cast anti-pattern)
ALTER TABLE public.tasks
  ALTER COLUMN created_at SET DEFAULT now();

-- Create index on subtasks(task_id, order_index) for ordered checklist retrieval
CREATE INDEX IF NOT EXISTS idx_subtasks_task_id_order ON public.subtasks(task_id, order_index);

-- 2. Add default auth.uid() to tags and tasks user_id
-- Resolves not-null constraint error when useTags.ts inserts [{ name, color }] without explicit user_id
ALTER TABLE public.tags
  ALTER COLUMN user_id SET DEFAULT auth.uid();

ALTER TABLE public.tasks
  ALTER COLUMN user_id SET DEFAULT auth.uid();

-- 3. Multi-Tenant Realtime Security: Retain REPLICA IDENTITY DEFAULT on tasks
-- Under DEFAULT replica identity, Postgres emits only the primary key ("id") in WAL on DELETE.
-- This prevents cross-tenant data leakage (titles, descriptions, user IDs) in Realtime event streams.
-- useTasks.ts subscribes to DELETE without column filter and reconciles deleted task UUIDs in memory.
ALTER TABLE public.tasks REPLICA IDENTITY DEFAULT;

-- 4. Re-assert task_tags dual-ownership policy (ensures existing databases receive the commit ab87c9f fix)
DROP POLICY IF EXISTS "Users can create their own task_tags" ON public.task_tags;
CREATE POLICY "Users can create their own task_tags"
  ON public.task_tags FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.tasks
      WHERE tasks.id = task_tags.task_id
      AND tasks.user_id = auth.uid()
    )
    AND EXISTS (
      SELECT 1 FROM public.tags
      WHERE tags.id = task_tags.tag_id
      AND tags.user_id = auth.uid()
    )
  );

-- 5. Harden UPDATE policies with explicit WITH CHECK clauses
DROP POLICY IF EXISTS "Users can update their own tasks" ON public.tasks;
CREATE POLICY "Users can update their own tasks"
  ON public.tasks FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update subtasks of their tasks" ON public.subtasks;
CREATE POLICY "Users can update subtasks of their tasks"
  ON public.subtasks FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM public.tasks
      WHERE tasks.id = subtasks.task_id
      AND tasks.user_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.tasks
      WHERE tasks.id = subtasks.task_id
      AND tasks.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Users can update their own tags" ON public.tags;
CREATE POLICY "Users can update their own tags"
  ON public.tags FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- 6. Add performance indexes for common query filters
CREATE INDEX IF NOT EXISTS idx_tasks_user_date_order ON public.tasks(user_id, date, order_index);
CREATE INDEX IF NOT EXISTS idx_tasks_recurrence ON public.tasks(recurrence) WHERE recurrence IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_tasks_reminder ON public.tasks(reminder_time, reminder_enabled) WHERE reminder_time IS NOT NULL AND completed = false;

-- 7. Drop redundant and low-cardinality indexes to reduce write amplification
DROP INDEX IF EXISTS public.idx_task_tags_task_id;  -- Redundant with PRIMARY KEY (task_id, tag_id)
DROP INDEX IF EXISTS public.idx_tags_user_id;       -- Redundant with UNIQUE (user_id, name)
DROP INDEX IF EXISTS public.subtasks_task_id_idx;   -- Redundant with idx_subtasks_task_id_order (task_id, order_index)
DROP INDEX IF EXISTS public.idx_tasks_priority;     -- Low cardinality (3 values), non-user-scoped
