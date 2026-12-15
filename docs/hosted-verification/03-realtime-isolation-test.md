# Check B — Two-Account Hosted Realtime Isolation Test

## Source Contract (`src/hooks/useTasks.ts`)
- **Channel:** `tasks-changes-${user.id}`
- **Subscription:** `postgres_changes` `INSERT` on `public.user_events` with `filter: user_id=eq.${user.id}`
- **Server Enforcement:** RLS `SELECT` policy `"Users can view their own events"` (`auth.uid() = user_id`)

## Procedure
1. Open Browser A signed in as **Account A** (isolated test user A) on Wkly.
2. Open Browser B (Incognito) signed in as **Account B** (isolated test user B) on Wkly.
3. In Browser A, create a dedicated test task via the UI.
4. **Verify:** Account A receives the `user_events` `INSERT` with monotonic `seq` and updates; Account B receives **nothing**.
5. In Browser B, create a dedicated test task via the UI.
6. **Verify:** Account B receives its event with monotonic `seq`; Account A receives **nothing**.
7. **Timeout / Inconclusive:** If no event arrives within 10 seconds, mark the check `FAIL` or `NOT VERIFIED` (inconclusive) — never `PASS`.
8. **Cleanup:** Delete both test tasks via the Wkly UI.
