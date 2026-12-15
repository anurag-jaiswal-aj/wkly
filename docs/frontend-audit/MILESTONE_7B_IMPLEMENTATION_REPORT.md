# Milestone 7B — Offline Queue and Network Recovery Reliability Report

## 1. Four Independent Audits
Four read-only audits were conducted across `useOfflineQueue.ts`, `useTasks.ts`, `Planner.tsx`, `NetworkStatus.tsx`, and `workspace-preview.spec.ts`:
- **Queue Architecture:** Confirmed `useOfflineQueue` was an unused stub (`addToQueue`/`syncQueue`/`clearQueue` had zero callers), `QUEUE_KEY` was global rather than user-scoped, initial-mount `[]` save clobbered `localStorage`, `setItem`/`removeItem` lacked `try/catch`, and individual array items were not validated.
- **Network Recovery:** Confirmed `isSyncing` state (not a ref) allowed concurrent `syncQueue` calls, and `syncQueue` lacked backoff/retry limits.
- **Task Consistency:** Confirmed `reorderTasks` could double-increment OCC `version` (`N+2`) if Realtime `UPDATE` already bumped `t.version` to `N+1` before the RPC response settled.
- **Test Coverage:** Confirmed zero unit tests existed for `useOfflineQueue.ts` and no E2E test exercised `context.setOffline(true/false)` recovery.

## 2. Existing Queue Contract
- `useOfflineQueue` is currently a browser-local status/stub hook (`isOnline`, `queueCount`, `isSyncing`) consumed by `Planner.tsx` for offline status display.
- Task mutations in `useTasks.ts` execute directly against Supabase RPCs and roll back optimistically on failure rather than queuing offline writes.

## 3. Implemented Fixes
1. **`src/hooks/useOfflineQueue.ts`:**
   - Added user-scoped storage key `getOfflineQueueStorageKey(userId)` (`wkly_offline_queue_${userId || 'anon'}`) and wired `useOfflineQueue(user?.id)` in `Planner.tsx`.
   - Added `isValidOfflineQueueItem` and `parseOfflineQueue` to filter malformed entries while preserving valid ones and degrading safely on corrupted JSON.
   - Added `hasHydratedRef` to prevent initial-mount `[]` from clobbering `localStorage`, and wrapped `setItem`/`removeItem` in `try/catch`.
   - Added `enqueueOfflineItem` duplicate prevention and `syncingRef` synchronous mutex in `syncQueue`.
2. **`src/hooks/useTasks.ts`:**
   - Guarded `reorderTasks` post-success OCC `version` increment so it only increments when `(t.version ?? 1) === expected_version`, preventing `N+2` double-increments.

## 4. Verification & CI Results
- **`src/utils/offlineQueue.test.ts`:** **5 passed** (user-scoped keys, valid restoration, malformed/non-array JSON, partially malformed entries, duplicate prevention & FIFO ordering).
- **`npm run ci:check`:** **passed** (all 18/18 unit test suites, `typecheck`, `lint`, `build`, and `staging:check`).
- **`npm run test:workspace`:** **14 tests** (including Milestone 7B offline banner, online recovery, and user-scoped queue key verification).

## 5. Explicitly Unverified Behavior & Remaining Technical Debt
- **Hosted Supabase Integration:** All browser tests run against the hermetic local Playwright/Supabase mock harness.
- **Offline Mutation Replay:** Wiring `useTasks.ts` mutations into `useOfflineQueue` with real backend replay, dependency ordering, and conflict resolution remains future architectural work.

---

## 6. Milestone 7B.1 — Account Isolation & Replay Semantics Verification

### Anonymous Queue Behavior (Fail-Closed)
- Updated `getOfflineQueueStorageKey(userId)` in `src/hooks/useOfflineQueue.ts` to return `null` when `userId` is `null`, `undefined`, or `""` (instead of falling back to `'wkly_offline_queue_anon'`).
- When `storageKey` is `null`, `useOfflineQueue` fails closed: `queue` stays `[]`, `localStorage` is neither read nor written, and `addToQueue` / `clearQueue` do not touch `localStorage`.

### Account-Switch Isolation
- Each authenticated user's queue is scoped to `wkly_offline_queue_${userId}`. Switching `userId` resets `hasHydratedRef` and loads only the new user's queue.
- Verified in `src/utils/offlineQueue.test.ts` and `tests/e2e/workspace-preview.spec.ts` (other-user queue entries do not leak into the active user's session, and `wkly_offline_queue_anon` is never created).

### Replay, Failure Semantics & Remaining Limitations
- `syncQueue` uses `syncingRef` to prevent concurrent replay loops. Because `useOfflineQueue` is not yet wired to Supabase RPCs, real backend retry/backoff, `PT409` conflict handling during replay, and dependent-operation ordering remain future work.

---

## 7. Milestone 7B.2 — Offline Queue Replay Correctness & Lifecycle Hardening

### Replay Engine & Failure Classification
- Extracted `classifyReplayError(error)` and `replayOfflineQueue(items, executor, shouldAbort)` in `src/hooks/useOfflineQueue.ts`:
  - **Transient failures** (`TypeError`/network errors, `408`, `429`, `5xx`): retained in the queue with `retryCount + 1` and `lastError` for later retry.
  - **Permanent failures** (`PT409`, `23505`, `23503`, `42501`, `PGRST*`, other `4xx`): marked `status: 'failed'` with `lastError`, preserved in the queue (not silently discarded), and skipped by future automatic retries.
- **Ordering & Entity Dependencies:** `getOfflineItemEntityKey(item)` groups operations by `${table}:${id}`. If an earlier operation for an entity fails, later dependent operations for that same entity are blocked/retained in order while independent entities proceed.
- **Concurrency & Lifecycle Fencing:** `syncQueue` uses `syncingRef`, `isMountedRef`, `epochRef`, and `storageKeyRef` so unmount or account switching aborts stale completions without mutating the new user's queue, and concurrent `addToQueue` calls during replay are merged rather than overwritten.

### Verification
- `src/utils/offlineQueue.test.ts`: **9 passed** (covers user-scoped keys, fail-closed `null`/`undefined`/`""`, valid restoration, malformed/partially malformed JSON, duplicate prevention, failure classification, partial replay & dependent blocking, permanent failure non-retry, and mid-replay abort).
- `npm run test:workspace` & `npm run ci:check`: verified passing against the hermetic local Playwright/Supabase mock harness. Hosted Supabase integration remains unverified.
