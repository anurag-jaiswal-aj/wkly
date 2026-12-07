# Milestone 8B — Account Lifecycle Integrity and User Isolation Report

## 1. Account Deletion & Database Outbox FK Fix
- **Root Cause:** In `009_user_events_outbox.sql`, deleting a user from `auth.users` cascades to `public.tasks` (`ON DELETE CASCADE`), which fires `trg_tasks_outbox` → `emit_user_event(OLD.user_id, ...)`. `emit_user_event` inserted into `user_event_counters` and `user_events` referencing `auth.users(id)`, causing an FK violation (`23503`) because the `auth.users` row was already deleted in the outer statement.
- **Fix (`supabase/migrations/015_fix_account_delete_outbox_fk.sql`):** Updated `public.emit_user_event` to check `IF NOT EXISTS (SELECT 1 FROM auth.users WHERE id = p_user_id) THEN RETURN 0; END IF;` before inserting into `user_event_counters` / `user_events`. Normal task mutations for existing users continue emitting outbox events identically.

## 2. In-Place Account Switching in `useTasks`
- **Root Cause:** `useTasks` did not track `useAuth().user?.id`, so switching from User A to User B without unmounting `Planner` left User A's `tasks`, `taskFieldVersionsRef`, `lastSeqRef`, and Realtime subscription active.
- **Fix (`src/hooks/useTasks.ts`):**
  - Bound `userId = user?.id ?? null` from `useAuth()`.
  - Included `userId` in `currentScopeKey` so `viewScopeGeneration.current` increments on account switch, fencing all in-flight fetches, deletes, and reorders from the previous user.
  - Cleared `tasks`, `taskFieldVersionsRef`, `lastSeqRef`, and `syncUserIdRef` immediately when `userId` changes, and failed closed (`setTasks([])`, `setLoading(false)`, no fetch/subscription) when `!userId`.
  - Re-keyed `Effect 1` and `Effect 2` on `userId` so old Realtime/visibility/BroadcastChannel listeners are cleaned up and recreated for the new user.

## 3. Offline Queue Architecture Decision
- **Decision:** **Defer integration; retain `useOfflineQueue` as a standalone utility.**
- **Rationale:** The application currently executes all task mutations directly against Supabase OCC RPCs (`create_task`, `update_task`, `delete_task`, `toggle_task_complete`, `reorder_tasks_occ`) and rolls back optimistically on failure. Safely integrating offline replay requires client-generated temp IDs, dependency-graph resolution, OCC conflict UI, and `useTasks` API changes—which belongs in a dedicated feature milestone.

## 4. Verification & Hosted Limitations
- **`npm run ci:check`:** verified passing (18/18 unit suites, `typecheck`, `lint`, `build`, `staging:check`).
- **`npm run test:workspace`:** verified passing (14/14 tests against the hermetic local Playwright/Supabase mock harness).
- **Hosted Limitations:** Hosted Supabase Checks A–D remain `NOT VERIFIED`, and `015_fix_account_delete_outbox_fk.sql` has not been executed against hosted Supabase.

---

## 5. Milestone 8B Verification Completion

### Disposable PostgreSQL 16 Verification (`127.0.0.1:54329`)
- **Initial Failures Caught & Fixed:** Running `wkly-ephemeral-db.sh` against real PostgreSQL 16 caught two defects in the initial draft of `015_fix_account_delete_outbox_fk.sql`:
  1. Parameter 5 was named `p_payload` instead of `p_metadata` (PostgreSQL `ERROR: cannot change name of input parameter "p_metadata"`).
  2. Column in `public.user_events` was `metadata` instead of `payload` (`ERROR: column "payload" of relation "user_events" does not exist`).
- **Final Result:** After fixing both in `015_fix_account_delete_outbox_fk.sql`, `wkly-ephemeral-db.sh provision`, `run-migrations` (all 15 migrations `001`–`015`), `run-tests` (all SQL regression suites), and `cleanup` completed with exit code `0`.

### Synchronous Render-Gate in `useTasks`
- Added a synchronous render-gate in `src/hooks/useTasks.ts`: `tasks: !userId || lastUserIdRef.current !== userId ? [] : tasks`, ensuring zero renders of User A's tasks under User B's identity before `useEffect` clears state.

---

## 6. Final Account-Switch Test Coverage
- Added `Milestone 8B: in-place account switch from User A to User B clears User A tasks without leaking` to `tests/e2e/workspace-preview.spec.ts`.
- **Limitation:** Because the repository has no React/DOM unit test harness (e.g. Vitest/RTL), hook-level deferred-promise races (delayed User A fetch/mutation resolving after User B switch) are verified by inspection of `viewScopeGeneration` + `lastUserIdRef` fencing in `src/hooks/useTasks.ts` and `src/lib/outboxSync.test.ts` rather than a React hook unit test.
