# M163 — Wkly Personal Productivity Routines & Habit System Report

- **Date:** 2026-12-20
- **Worktree:** `/path/to/wkly-preview` (detached HEAD: `6171895a6aed8d367531a55de7a9f025e31d2b51`)
- **Original repository:** `/path/to/wkly` (untouched)
- **Screenshot evidence:** `docs/frontend-audit/m163/` (5 screenshots, all inspected)

---

## 1. Architecture Audit Findings

- **Tasks vs Habits vs Routines separation:** Wkly's existing recurring task engine (`recurrence.ts`), time-block engine (`timeBlocks.ts`), and Focus timer (`focusTimer.ts`) were preserved intact without duplication. Habits and routines are modeled independently under user-scoped client persistence (`wkly_habits_routines_${userId}`), with no hosted database migration introduced.
- **Navigation shell:** `AppShell.tsx` and `App.tsx` already support lazy-loaded `destination`-switched protected routes inside `Planner.tsx`, making `/routines` a zero-friction 10th authenticated destination.
- **Backup & account deletion:** Both `personalBackup.ts` (optional category pattern) and centralized `accountCleanup.ts` (`getUserExactLocalStorageKeys`) cleanly absorbed the new `wkly_habits_routines_${userId}` key.

## 2. New Habit & Routine Capabilities

- **Habits:** Create, edit, pause/resume, archive, delete; categories (`Health`, `Learning`, `Fitness`, `Personal`, `Productivity`, `Other`); flexible frequencies (`daily`, `weekdays` Mon–Sun, `weekly_target` 1–7×/week); optional preferred time, duration estimate, and in-app reminder preference toggle.
- **Routines:** Create, edit, delete, ordered steps (add, move up/down, remove, optional duration), scheduled weekdays, preferred time, enable/disable, and starter templates (`Morning Routine`, `Study Routine`, `Work Startup Routine`, `Evening Wind-Down`).
- **Dedicated `/routines` destination:** 4-tab layout (`Today's Habits`, `My Habits`, `My Routines`, `History`) with active routine session player.

## 3. Data Model & Persistence Design (`src/utils/habitsAndRoutines.ts`)

- Schema version `1` (`HABITS_ROUTINES_SCHEMA_VERSION`).
- Storage key: `wkly_habits_routines_${userId.trim()}` (returns `null` when logged out / blank ID).
- Entities: `Habit`, `HabitRecord`, `Routine`, `RoutineStep`, `RoutineSession`.
- `sanitizeHabitsRoutinesState(raw)` filters prototype-unsafe keys (`__proto__`, `constructor`, `prototype`), deduplicates habit/routine/step/session/record IDs, enforces unique `(habitId, date)` completion records, validates ISO calendar dates and `HH:mm` times, drops orphaned records/sessions, and tracks `invalidRecordCount`.

## 4. Habit Tracking & History Behavior

- Unique `(habitId, date)` constraint prevents duplicate records; corrections overwrite status in place (`recordHabitCompletion`).
- Deliberate `skipped` days are distinguished from `missed` past periods and neither penalize missed counts nor break streaks.
- Future dates and today (while pending) are never marked `missed`.
- Paused and archived habits are excluded from active daily obligations while preserving historical records.

## 5. Routine Execution Workflow

- Starting a routine creates (or resumes) an `in_progress` `RoutineSession`.
- Users can toggle individual steps, pause (preserving unfinished progress), or click **Finish Routine** without being forced to check every step.
- Completed sessions appear in the **History** tab and feed weekly Insights.

## 6. Planner & Focus Mode Integration

- **`/routines` route** wired in `App.tsx`, `AppShell.tsx` (compact desktop rail & mobile **More** menu), and `GlobalCommandPalette` (`Open Routines`).
- **Focus Mode reuse:** Each step in the Active Routine Session provides a **Focus** button that navigates directly to Wkly's existing `/focus` Focus Mode — no duplicate timer or session engine.
- **No duplicate tasks/blocks:** Habits and routines do not automatically create task rows or overwrite existing time blocks.

## 7. Insights Integration

- Added `computeWeeklyHabitInsights(state, weekStartStr, todayStr)` returning factual weekly completion rate, routine session counts, and concise observations (e.g., `"You completed Read 20 pages on 1 of its 1 scheduled days this week."`).
- Mounted compact **Habits & Routines Consistency** card on `/insights` (shown only when active habits or completed sessions exist).
- Excludes paused/archived habits, unscheduled days, and future dates; never fabricates scores.

