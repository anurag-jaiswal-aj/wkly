-- Scenario 4 Session 1: Lock Task 1 with reorder_tasks (FOR NO KEY UPDATE) and hold for 2.0s
SET statement_timeout = '8s';
SET ROLE authenticated;

BEGIN;
SELECT set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', true);
SELECT public.reorder_tasks(jsonb_build_array(
  jsonb_build_object('id', '11111111-0000-0000-0000-000000000001', 'date', '2026-11-10', 'order_index', 9)
));
-- Hold lock for 2.0s
SELECT pg_sleep(2.0);
COMMIT;
