# Database Setup Guide

## Canonical Migrations Sequence

All database schema migrations are managed in `supabase/migrations/` and must be applied in sequential numerical order:

1. **`001_initial_schema.sql`** — Base tables (`tasks`, `subtasks`), initial Row Level Security (RLS) policies, and performance indexes.
2. **`002_add_task_columns.sql`** — Task feature columns (`reminder_time`, `reminder_enabled`, `recurrence`, `recurrence_parent_id`, `priority`).
3. **`003_tags.sql`** — Tagging system (`tags`, `task_tags` junction table) with dual-ownership RLS policies.
4. **`004_realtime_publication.sql`** — Realtime publication setup for the `tasks` table.
5. **`005_subtasks_realtime_and_compatibility.sql`** — Subtask `order_index` and `created_at` columns, `REPLICA IDENTITY DEFAULT` on `tasks` (enabling secure Realtime DELETE delivery while preventing cross-tenant data leakage), default `user_id` ownership, and hardened RLS UPDATE policies.
6. **`006_recurrence_tenant_isolation_and_realtime_subtasks.sql`** — Enforces recurrence parent multi-tenant isolation via composite unique key `(user_id, id)` and composite foreign key `(user_id, recurrence_parent_id) REFERENCES tasks(user_id, id) ON DELETE CASCADE`. Hardens task RLS `WITH CHECK` policies against cross-tenant tampering. Adds `subtasks` to the `supabase_realtime` publication.

## How to Run Migrations

### Method 1: Automated Migration Runner (Canonical)
Set `DATABASE_URL` in `.env` or pass it directly on the command line:
```bash
DATABASE_URL="postgres://postgres:[YOUR-PASSWORD]@db.[YOUR-PROJECT-REF].supabase.co:5432/postgres" npm run migrate
```
The runner will sequentially execute all unapplied migrations inside atomic transactions and track execution in `supabase_migrations.schema_migrations`.

> [!NOTE]
> `npm run migrate` is the canonical runner for existing migrations `001` through `006`. The Supabase CLI (`supabase db push`) strictly enforces 14-digit timestamp filenames (`YYYYMMDDHHMMSS_name.sql`) and will skip 3-digit prefixed files. Future migrations created with `npx supabase migration new <name>` will follow the 14-digit timestamp standard.

### Method 2: Supabase Dashboard SQL Editor (Manual Alternative)
If applying manually, copy and execute the contents of files in `supabase/migrations/` in exact numerical order from `001` to `006`.

## Features

### Creating Tags
- Click "Add tag" in the task modal
- Search existing tags or create new ones
- Choose from 10 preset colors
- Tags are user-specific and reusable

### Using Tags
- Assign multiple tags to any task
- Tags display as colored badges on task cards
- Filter tasks by tag using the dropdown
- Tags persist across all views (Day/Week/Month)

### Color Options
- Blue (#3B82F6)
- Red (#EF4444)
- Green (#10B981)
- Yellow (#F59E0B)
- Purple (#8B5CF6)
- Pink (#EC4899)
- Indigo (#6366F1)
- Teal (#14B8A6)
- Orange (#F97316)
- Gray (#6B7280)

## Usage Examples

**Organization:**
- 🔵 #work - Work-related tasks
- 🟢 #personal - Personal tasks
- 🟣 #health - Health & fitness
- 🟡 #finance - Financial tasks

**Priority/Context:**
- 🔴 #urgent - Time-sensitive
- 🟠 #planning - Future planning
- 🩵 #learning - Educational
- 🩷 #family - Family activities
