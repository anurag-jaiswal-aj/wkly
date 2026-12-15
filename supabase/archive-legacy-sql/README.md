# Legacy SQL Archive

> [!WARNING]
> The SQL files in this directory are **legacy and deprecated**. They are preserved strictly for historical reference.
> **DO NOT EXECUTE THESE FILES ON ANY DATABASE.**

## Canonical Migration Sequence

All production, staging, and local migrations are maintained exclusively in `supabase/migrations/`:

1. `001_initial_schema.sql` — Initial schema for `tasks` and `subtasks` with base RLS and indexes.
2. `002_add_task_columns.sql` — Task feature columns (`reminder_time`, `reminder_enabled`, `recurrence`, `recurrence_parent_id`, `priority`).
3. `003_tags.sql` — Relational tagging system (`tags` and `task_tags` junction table with dual-ownership RLS).
4. `004_realtime_publication.sql` — Adds `tasks` table to `supabase_realtime` publication.
5. `005_subtasks_realtime_and_compatibility.sql` — Adds `subtasks.order_index` and `created_at`, sets `REPLICA IDENTITY DEFAULT` on `tasks` (enabling secure Realtime DELETE delivery), adds `user_id` defaults, and hardens RLS policies.

To apply migrations:
```bash
# Using direct migration runner (Canonical for 001-005)
DATABASE_URL="postgres://..." npm run migrate
```
*(Alternatively, execute files 001 through 005 sequentially in the Supabase Dashboard SQL Editor).*
