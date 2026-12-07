-- Migration 011: Direct-DML Revocation Security Cutover
-- Revokes direct INSERT, UPDATE, DELETE on application tables from PUBLIC, anon, and authenticated.
-- Preserves SELECT (with RLS) for authenticated and all SECURITY DEFINER mutation RPCs.

REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE public.tasks FROM PUBLIC, anon, authenticated;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE public.subtasks FROM PUBLIC, anon, authenticated;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE public.tags FROM PUBLIC, anon, authenticated;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE public.task_tags FROM PUBLIC, anon, authenticated;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE public.user_events FROM PUBLIC, anon, authenticated;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE public.user_event_counters FROM PUBLIC, anon, authenticated;

-- Ensure required SELECT privileges remain for authenticated clients (enforced by RLS)
GRANT SELECT ON TABLE public.tasks TO authenticated;
GRANT SELECT ON TABLE public.subtasks TO authenticated;
GRANT SELECT ON TABLE public.tags TO authenticated;
GRANT SELECT ON TABLE public.task_tags TO authenticated;
GRANT SELECT ON TABLE public.user_events TO authenticated;
