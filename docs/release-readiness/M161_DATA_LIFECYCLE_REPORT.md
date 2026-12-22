# M161 — Complete User Data Lifecycle & Backup Integrity Report

- **Date:** 2026-12-20
- **Worktree:** `/path/to/wkly-preview` (detached HEAD: `6171895a6aed8d367531a55de7a9f025e31d2b51`)
- **Original repository:** `/path/to/wkly` (untouched)
- **Screenshot evidence:** `docs/frontend-audit/m161/` (5 screenshots)

---

## 1. Storage-Key Inventory & Classification

Complete inventory of all `wkly_*` keys/prefixes in `src/`:

| Key / Prefix | Scope | In Personal Backup | Removed on Account Deletion |
| --- | --- | --- | --- |
| `wkly_personal_plan_${userId}_${date}` | User (`localStorage`) | Yes | Yes (prefix) |
| `wkly_daily_capacity_${userId}_${date}` | User (`localStorage`) | Yes | Yes (prefix) |
| `wkly_task_estimates_${userId}` | User (`localStorage`) | Yes | Yes (exact) |
| `wkly_focus_history_${userId}` | User (`localStorage`) | Yes | Yes (exact) |
| `wkly_dismissed_calibrations_${userId}` | User (`localStorage`) | Yes | Yes (exact) |
| `wkly_task_templates_${userId}` | User (`localStorage`) | Yes | Yes (exact) |
| `wkly_time_blocks_${userId}` | User (`localStorage`) | Yes | Yes (exact) |
| `wkly_work_prefs_${userId}` | User (`localStorage`) | Yes (M159) | **Yes (exact — added M161)** |
| `wkly_projects_goals_${userId}` | User (`localStorage`) | **Yes (added M161)** | **Yes (exact — added M161)** |
| `wkly_recent_commands_${userId}` | User (`localStorage`) | No (ephemeral history) | **Yes (exact — added M161)** |
| `wkly_offline_queue_${userId}` | User (`localStorage`) | No (transient queue) | Yes (exact) |
| `wkly_outbox_seq_${userId}` | User (`localStorage`) | No (sync cursor) | Yes (exact) |
| `wkly_focus_state_${userId}` | User (`localStorage`) | No (active timer state) | Yes (exact) |
| `wkly_onboarding_seen_${userId}` | User (`localStorage`) | No (UI flag) | Yes (exact) |
| `wkly_notified_${userId}_*` | User (`localStorage`) | No (notification dedup) | Yes (prefix) |
| `wkly_daily_${userId}_*` | User (`localStorage`) | No (daily local cache) | Yes (prefix) |
| `wkly_planner_view_${userId}` | User (`sessionStorage`) | No (session UI state) | Yes (exact) |
| `wkly_planner_date_${userId}` | User (`sessionStorage`) | No (session UI state) | Yes (exact) |
| `wkly_demo_session_active`, `wkly_demo_tags`, `wkly_demo_tasks` | Demo sandbox | No | No (deletion disabled in Demo Mode) |
| `wkly_focus_state_anon`, `wkly_focus_history_anon` | Anonymous fallback | No | No (not tied to a deleted account ID) |

---

## 2. Projects & Goals Backup Implementation

- **`src/utils/projectsAndGoals.ts`:** Extracted and exported `sanitizeProjectsGoalsState(raw)` returning `{ state, invalidRecordCount }`. It validates project/goal/milestone IDs (deduplicating), trims strings, normalizes ISO dates and goal metrics, clears orphaned `project.goalId` references, and drops `taskProjectMap` entries that use prototype-sensitive keys (`__proto__`, `constructor`, `prototype`) or reference missing project IDs. `loadProjectsGoalsState` now delegates directly to `sanitizeProjectsGoalsState`.
- **`src/utils/personalBackup.ts`:**
  - Added `'projectsAndGoals'` to `BackupCategory`.
  - Added optional `projectsAndGoals?: ProjectsGoalsState` to `PersonalBackupV1['data']` and `projectsAndGoals: number` to `BackupCategoryCounts` (`projects.length + goals.length`).
  - `exportPersonalBackup` reads strictly from `getProjectsGoalsStorageKey(userId)`, sanitizes via `sanitizeProjectsGoalsState`, and omits `projectsAndGoals` when the active user has no saved key (matching `workPreferences` behavior).
- **`src/components/BackupRestoreSection.tsx`:** Added `Projects`, `Goals`, and `Work preferences` rows to the Backup Preview grid.

---

## 3. Restore & Compatibility Behavior

- **Validation (`parseAndValidateBackup`):** Rejects non-object `projectsAndGoals`, non-array `projects`/`goals`, and non-object `taskProjectMap`. Individual malformed items and orphaned references are sanitized and tallied in `preview.invalidRecordCount`.
- **Legacy compatibility:** Backups omitting `projectsAndGoals` remain valid and **do not erase** existing Projects & Goals even under `replace` mode (matching `taskTemplates`, `timeBlocks`, and `workPreferences`).
- **Replace strategy:** Replaces the active user's `wkly_projects_goals_${activeUserId}` with sanitized imported state when present.
- **Merge strategy:** Preserves existing goals, projects, and `taskProjectMap` entries; appends imported goals/projects with unseen IDs (re-checking `goalId` against merged valid goals); adds imported `taskProjectMap` mappings only for unmapped `taskId`s referencing merged valid `projectId`s.
- **Atomic rollback:** `projectsGoalsKey` is included in `keysToSnapshot` before writes begin; any `setItem` failure removes newly added keys and restores prior values.

