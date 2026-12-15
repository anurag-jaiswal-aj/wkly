# Milestone 5F — Tag Architecture and Organization Consistency Implementation Report

## 1. Preflight Audit: Existing Tag Architecture & Consumers

Three independent read-only audits inspected tag state ownership, SQL RPCs, and UX/test coverage:

### `useTags()` Consumers
1. `src/pages/Planner.tsx`: `const { tags: allTags } = useTags()` — populates the `<select aria-label="Filter by tag">` dropdown.
2. `src/components/TaskModal.tsx`: `const { tags, createTag, getTaskTags } = useTags()` — passes `availableTags={tags}` to `TagPicker`.

### Confirmed Defects & Evidence
1. **Desynchronized `useTags()` instances:** Each consumer instantiated its own `useState<Tag[]>([])` and independently queried `tags`. Creating a tag in `TaskModal` never propagated to `Planner`'s `allTags` filter until page reload.
2. **Unsafe `useTags` async lifecycle:** `fetchTags` had no out-of-order request guard and cleared existing `tags` to `[]` on error; `createTag` had no duplicate-submission guard; `getTaskTags` returned `[]` on error (risking silent tag loss in `TaskModal`); and unmounted consumers could still invoke state setters.
3. **Unused `updateTag` / `deleteTag` & stale `filterTag` / `TaskCard` tags:** `update_tag` and `delete_tag` RPCs existed in `010_mutation_rpcs.sql` with zero UI exposure; `Planner` never reconciled `filterTag` when `allTags` changed; and `useTasks.createTask` / `updateTask` did not optimistically update/rollback `task.tags`.
4. **`TagPicker` Escape & error-handling bugs:** `Escape` inside `TagPicker` bubbled to `TaskModal` and closed the entire modal; failed `create_tag` (e.g., duplicate `23505`) was silently ignored and cleared inputs; and `TagPicker` used non-neutral blue accents.
5. **Missing hermetic RPC mocks:** `tests/e2e/utils.ts` did not mock `create_tag`, `update_tag`, `delete_tag`, `add_tag_to_task`, or `remove_tag_from_task`.

---

## 2. Architecture Options & Chosen Solution

- **Options evaluated:**
  1. External state-management library (unnecessary dependency).
  2. Lifting tag state into `Planner.tsx` and prop-drilling through `TaskModal` (couples `Planner` to `TaskModal` internals and does not cover other routes/consumers).
  3. **Lightweight `TagsProvider` + framework-agnostic `createTagStore` (`src/lib/tagStore.ts`) + `useTags()` hook** *(selected)*: Zero new dependencies, preserves existing `useTags()` API, shares a single source of truth across `Planner` and `TaskModal`, and isolates concurrency/rollback/sequence-fencing logic in a pure unit-testable module.

---

## 3. Implementation Details & Files Modified

- `src/lib/tagStore.ts` *(new)*: Pure tag store (`createTagStore`) + helpers (`upsertTagSorted`, `reconcileFilterTag`, `syncTasksWithTagUpdate`, `syncTasksWithTagDelete`) with:
  - Sequence-fenced `fetchTags` (ignores out-of-order responses; preserves existing tags on error).
  - In-flight deduplication for `createTag` (normalized name key), `updateTag`, and `deleteTag`.
  - Optimistic `updateTag` and `deleteTag` with rollback to exact previous tag on error.
  - Explicit `{ data, error }` return on `getTaskTags` and deduplicated `applyRealtimeTag`.
- `src/contexts/tagsContextObject.ts` *(new)* & `src/contexts/TagsContext.tsx` *(new)*: `TagsProvider` mounted in `src/App.tsx`, keyed by `user?.id` with `BroadcastChannel('wkly-tags-sync')` cross-tab sync.
- `src/hooks/useTags.ts`: Reads from `TagsContext` while preserving the existing `useTags()` return contract (plus `error`).
- `src/App.tsx`: Wrapped routes in `<TagsProvider>`.
- `src/components/TagPicker.tsx`:
  - Added inline **Edit** (`onTagUpdate`) and **Delete** (`onTagDelete`) actions on tags in the dropdown.
  - Added `Escape` interception (`e.stopPropagation()`) so `Escape` closes the create/edit form or dropdown without closing `TaskModal`.
  - Added `submitting` lock and inline `role="alert"` error feedback (preserving inputs on duplicate-tag `23505` or network errors).
  - Replaced default blue accents with Wkly's black/white/neutral palette and added `aria-expanded`, `aria-pressed`, and `truncate` for long tag names.
