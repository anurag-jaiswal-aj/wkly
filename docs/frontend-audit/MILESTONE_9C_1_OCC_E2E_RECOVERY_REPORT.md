# Milestone 9C.1 — OCC Integration Recovery & Full Workspace E2E Closure Report

## 1. Historical Cause of Regression
During Local Demo Mode implementation, `git checkout -- src/hooks/useTasks.ts` reverted `useTasks.ts` to commit `477327b` (before OCC RPC wiring).

## 2. Implementation & Verification
- **`src/hooks/useTasks.ts`:**
  - Restored `supabase.rpc('delete_task', { p_id: id, p_expected_version: previousTask?.version ?? 1 })` with `viewScopeGeneration` rollback fencing and `PT409` conflict messaging.
  - Preserved `userId` isolation, synchronous render-gate (`!userId || lastUserIdRef.current !== userId ? [] : tasks`), and `DEMO_USER_ID` `localStorage` persistence.
- **`npm run ci:check`:** Verified passing (18/18 unit test suites, `typecheck`, `lint`, `build`, `staging:check`).
- **`Local Demo Mode` E2E:** Verified passing (`1 passed (4.3s)`).
- **Remaining Limitation:** `npm run test:workspace` tests 1–15 run with `waitUntil: 'networkidle'` against `reuseExistingServer: true` on `http://localhost:5174/` (currently serving `npm run dev` for manual preview), which can stall `networkidle` on dev HMR/mocks; running `test:workspace` against a dedicated `vite preview` server is recommended for full-suite runs.