---

## 4. Account Deletion Cleanup Changes

- Created centralized helper **`src/utils/accountCleanup.ts`**:
  - `getUserExactLocalStorageKeys(userId)` — all 12 exact `localStorage` keys (now including `wkly_projects_goals_${userId}`, `wkly_work_prefs_${userId}`, and `wkly_recent_commands_${userId}`).
  - `getUserLocalStoragePrefixes(userId)` — all 4 `localStorage` prefixes.
  - `getUserSessionStorageKeys(userId)` — both `sessionStorage` keys.
  - `clearUserLocalData(userId, localStorageRef, sessionStorageRef)` — safe against missing keys, null/empty user IDs, and storage exceptions.
- Updated **`src/pages/Settings.tsx`** `handleDeleteAccount` to delegate directly to `clearUserLocalData(user.id, window.localStorage, window.sessionStorage)`.

---

## 5. Account-Isolation Verification

- Backup export never reads another user's `wkly_projects_goals_*` or `wkly_work_prefs_*` key.
- Cross-account import requires explicit confirmation (`allowCrossAccount: true`) and writes strictly to the active destination user key, never `sourceUserId`.
- Account deletion removes only keys matching the deleted `userId`; another user's keys, Demo Mode keys, anonymous keys, and unrelated browser storage remain untouched.
- Existing E2E account-switch isolation test (`Account switch from User A to User B clears User A tasks without leaking`) passed.

---

## 6. Regression Tests & Exact Results

- **`src/utils/personalBackup.test.ts` (Test #9 added; Test #8 Work Preferences preserved):**
  - Verifies export inclusion/isolation, project-goal association, milestone completion state, task-project mapping, active-user target isolation, cross-account block/allow, legacy replace preservation, merge semantics, malformed structure rejection, orphaned reference sanitization, and atomic rollback on `QuotaExceededError`.
- **`src/utils/accountCleanup.test.ts` (new suite — 7 checks):**
  - Verifies all 12 exact keys (including `wkly_projects_goals_`, `wkly_work_prefs_`, `wkly_recent_commands_`), all 4 prefixes, both `sessionStorage` keys, other-user preservation, demo/anon/unrelated preservation, missing-key safety, and throwing-storage resilience.
- **Unit suite total:** **40 / 40 suites passed** (up from 39/39 in M159/M160).

---

## 7. Cross-Feature Browser Verification

Executed live via Playwright Chromium against `http://localhost:5174/` (server stopped afterward):

| Check | Result | Evidence |
| --- | --- | --- |
| Live export of created Goal (`M161 Backup Goal`) + Project from Template (`Product Launch`, 5 task mappings) | **PASS** | Downloaded JSON contained `categories` including `projectsAndGoals`, `projects: 1`, `goals: 1`, `taskMappingsCount: 5`. |
| Wipe `wkly_projects_goals_*` → Upload JSON → Preview → Replace restore | **PASS** | Backup Preview displayed `Projects: 1`, `Goals: 1`, `Work preferences: None`, `Focus sessions: 3`. |
| Restored state visible on `/projects`, `/goals`, and `/home` | **PASS** | `Product Launch` (`0/5`), `M161 Backup Goal`, and upcoming milestone `Beta ready · Product Launch (2027-01-03)` all restored. |
| 9-viewport overflow sweep (`/settings`, `/projects`, `/goals` × `320`–`1920`) | **PASS** | **27/27** checks passed (`0` failures). |
| Console errors / `pageerror` exceptions | **PASS** | `0` console errors, `0` page errors. |

---

## 8. Screenshot Evidence

Saved in `docs/frontend-audit/m161/`:
- `settings-backup-preview-1280.png` (inspected — clean Backup Preview grid with `Projects: 1`, `Goals: 1`, `Work preferences: None`)
- `home-restored-1280.png` (inspected — restored project, goal, and upcoming milestone rendered live)
- `settings-390.png` (inspected — clean mobile layout, zero horizontal overflow)
- `projects-restored-1280.png`
- `goals-restored-1280.png`

---

## 9. CI & E2E Results

- `npm run test:unit`: **40/40 suites passed**
- `npm run typecheck`: **PASS**
- `npm run lint`: **PASS (`--max-warnings 0`)**
- `npm run build`: **PASS**
- `npm run staging:check`: **PASS**
- `npm run ci:check`: **PASS**
- `git diff --check`: **PASS**
- Full Chromium Playwright E2E (`npx playwright test --project=chromium --retries=0 --workers=2 --reporter=list`):
  - **172 passed (2.3m), 0 failed, 0 skipped, 0 retries**

---

## 10. Remaining Limitations

- **Hosted Supabase staging (external blocker `M160-01`):** Real server-side `delete-account` Edge Function invocation, hosted Auth, RLS, and cloud sync remain unverified locally due to missing staging environment / `ENOTFOUND`.
- **Backup scope note:** `taskProjectMap` preserves task-to-project ID associations without duplicating task records (tasks themselves live in the database / Demo Mode store).
- **Original repository:** `/path/to/wkly` remains completely untouched.
