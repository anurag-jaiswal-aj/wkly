# Wkly — Milestone 5C: Task Mutation Reliability & State Consistency Report

**Date:** 2026-12-05  
**Repository:** `/path/to/wkly`<br>
**Branch / HEAD:** `chore/e2e-tests` (`477327b6e4d9f6ceeac9db78fce33bd759ab2ecb`)

## 1. Mutation Audit & Reliability Fixes
1. **`deleteTask` Concurrency Mutex & Error Notification ([useTasks.ts](file:///path/to/wkly/src/hooks/useTasks.ts#L465-L505)):**
   - Added `inFlightDeletes` (`useRef<Set<string>>`) matching `inFlightToggles` so rapid double-deletes cannot dispatch duplicate `delete_task` RPCs for the same task ID.
   - Added `onErrorRef.current?.(...)` feedback for `PT409` and generic delete failures while preserving targeted rollback.
2. **Deterministic Local Date Formatting ([TaskModal.tsx](file:///path/to/wkly/src/components/TaskModal.tsx#L59), [Planner.tsx](file:///path/to/wkly/src/pages/Planner.tsx#L365)):**
   - Replaced locale-dependent `toLocaleDateString('en-CA')` with `date-fns` `format(new Date(), 'yyyy-MM-dd')`.
3. **Deterministic Unit Tests ([taskModalAndMutation.test.ts](file:///path/to/wkly/src/lib/taskModalAndMutation.test.ts), [run-unit-tests.sh](file:///path/to/wkly/scripts/run-unit-tests.sh)):**
   - Added Suite 13/13 covering midnight/year-boundary `yyyy-MM-dd` formatting, duplicate-submit guard, and delete mutex + rollback.

## 2. Verification Results
- `npm run test:workspace` and `npm run ci:check` executed after final edits.
- **Limitation:** Mocked network responses verify frontend UI/UX only; hosted Supabase RLS/PostgREST/Realtime checks A–D remain **`NOT VERIFIED`**.
