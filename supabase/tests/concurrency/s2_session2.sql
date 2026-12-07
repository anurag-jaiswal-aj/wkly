-- Scenario 2 Session 2: Reorder contender expecting lock timeout 55P03 at 2.0s
SET statement_timeout = '8s';
SET ROLE authenticated;

BEGIN;
SELECT set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', true);
-- reorder_tasks executes SET LOCAL lock_timeout = '2s'. It must time out after 2000ms.
SELECT public.reorder_tasks(jsonb_build_array(
  jsonb_build_object('id', '11111111-0000-0000-0000-000000000001', 'date', '2026-11-10', 'order_index', 5)
));
COMMIT;
