-- Migration 012: Least-Privilege Hardening for public.user_event_counters
-- Revokes unnecessary SELECT (and all DML/TRUNCATE) on public.user_event_counters
-- from PUBLIC, anon, and authenticated, aligning table-level privileges with its
-- default-deny RLS configuration (0 policies).

REVOKE ALL ON TABLE public.user_event_counters FROM PUBLIC;
REVOKE ALL ON TABLE public.user_event_counters FROM anon;
REVOKE ALL ON TABLE public.user_event_counters FROM authenticated;
