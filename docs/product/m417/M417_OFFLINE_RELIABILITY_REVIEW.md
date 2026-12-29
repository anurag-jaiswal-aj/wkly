# M417 — Offline Replay Reliability Review (`feat/m217-1-offline-replay-reliability`)

- **HEAD:** `f49c3a8` (`5` unique commits: `b00bd96`, `46a849d`, `b22c749`, `c862462`, `f49c3a8`).
- **Files:** `025_mutation_idempotency.sql`, `useOfflineQueue.ts`, `useTasks.ts`, `offlineExecutor.ts`, `offlineExecutor.test.ts`, `supabase.ts`, `Planner.tsx`, `check-d-permissions-auth.sql`.
- **Decision:** Archive in `m417-archived-branches.bundle`; `025_mutation_idempotency.sql` and offline replay hardening are already present in `main` (never duplicate `offlineExecutor` or rewrite `025`).
