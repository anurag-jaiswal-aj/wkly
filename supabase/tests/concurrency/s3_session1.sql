-- Scenario 3 Session 1: Delete Task 2
SET statement_timeout = '8s';
SET ROLE authenticated;

BEGIN;
SELECT set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', true);
-- Delete Task 2 immediately to acquire exclusive row lock on Task 2
DELETE FROM public.tasks WHERE id = '22222222-0000-0000-0000-000000000002';
-- Deterministic barrier: touch signal file if S3_READY_FILE is provided
\! [ -n "$S3_READY_FILE" ] && touch "$S3_READY_FILE" || true
\echo S3_SESSION1_DELETE_COMPLETE
-- Hold transaction open until runner confirms Session 2 is actively waiting on our lock
\! max_iter=60; iter=0; while [ -n "$S3_RELEASE_FILE" ] && [ ! -f "$S3_RELEASE_FILE" ]; do sleep 0.05; iter=$((iter+1)); if [ "$iter" -ge "$max_iter" ]; then echo "S3_SESSION1_TIMEOUT: Lock release signal not received" >&2; exit 1; fi; done
COMMIT;
