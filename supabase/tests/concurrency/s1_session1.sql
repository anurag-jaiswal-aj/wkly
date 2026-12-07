-- Scenario 1 Session 1: Forward-order reorder with hold
SET statement_timeout = '8s';
SET lock_timeout = '4s';
SET ROLE authenticated;

BEGIN;
SELECT set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', true);
SELECT public.reorder_tasks(jsonb_build_array(
  jsonb_build_object('id', '11111111-0000-0000-0000-000000000001', 'date', '2026-11-10', 'order_index', 1),
  jsonb_build_object('id', '22222222-0000-0000-0000-000000000002', 'date', '2026-11-10', 'order_index', 0)
));
-- Hold lock for 0.8s to force Session 2 to queue behind Session 1
SELECT pg_sleep(0.8);
COMMIT;