- `src/components/TaskModal.tsx`: Wired `updateTag` and `deleteTag` to `TagPicker`, preserved `selectedTags` on transient `getTaskTags` errors via `task.tags || []` fallback, and updated `selectedTags` on tag edit/delete.
- `src/hooks/useTasks.ts`: Added optional `optimisticTags` to `createTask` and `updateTask` with rollback on `updateTask` error.
- `src/pages/Planner.tsx`: Reconciled `filterTag` via `reconcileFilterTag`, synced displayed `task.tags` with shared `allTags` (`tasksWithSyncedTags`), and passed `tags` to `createTask` / `updateTask`.

---

## 4. Verification Summary

### A. Deterministic Unit Tests (`src/lib/tagStore.test.ts`, Suite 11/15)
- `bash ./scripts/run-unit-tests.sh tag`: **2 / 2 suites passed** (`tagStore.test.ts` 10/10 + `tagUtils.test.ts`):
  1. Multiple consumers receive consistent initial sorted state.
  2. Creating a tag updates all subscribed consumers.
  3. Editing a tag updates consumers and `syncTasksWithTagUpdate` updates task displays.
  4. `getTaskTags` failure surfaces error instead of returning `[]`.
  5. Deleting a tag updates consumers, `syncTasksWithTagDelete` updates task displays, and `reconcileFilterTag` clears deleted active filter.
  6. Duplicate concurrent `createTag` calls for same name are prevented.
  7. Failed `fetchTags`/`updateTag`/`deleteTag` preserve/restore previous state.
  8. Out-of-order `fetchTags` responses do not overwrite newer state.
  9. `applyRealtimeTag` (`INSERT`/`UPDATE`/`DELETE`) does not create duplicates.
  10. Unsubscribed consumers receive zero stale updates.

### B. Browser E2E & Responsive Verification (`tests/e2e/workspace-preview.spec.ts`, Hermetic Mocks)
- `npm run test:workspace`: **4 passed (29.5s)**:
  - Verified creating `Focus` in `TaskModal`, immediate `TaskCard` + `Planner` filter propagation without reload, filtering by `Focus`, duplicate-tag `23505` inline error + `Escape` cancel without closing `TaskModal`, editing `Focus` -> `Deep Work` propagating to `TaskCard` & filter, removing assignment, deleting `Deep Work` clearing active filter automatically, and zero horizontal overflow across `375x812`, `430x932`, `768x1024`, `1366x900`, and `1440x900`.
- Screenshots saved under `docs/frontend-audit/milestone-5f/`:
  - `planner-tag-filtered-1440.png`
  - `tag-picker-375x812.png`
  - `tag-picker-430x932.png`
  - `tag-picker-768x1024.png`
  - `tag-picker-1366x900.png`
  - `tag-picker-1440x900.png`

### C. Initial Failures & Fixes
1. `TagsContext.tsx` initially imported `useAuth` from `@/contexts/AuthContext` instead of `@/hooks/useAuth`, and `tagStore.test.ts` fixtures lacked `created_at`/nullable fields; fixed and verified with `tsc --noEmit`.
2. ESLint `react-refresh/only-export-components` flagged `TagsContext.tsx` exporting both a component and a hook; resolved by extracting `TagsContext` into `src/contexts/tagsContextObject.ts` and `useTags` into `src/hooks/useTags.ts`.

### D. Full CI Gate
- `npm run ci:check`: **Passed** (exit `0` — 15 / 15 unit suites, `typecheck`, `lint`, `build`, `staging:check`).

### E. Unverified Scope & Next Workstream
- **Hosted Supabase Realtime / RLS:** Unverified (not accessed per safety constraints). Note that `010_mutation_rpcs.sql` `create_task`/`update_task` `SECURITY DEFINER` tag-ownership check (`tags.user_id = v_user_id`) and `009_user_events_outbox.sql` triggers for standalone tag mutations remain audit-only findings for a future DB security/sync milestone.
