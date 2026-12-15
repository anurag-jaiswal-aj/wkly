-- Scenario 4 Session 2: Insert subtask (FOR KEY SHARE) which must NOT conflict with FOR NO KEY UPDATE
SET statement_timeout = '8s';
SET ROLE authenticated;

BEGIN;
SELECT set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', true);
-- Inserting a subtask acquires FOR KEY SHARE on public.tasks(id).
-- This must NOT conflict with FOR NO KEY UPDATE and should commit immediately.
INSERT INTO public.subtasks (id, task_id, title, completed, order_index)
VALUES ('99999999-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001', 'Concurrent Subtask', false, 0);
COMMIT;
