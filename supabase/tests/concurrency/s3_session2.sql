-- Scenario 3 Session 2: Attempt reorder targeting deleted Task 2 -> Expect SQLSTATE 42501
SET statement_timeout = '8s';
SET ROLE authenticated;

BEGIN;
SELECT set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', true);
SELECT public.reorder_tasks(jsonb_build_array(
  jsonb_build_object('id', '11111111-0000-0000-0000-000000000001', 'date', '2026-11-10', 'order_index', 99),
  jsonb_build_object('id', '22222222-0000-0000-0000-000000000002', 'date', '2026-11-10', 'order_index', 1)
));
COMMIT;
