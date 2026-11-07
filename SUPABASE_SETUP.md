# Supabase Setup Instructions

## ⚠️ Project Paused? Resume It First!

If you see a message that your project is paused:

1. Go to [https://app.supabase.com](https://app.supabase.com)
2. Find your "wkly" project in the dashboard
3. Click **"Resume Project"** or **"Restore"** button
4. Wait ~30 seconds for the project to become active
5. Once active, continue to **Step 2** below to get your credentials

---

## Issue: Connection Errors

The Supabase project configured in your `.env` file is not accessible. This causes repeated connection errors:
```
ERR_NAME_NOT_RESOLVED: https://qfntrwggpeptnsxvaoie.supabase.co
```

## Solution: Resume or Create a Supabase Project

### Option A: Resume Existing Project (If You Have One)

1. Go to [https://app.supabase.com](https://app.supabase.com)
2. Log in to your account
3. Find the "wkly" project (or your project name)
4. Click **"Resume Project"** button
5. Wait for the project to become active (~30 seconds)
6. Skip to **Step 2** below to get your credentials

### Option B: Create a New Supabase Project

1. Go to [https://app.supabase.com](https://app.supabase.com)
2. Sign up or log in
3. Click "New Project"
4. Fill in:
   - **Name**: wkly (or any name)
   - **Database Password**: Choose a strong password
   - **Region**: Choose closest to you
5. Wait for project to be created (~2 minutes)

### Step 2: Get Your Credentials

1. Once created, go to **Project Settings** (gear icon) → **API**
2. Copy these two values:
   - **Project URL** (starts with `https://`)
   - **anon public** key (long string starting with `eyJ...`)

### Step 3: Update .env File

1. Open `.env` (or copy from `.env.example`)
2. Replace the empty values:

```bash
VITE_SUPABASE_URL=https://YOUR_PROJECT_ID.supabase.co
VITE_SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
```

### Step 4: Set Up Database Schema

Run all migrations in `supabase/migrations/` sequentially.

#### Recommended Method: Automated Migration Runner (Canonical)
Set `DATABASE_URL` in `.env` or pass it directly:
```bash
DATABASE_URL="postgres://postgres:[YOUR-PASSWORD]@db.[YOUR-PROJECT-REF].supabase.co:5432/postgres" npm run migrate
```
*(You can find your connection string in Supabase Dashboard → Project Settings → Database → Connection string URI).*

> [!NOTE]
> `npm run migrate` is the canonical runner for existing migrations `001` through `006`. Supabase CLI (`supabase db push`) requires 14-digit timestamps (`YYYYMMDDHHMMSS`) and skips 3-digit prefixes; it will manage future timestamped migrations.

#### Manual Alternative: Supabase Dashboard SQL Editor
If running manually in the dashboard SQL Editor, execute the migration files in `supabase/migrations/` in exact numerical order:
1. `supabase/migrations/001_initial_schema.sql` — Base tables (`tasks`, `subtasks`), initial RLS, and indexes
2. `supabase/migrations/002_add_task_columns.sql` — Task properties (`priority`, `recurrence`, `reminders`)
3. `supabase/migrations/003_tags.sql` — Tagging system (`tags`, `task_tags`) and ownership RLS
4. `supabase/migrations/004_realtime_publication.sql` — Realtime publication setup
5. `supabase/migrations/005_subtasks_realtime_and_compatibility.sql` — Subtask `order_index`, Realtime `REPLICA IDENTITY DEFAULT`, and compatibility defaults
6. `supabase/migrations/006_recurrence_tenant_isolation_and_realtime_subtasks.sql` — Recurrence tenant isolation composite foreign key and subtasks Realtime publication

### Step 5: Restart Dev Server

```bash
# Stop the current server (Ctrl+C)
npm run dev
```

## Verification

Your app should now:
- ✅ No more connection errors in console
- ✅ Able to sign up/sign in
- ✅ Create and manage tasks
- ✅ All features working properly

## Troubleshooting

**Still seeing errors?**
1. Double-check the URL and key in `.env` file
2. Make sure there are no extra spaces
3. Restart the dev server
4. Clear browser cache and localStorage

**Database errors?**
1. Apply all migrations in `supabase/migrations/` (001 through 006) in order via `npm run migrate` (or Supabase SQL Editor)
2. Check that RLS policies are created
3. Verify user can authenticate

**Need help?**
- [Supabase Documentation](https://supabase.com/docs)
- [Supabase Discord](https://discord.supabase.com)