## 8. Reminder Implementation & Limitations

- Habits store an explicit `reminderEnabled` boolean preference (disabled automatically in scheduling for paused/archived habits).
- Because Wkly's local architecture has no background push service worker/server cron for habits, reminders are represented as an opt-in in-app preference rather than claiming guaranteed background push delivery.

## 9. Backup & Restore Behavior

- Extended `src/utils/personalBackup.ts` with optional `'habitsAndRoutines'` category (`BackupCategory`, `PersonalBackupV1.data`, `BackupCategoryCounts`).
- Export includes only the active user's sanitized habits, records, routines, and sessions.
- Restore validates structures, rejects malformed types, enforces cross-account confirmation & active-user destination targeting, preserves existing habits/routines on legacy backups omitting `habitsAndRoutines`, supports both `merge` and `replace`, and snapshots `wkly_habits_routines_${userId}` for atomic rollback.
- `BackupRestoreSection.tsx` preview now displays `Habits` and `Routines` counts.

## 10. Account Deletion Integration

- Added `wkly_habits_routines_${userId}` to `getUserExactLocalStorageKeys` in `src/utils/accountCleanup.ts` (used by `Settings.tsx` `handleDeleteAccount`).
- Preserves other users' keys, Demo Mode keys, anonymous fallback keys, and unrelated browser storage.

## 11. Tests & Exact Results

- **New unit suite:** `src/utils/habitsAndRoutines.test.ts` (5 test groups covering frequency/weekday/paused/createdAt scheduling, completion dedup/correction/missed-vs-pending/removal, streak math with deliberate skips, routines/templates/sessions/weekly insights, persistence/isolation/malformed recovery/sanitization).
- **Extended unit suites:**
  - `src/utils/personalBackup.test.ts` — Test #10 (`habitsAndRoutines` export, isolation, restore, legacy preservation, validation).
  - `src/utils/accountCleanup.test.ts` — asserts target user `wkly_habits_routines_` removed and other user preserved.
- **Unit suite total:** **41 / 41 suites passed** (up from 40/40 in M162).

## 12. E2E Results

- Full Chromium Playwright E2E (`npx playwright test --project=chromium --retries=0 --workers=2 --reporter=list`):
  - **172 passed (2.3m), 0 failed, 0 skipped, 0 retries**

## 13. Responsive QA Results

Live 10-route × 9-viewport sweep (`320×640` through `1920×1080` across `/home`, `/inbox`, `/planner`, `/projects`, `/goals`, `/routines`, `/focus`, `/insights`, `/templates`, `/settings`):
- **90 / 90 horizontal overflow checks passed (`0` failures)**
- **0** console errors, **0** `pageerror` exceptions
- Verified live: Habit create & complete (`1/1 completed`), Morning Routine from template & Active Session player, `/home` **Today's Habits & Routines** card, and `/insights` **Habits & Routines Consistency** card (`100% (1/1)`).

## 14. Screenshot Evidence

All 5 screenshots inspected in `docs/frontend-audit/m163/`:
- `routines-today-1280.png` — Clean monochrome `/routines` workspace with `Today's Habits` (`1/1 completed`).
- `routines-session-1280.png` — Active Routine Session (`Morning Routine`) with ordered steps, `Focus`, `Pause`, and `Finish Routine`.
- `home-habits-1280.png` — Compact **Today's Habits & Routines** card on `/home`.
- `insights-habits-1280.png` — **Habits & Routines Consistency** card on `/insights` (`100% (1/1)` with factual observations).
- `routines-390.png` — Clean mobile `/routines` layout with zero overflow and bottom navigation.

## 15. Remaining Limitations

- **Hosted Supabase staging (external blocker):** Real hosted Auth/RLS/Edge Functions remain unverified (`ENOTFOUND`, no `.env.staging` / `.env.local`).
- **Habit reminders:** Stored as opt-in preferences; background push delivery requires external push/service-worker infrastructure not present in this local app.
- **Focus step prefill:** Clicking **Focus** on a routine step launches `/focus` directly without pre-filling the step title as a Focus task (keeps Focus history cleanly task-linked).

## 16. Git State & Repository Safety Confirmation

- `npm run ci:check`: **PASS** (`41/41` unit suites, `tsc --noEmit`, `eslint --max-warnings 0`, `vite build`, `staging:check 7/7`)
- `git diff --check`: **PASS**
- Original repository `/path/to/wkly`: **completely untouched**
- No commits, pushes, resets, cleans, or hosted Supabase operations performed.
- Stopping after M163.
