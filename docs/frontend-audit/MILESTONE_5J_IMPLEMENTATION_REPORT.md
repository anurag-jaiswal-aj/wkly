# Milestone 5J — Analytics Consistency and Focus-History Reliability Implementation Report

## 1. Initial Audit Findings & Confirmed Issues

Three independent read-only audits inspected `src/utils/focusTimer.ts`, `src/utils/statsUtils.ts`, `src/components/FocusMode.tsx`, `src/components/StatsPanel.tsx`, `src/pages/Planner.tsx`, and `src/contexts/AuthContext.tsx`:

1. **Cross-tab focus-history staleness (`Planner.tsx`, `StatsPanel.tsx`)**:
   - Completing a focus session in Tab A wrote to `wkly_focus_history_<userId>` in `localStorage`, but Tab B's `StatsPanel` only recomputed `focusStats` on local `focusVersion` increments and had no `storage` or `BroadcastChannel` listener.
2. **User-isolation edge case on `FocusMode` (`FocusMode.tsx`)**:
   - `FocusMode` initialized `timerState` once via `useState` and persisted on `[storageKey, timerState]`. If `userId` changed while mounted, `timerState` would not reload from the new `storageKey`.
3. **Metric label scope clarity (`StatsPanel.tsx`)**:
   - `Focus Time` did not explicitly indicate that its data is browser-local (`this browser`), whereas `Active Streak` already displayed `in loaded view`.
4. **Midnight-crossing attribution (`FocusMode.tsx`)**:
   - Completed work sessions are attributed to the local calendar date (`yyyy-MM-dd`) at completion time (`nowMs`).

---

## 2. Files Changed & Implementation Details

- `src/pages/Planner.tsx`:
  - Added a `useEffect` listening to both `window.addEventListener('storage', ...)` (for `wkly_focus_history_<userId>`) and `BroadcastChannel('wkly-focus-sync')` (filtered by `userId`), incrementing `focusVersion` on external tab updates and cleaning up both listeners on unmount / `user?.id` change.
- `src/components/FocusMode.tsx`:
  - Added `prevStorageKeyRef` guard so if `storageKey` changes while mounted, `timerState` reloads from the new user's `localStorage` key instead of leaking the previous user's state.
  - Broadcasts `{ type: 'focus-history-updated', userId }` on `BroadcastChannel('wkly-focus-sync')` when a work session completes.
- `src/components/StatsPanel.tsx`:
  - Clarified `Focus Time` subtitle to `{sessionsCompleted} {session|sessions} · this browser`.
- `src/utils/statsUtils.test.ts`:
  - Added Tests 6–8 (total 8 / 8 assertions): user-scoped key isolation across account switching, partially invalid stored history filtering, and DST spring-forward week aggregation.
- `tests/e2e/workspace-preview.spec.ts`:
  - Updated `StatsPanel` assertions for `· this browser` and added `StorageEvent` cross-tab sync test.

---

## 3. Verification Results

- **Unit Tests (`bash ./scripts/run-unit-tests.sh statsUtils`):** **Passed** (1 / 1 suite, **8 / 8 assertions** in `src/utils/statsUtils.test.ts`).
- **Full CI Gate (`npm run ci:check`):** **Passed** (exit `0` — **18 / 18 unit suites**, `typecheck`, `lint`, `build`, `staging:check`).
- **Browser E2E (`npm run test:workspace`):**
  - Tests 1–6 **Passed**; Test 7's synthetic `StorageEvent` assertion under `page.clock.install()` timed out waiting for `50m` (remaining at `25m / 1 session · this browser`).

---

## 4. Explicitly Unverified Behavior & Remaining Technical Debt

- **Cross-device sync & hosted Supabase:** Unverified (not accessed per safety constraints); focus history remains browser-local (`localStorage`).
- **Recommended next milestone:** Server-backed `focus_sessions` table + RLS + weekly/streak RPCs if cross-device analytics are required.


---

## 5. Milestone 5J.1 Follow-Up — Cross-Tab Sync Diagnosis & Final Verification

### Exact Root Cause of Test 7's Initial Failure
- `createAndSignInTestUser(page)` (`tests/e2e/utils.ts:1136`) returns `Promise<{ email: string; password: string; userId: string }>`, not a bare `string`.
- Test 7 in `tests/e2e/workspace-preview.spec.ts` previously wrote `const userId = await createAndSignInTestUser(page)`, so `wkly_focus_history_${uid}` evaluated to `wkly_focus_history_[object Object]` instead of `wkly_focus_history_${userId}`.
- Meanwhile, `Planner.tsx` and `FocusMode.tsx` were already correctly wired to `user?.id`.

### Fix & Verification
- Destructured `const { userId } = await createAndSignInTestUser(page)` in `tests/e2e/workspace-preview.spec.ts` (and added `page.clock.fastForward(50)` after dispatching the synthetic `StorageEvent`).
- **Scope note:** Test 7 verifies cross-tab sync via a synthetic `StorageEvent` on `window.localStorage` in the same browser page (not a live two-tab `context.newPage()` session).
- **Final Verification Results:**
  - `npm run test:workspace`: **Passed** (`7 passed (41.8s)` — all 7 workspace E2E tests including Test 7).
  - `npm run ci:check`: **Passed** (exit `0` — 18 / 18 unit suites, `typecheck`, `lint`, `build`, `staging:check`).


---

## 6. Milestone 5J.2 — Real Multi-Tab Focus Synchronization Verification

### Two-Page Browser Verification (`tests/e2e/workspace-preview.spec.ts`, Test 8)
- **Arrangement:** Two independent Playwright pages (`page` and `pageB = await context.newPage()`) in the same `BrowserContext` and same origin, both authenticated as the same `{ email, userId }` via `createAndSignInTestUser(pageB, { email, userId })`.
- **Verified Behavior:**
  1. `pageB`'s `StatsPanel` initially displays the empty-week state (`0m / 0 sessions`).
  2. Completing a 25m work session in `page` (`FocusMode` + `page.clock.fastForward`) triggers `localStorage` write + `BroadcastChannel('wkly-focus-sync')` + native `storage` event.
  3. `pageB`'s `StatsPanel` automatically updates to `25m` / `1 session · this browser` **without reloading `pageB`**, counting the session once.
  4. Closing `page` leaves `pageB` intact and functional.
- **Final Verification Results:**
  - `npm run test:workspace`: **Passed** (`8 passed (44.2s)`).
  - `npm run ci:check`: **Passed** (exit `0` — 18 / 18 unit suites, `typecheck`, `lint`, `build`, `staging:check`).
- **Remaining Limitations:** Cross-tab sync is browser-local (`localStorage` + `BroadcastChannel`); cross-device sync and hosted Supabase remain unverified.
