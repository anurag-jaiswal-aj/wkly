-- Fixture Setup for Concurrency Tests
BEGIN;
INSERT INTO auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data, is_super_admin)
VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'concurrency-user@wkly-test.internal', '', now(), now(), now(), '{"provider":"email","providers":["email"]}', '{}', false)
ON CONFLICT (id) DO NOTHING;

DELETE FROM public.subtasks WHERE id = '99999999-0000-0000-0000-000000000001';
DELETE FROM public.tasks WHERE id IN (
  '11111111-0000-0000-0000-000000000001',
  '22222222-0000-0000-0000-000000000002',
  '33333333-0000-0000-0000-000000000003'
);

INSERT INTO public.tasks (id, user_id, title, date, order_index, reminder_time, completed)
VALUES
  ('11111111-0000-0000-0000-000000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Concurrency Task 1', '2026-11-10', 0, '2026-11-10 09:00:00+00', false),
  ('22222222-0000-0000-0000-000000000002', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Concurrency Task 2', '2026-11-10', 1, '2026-11-10 10:00:00+00', false),
  ('33333333-0000-0000-0000-000000000003', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Concurrency Task 3', '2026-11-10', 2, '2026-11-10 11:00:00+00', false);
COMMIT;
