-- Scenario 2 Session 1: Exclusive lock holder for 3.5s
SET statement_timeout = '8s';
SET ROLE authenticated;

BEGIN;
SELECT set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', true);
-- Acquire exclusive row lock on Task 1 and hold for 3.5 seconds
SELECT 1 FROM public.tasks WHERE id = '11111111-0000-0000-0000-000000000001' FOR UPDATE;
SELECT pg_sleep(3.5);
COMMIT;
