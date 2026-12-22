# M188.3 — Git Commit Manifest & Change Classification

**Date:** 2026-12-22
**Worktree:** `/path/to/wkly-preview`
**Status:** Manifest complete. No branches created, no files staged, no commits, no pushes.

---

## 1. Verified Repository State
- **HEAD:** `6171895a6aed8d367531a55de7a9f025e31d2b51` (detached HEAD, `0` ahead / `0` behind `origin/main`)
- **Remote `origin`:** `https://github.com/anurag-jaiswal-aj/wkly.git`
- **Staged files:** `0`
- **Modified tracked files:** `53`
- **Deleted files:** `0`
- **Untracked files:** `282` files (281 from M188.3 + `docs/product/M188_3_GIT_COMMIT_MANIFEST.md`)
- **Total classified files:** `335`

## 2. File Counts by Classification
| Classification | Count |
|---|---|
| `INCLUDE_CI` | 1 |
| `INCLUDE_PRODUCT` | 67 |
| `INCLUDE_TESTS` | 26 |
| `INCLUDE_DOCUMENTATION` | 36 |
| `EXCLUDE_GENERATED` | 205 |
| **Total** | **335** |

## 3. Security Review Findings
- **Secrets / Credentials:** `0` API keys, `0` Supabase service-role keys, `0` access tokens, and `0` database credentials found in `src/`, `tests/`, or `.env.staging.example`.
- **Environment Files:** `.env` is confirmed ignored by `.gitignore:27:.env` and excluded from the manifest. `.env.staging.example` contains only placeholder/template keys.
- **Local Machine Paths:** `src/lib/ephemeralHarnessGuards.test.ts:155-156` contains a benign mock test string (`"/path/to/user/pgdata"`) used to assert rejection of non-temporary Postgres data directories.

## 4. Product Dependency Review
- All `67` `INCLUDE_PRODUCT` files compile cleanly under `tsc --noEmit`, pass `eslint --max-warnings 0`, and bundle cleanly under `vite build`.
- All `26` `INCLUDE_TESTS` files correspond directly to the product modules and pass `npm run test:unit` (45/45 suites).
- `.github/workflows/ci.yml` (`INCLUDE_CI`) depends on `supabase/migrations/024_*.sql` already present in the repository.

## 5. Exact Proposed Commit Groups (130 files included)

### Commit 1 — `feat(product): sync M129.5–M187 product implementation` (67 files)
- `src/App.tsx`
- `src/components/BackupRestoreSection.tsx`
- `src/components/ConfirmDialog.tsx`
- `src/components/DailyPlanBar.tsx`
- `src/components/DayColumn.tsx`
- `src/components/DayView.tsx`
- `src/components/EmptyState.tsx`
- `src/components/ErrorBoundary.tsx`
- `src/components/FocusMode.tsx`
- `src/components/KeyboardShortcutsModal.tsx`
- `src/components/LoadingSpinner.tsx`
- `src/components/MonthView.tsx`
- `src/components/NotificationSettings.tsx`
- `src/components/OnboardingTour.tsx`
- `src/components/QuickAddTask.tsx`
- `src/components/StatsPanel.tsx`
- `src/components/TagPicker.tsx`
- `src/components/TaskCard.tsx`
- `src/components/TaskHistoryModal.tsx`
- `src/components/TaskModal.tsx`
- `src/components/TemplateLibraryModal.tsx`
- `src/components/TimeBlockedTimeline.tsx`
- `src/contexts/AuthContext.tsx`
- `src/contexts/TagsContext.tsx`
- `src/hooks/useOfflineQueue.ts`
- `src/hooks/useTaskSlices.ts`
- `src/hooks/useTasks.ts`
- `src/index.css`
- `src/lib/outboxRecovery.ts`
- `src/lib/supabase.ts`
- `src/pages/NotFound.tsx`
- `src/pages/Planner.tsx`
- `src/pages/Settings.tsx`
- `src/utils/naturalLanguageParser.ts`
- `src/utils/personalBackup.ts`
- `src/utils/reminderUtils.ts`
- `src/utils/taskTemplates.ts`
- `src/utils/timeBlocks.ts`
- `src/components/ActivityTimelineView.tsx`
- `src/components/AppShell.tsx`
- `src/components/CommandCenterModal.tsx`
- `src/components/GlobalCommandPalette.tsx`
- `src/components/GoalsView.tsx`
- `src/components/InboxModal.tsx`
- `src/components/ProjectsView.tsx`
- `src/components/RoutinesView.tsx`
- `src/components/SmartPlanningPanel.tsx`
- `src/components/UnifiedCalendarView.tsx`
- `src/components/WeeklyReviewModal.tsx`
- `src/components/WorkPreferencesSection.tsx`
- `src/components/ui/Button.tsx`
- `src/components/ui/Card.tsx`
- `src/components/ui/Checkbox.tsx`
- `src/components/ui/IconButton.tsx`
- `src/components/ui/index.ts`
- `src/hooks/useProjectTasks.ts`
- `src/utils/accountCleanup.ts`
- `src/utils/commandPalette.ts`
- `src/utils/dailyWorkspace.ts`
- `src/utils/habitsAndRoutines.ts`
- `src/utils/productivityIntelligence.ts`
- `src/utils/projectsAndGoals.ts`
- `src/utils/savedViews.ts`
- `src/utils/smartPlanner.ts`
- `src/utils/unifiedCalendar.ts`
- `src/utils/weeklyReview.ts`
- `src/utils/workPreferences.ts`

### Commit 2 — `test(e2e,unit): sync M129.5–M187 unit and E2E regression coverage` (26 files)
- `src/lib/offlineExecutor.test.ts`
- `src/lib/outboxRecovery.test.ts`
- `src/utils/naturalLanguageParser.test.ts`
- `src/utils/personalBackup.test.ts`
- `src/utils/reminderUtils.test.ts`
- `src/utils/taskTemplates.test.ts`
- `src/utils/timeBlocks.test.ts`
- `tests/e2e/accessibility-dnd-focus.spec.ts`
- `tests/e2e/accessibility.spec.ts`
- `tests/e2e/app.spec.ts`
- `tests/e2e/backup-restore.spec.ts`
- `tests/e2e/calendar-experience.spec.ts`
- `tests/e2e/dnd.spec.ts`
- `tests/e2e/time-blocked-planner.spec.ts`
- `src/utils/accountCleanup.test.ts`
- `src/utils/commandPalette.test.ts`
- `src/utils/dailyWorkspace.test.ts`
- `src/utils/habitsAndRoutines.test.ts`
- `src/utils/productivityIntelligence.test.ts`
- `src/utils/projectsAndGoals.test.ts`
- `src/utils/savedViews.test.ts`
- `src/utils/smartPlanner.test.ts`
- `src/utils/unifiedCalendar.test.ts`
- `src/utils/weeklyReview.test.ts`
- `src/utils/workPreferences.test.ts`
- `tests/e2e/demo-auth-recovery.spec.ts`

### Commit 3 — `docs(product,ci): sync M129.5–M188.2 reports, staging template, and CI migration glob` (37 files)
- `.github/workflows/ci.yml`
- `.env.staging.example`
- `docs/M155_STAGING_READINESS.md`
- `docs/accessibility/M177_ACCESSIBILITY_AUDIT.md`
- `docs/frontend-audit/M172_PRODUCT_WIDE_UX_AUDIT.md`
- `docs/frontend-audit/M174_CROSS_FEATURE_INTEGRATION_AUDIT.md`
- `docs/performance/M175_PRODUCT_PERFORMANCE_AUDIT.md`
- `docs/product/M179_1_ACTUAL_UI_TRANSFORMATION.md`
- `docs/product/M179_2_DEEP_UI_UX_TRANSFORMATION.md`
- `docs/product/M179_3_FINAL_PRODUCT_POLISH.md`
- `docs/product/M179_ULTIMATE_PRODUCT_REFINEMENT.md`
- `docs/product/M180_PRODUCT_EVOLUTION_AND_FEATURE_EXPANSION.md`
- `docs/product/M181_INTELLIGENT_PLANNING_AND_PRODUCTIVITY_INTELLIGENCE.md`
- `docs/product/M182_ADAPTIVE_SCHEDULING_AND_WEEKLY_REVIEW.md`
- `docs/product/M183_WEEKLY_REVIEW_PERSONALIZATION_AND_RECOVERY.md`
- `docs/product/M184_ADVANCED_PERSONAL_WORKSPACE.md`
- `docs/product/M185_ADVANCED_WORKSPACE_CAPABILITIES.md`
- `docs/product/M186_COMPLETE_SAVED_VIEWS_AND_GLOBAL_SEARCH.md`
- `docs/product/M187_ADVANCED_PROJECT_WORKSPACES.md`
- `docs/product/M188_1_GIT_SYNCHRONIZATION_PREFLIGHT.md`
- `docs/product/M188_2_GITHUB_SYNC_PREFLIGHT.md`
- `docs/product/M188_3_GIT_COMMIT_MANIFEST.md`
- `docs/product/M188_GITHUB_REPOSITORY_MAINTENANCE.md`
- `docs/release-readiness/M160_AUDIT_REPORT.md`
- `docs/release-readiness/M161_DATA_LIFECYCLE_REPORT.md`
- `docs/release-readiness/M162_PRODUCT_EXPERIENCE_REPORT.md`
- `docs/release-readiness/M163_ROUTINES_HABITS_REPORT.md`
- `docs/release-readiness/M164_PRODUCTIVITY_INTELLIGENCE_REPORT.md`
- `docs/release-readiness/M165_CALENDAR_LIFE_PLANNING_REPORT.md`
- `docs/release-readiness/M166_ADVANCED_PROJECT_GOAL_MANAGEMENT_REPORT.md`
- `docs/release-readiness/M167_PRODUCT_CONSOLIDATION_REPORT.md`
- `docs/release-readiness/M168_FINAL_PRODUCT_RELIABILITY_AUDIT.md`
- `docs/release-readiness/M169_HOSTED_STAGING_INTEGRATION_REPORT.md`
- `docs/release-readiness/M170_PRODUCT_EXPERIENCE_4_REPORT.md`
- `docs/release-readiness/M171_DAILY_PRODUCTIVITY_WORKSPACE_REPORT.md`
- `docs/release-readiness/M178_FINAL_RELEASE_CANDIDATE_AUDIT.md`
- `docs/reliability/M176_RELIABILITY_AUDIT.md`

## 6. Excluded Files (205 files)
All `205` excluded files are generated browser QA screenshots (`.png`) under `docs/frontend-audit/` (`EXCLUDE_GENERATED`). Keeping them out of Git avoids bloating repository history with binary images while preserving them locally in `/path/to/wkly-preview`.

## 7. Full Classification of All 334 Changed Files
| File Path | Status | Classification | Area | Milestone | Explanation | Depends On |
|---|---|---|---|---|---|---|
| `.github/workflows/ci.yml` | modified | `INCLUDE_CI` | CI | M169/M188 | Expands db-security migration replay glob to 02[0-4]_*.sql | Yes (migrations) |
| `src/App.tsx` | modified | `INCLUDE_PRODUCT` | Product | M129.5–M187 | Updated application source | Yes (src/) |
| `src/components/BackupRestoreSection.tsx` | modified | `INCLUDE_PRODUCT` | Product | M129.5–M187 | Updated application source | Yes (src/) |
| `src/components/ConfirmDialog.tsx` | modified | `INCLUDE_PRODUCT` | Product | M129.5–M187 | Updated application source | Yes (src/) |
| `src/components/DailyPlanBar.tsx` | modified | `INCLUDE_PRODUCT` | Product | M129.5–M187 | Updated application source | Yes (src/) |
| `src/components/DayColumn.tsx` | modified | `INCLUDE_PRODUCT` | Product | M129.5–M187 | Updated application source | Yes (src/) |
| `src/components/DayView.tsx` | modified | `INCLUDE_PRODUCT` | Product | M129.5–M187 | Updated application source | Yes (src/) |
| `src/components/EmptyState.tsx` | modified | `INCLUDE_PRODUCT` | Product | M129.5–M187 | Updated application source | Yes (src/) |
| `src/components/ErrorBoundary.tsx` | modified | `INCLUDE_PRODUCT` | Product | M129.5–M187 | Updated application source | Yes (src/) |
| `src/components/FocusMode.tsx` | modified | `INCLUDE_PRODUCT` | Product | M129.5–M187 | Updated application source | Yes (src/) |
| `src/components/KeyboardShortcutsModal.tsx` | modified | `INCLUDE_PRODUCT` | Product | M129.5–M187 | Updated application source | Yes (src/) |
| `src/components/LoadingSpinner.tsx` | modified | `INCLUDE_PRODUCT` | Product | M129.5–M187 | Updated application source | Yes (src/) |
| `src/components/MonthView.tsx` | modified | `INCLUDE_PRODUCT` | Product | M129.5–M187 | Updated application source | Yes (src/) |
| `src/components/NotificationSettings.tsx` | modified | `INCLUDE_PRODUCT` | Product | M129.5–M187 | Updated application source | Yes (src/) |
| `src/components/OnboardingTour.tsx` | modified | `INCLUDE_PRODUCT` | Product | M129.5–M187 | Updated application source | Yes (src/) |
| `src/components/QuickAddTask.tsx` | modified | `INCLUDE_PRODUCT` | Product | M129.5–M187 | Updated application source | Yes (src/) |
| `src/components/StatsPanel.tsx` | modified | `INCLUDE_PRODUCT` | Product | M129.5–M187 | Updated application source | Yes (src/) |
| `src/components/TagPicker.tsx` | modified | `INCLUDE_PRODUCT` | Product | M129.5–M187 | Updated application source | Yes (src/) |
| `src/components/TaskCard.tsx` | modified | `INCLUDE_PRODUCT` | Product | M129.5–M187 | Updated application source | Yes (src/) |
| `src/components/TaskHistoryModal.tsx` | modified | `INCLUDE_PRODUCT` | Product | M129.5–M187 | Updated application source | Yes (src/) |
| `src/components/TaskModal.tsx` | modified | `INCLUDE_PRODUCT` | Product | M129.5–M187 | Updated application source | Yes (src/) |
| `src/components/TemplateLibraryModal.tsx` | modified | `INCLUDE_PRODUCT` | Product | M129.5–M187 | Updated application source | Yes (src/) |
| `src/components/TimeBlockedTimeline.tsx` | modified | `INCLUDE_PRODUCT` | Product | M129.5–M187 | Updated application source | Yes (src/) |
| `src/contexts/AuthContext.tsx` | modified | `INCLUDE_PRODUCT` | Product | M129.5–M187 | Updated application source | Yes (src/) |
| `src/contexts/TagsContext.tsx` | modified | `INCLUDE_PRODUCT` | Product | M129.5–M187 | Updated application source | Yes (src/) |
| `src/hooks/useOfflineQueue.ts` | modified | `INCLUDE_PRODUCT` | Product | M129.5–M187 | Updated application source | Yes (src/) |
| `src/hooks/useTaskSlices.ts` | modified | `INCLUDE_PRODUCT` | Product | M129.5–M187 | Updated application source | Yes (src/) |
| `src/hooks/useTasks.ts` | modified | `INCLUDE_PRODUCT` | Product | M129.5–M187 | Updated application source | Yes (src/) |
| `src/index.css` | modified | `INCLUDE_PRODUCT` | Product | M129.5–M187 | Updated application source | Yes (src/) |
| `src/lib/offlineExecutor.test.ts` | modified | `INCLUDE_TESTS` | Tests | M129.5–M187 | Updated unit/E2E regression test | Yes (src/) |
| `src/lib/outboxRecovery.test.ts` | modified | `INCLUDE_TESTS` | Tests | M129.5–M187 | Updated unit/E2E regression test | Yes (src/) |
| `src/lib/outboxRecovery.ts` | modified | `INCLUDE_PRODUCT` | Product | M129.5–M187 | Updated application source | Yes (src/) |
| `src/lib/supabase.ts` | modified | `INCLUDE_PRODUCT` | Product | M129.5–M187 | Updated application source | Yes (src/) |
| `src/pages/NotFound.tsx` | modified | `INCLUDE_PRODUCT` | Product | M129.5–M187 | Updated application source | Yes (src/) |
| `src/pages/Planner.tsx` | modified | `INCLUDE_PRODUCT` | Product | M129.5–M187 | Updated application source | Yes (src/) |
| `src/pages/Settings.tsx` | modified | `INCLUDE_PRODUCT` | Product | M129.5–M187 | Updated application source | Yes (src/) |
| `src/utils/naturalLanguageParser.test.ts` | modified | `INCLUDE_TESTS` | Tests | M129.5–M187 | Updated unit/E2E regression test | Yes (src/) |
| `src/utils/naturalLanguageParser.ts` | modified | `INCLUDE_PRODUCT` | Product | M129.5–M187 | Updated application source | Yes (src/) |
| `src/utils/personalBackup.test.ts` | modified | `INCLUDE_TESTS` | Tests | M129.5–M187 | Updated unit/E2E regression test | Yes (src/) |
| `src/utils/personalBackup.ts` | modified | `INCLUDE_PRODUCT` | Product | M129.5–M187 | Updated application source | Yes (src/) |
| `src/utils/reminderUtils.test.ts` | modified | `INCLUDE_TESTS` | Tests | M129.5–M187 | Updated unit/E2E regression test | Yes (src/) |
| `src/utils/reminderUtils.ts` | modified | `INCLUDE_PRODUCT` | Product | M129.5–M187 | Updated application source | Yes (src/) |
| `src/utils/taskTemplates.test.ts` | modified | `INCLUDE_TESTS` | Tests | M129.5–M187 | Updated unit/E2E regression test | Yes (src/) |
| `src/utils/taskTemplates.ts` | modified | `INCLUDE_PRODUCT` | Product | M129.5–M187 | Updated application source | Yes (src/) |
| `src/utils/timeBlocks.test.ts` | modified | `INCLUDE_TESTS` | Tests | M129.5–M187 | Updated unit/E2E regression test | Yes (src/) |
| `src/utils/timeBlocks.ts` | modified | `INCLUDE_PRODUCT` | Product | M129.5–M187 | Updated application source | Yes (src/) |
| `tests/e2e/accessibility-dnd-focus.spec.ts` | modified | `INCLUDE_TESTS` | Tests | M129.5–M187 | Updated unit/E2E regression test | Yes (src/) |
| `tests/e2e/accessibility.spec.ts` | modified | `INCLUDE_TESTS` | Tests | M129.5–M187 | Updated unit/E2E regression test | Yes (src/) |
| `tests/e2e/app.spec.ts` | modified | `INCLUDE_TESTS` | Tests | M129.5–M187 | Updated unit/E2E regression test | Yes (src/) |
| `tests/e2e/backup-restore.spec.ts` | modified | `INCLUDE_TESTS` | Tests | M129.5–M187 | Updated unit/E2E regression test | Yes (src/) |
| `tests/e2e/calendar-experience.spec.ts` | modified | `INCLUDE_TESTS` | Tests | M129.5–M187 | Updated unit/E2E regression test | Yes (src/) |
| `tests/e2e/dnd.spec.ts` | modified | `INCLUDE_TESTS` | Tests | M129.5–M187 | Updated unit/E2E regression test | Yes (src/) |
| `tests/e2e/time-blocked-planner.spec.ts` | modified | `INCLUDE_TESTS` | Tests | M129.5–M187 | Updated unit/E2E regression test | Yes (src/) |
| `.env.staging.example` | untracked | `INCLUDE_DOCUMENTATION` | Staging | M147/M155 | Sanitized staging environment variable template | No |
| `docs/M155_STAGING_READINESS.md` | untracked | `INCLUDE_DOCUMENTATION` | Docs | M129.5–M188.2 | Milestone audit, product, or release-readiness report | No |
| `docs/accessibility/M177_ACCESSIBILITY_AUDIT.md` | untracked | `INCLUDE_DOCUMENTATION` | Docs | M129.5–M188.2 | Milestone audit, product, or release-readiness report | No |
| `docs/frontend-audit/M172_PRODUCT_WIDE_UX_AUDIT.md` | untracked | `INCLUDE_DOCUMENTATION` | Docs | M129.5–M188.2 | Milestone audit, product, or release-readiness report | No |
| `docs/frontend-audit/M174_CROSS_FEATURE_INTEGRATION_AUDIT.md` | untracked | `INCLUDE_DOCUMENTATION` | Docs | M129.5–M188.2 | Milestone audit, product, or release-readiness report | No |
| `docs/frontend-audit/m130-qa/desktop-1440x900-01-landing.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m130-qa/desktop-1440x900-02-planner.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m130-qa/desktop-1440x900-03-settings.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m130-qa/laptop-1280x800-01-landing.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m130-qa/laptop-1280x800-02-planner.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m130-qa/laptop-1280x800-03-settings.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m130-qa/mobile-390x844-01-landing.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m130-qa/mobile-390x844-02-planner.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m130-qa/mobile-390x844-03-settings.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m130-qa/narrow-360x800-01-landing.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m130-qa/narrow-360x800-02-planner.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m130-qa/narrow-360x800-03-settings.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m130-qa/tablet-768x1024-01-landing.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m130-qa/tablet-768x1024-02-planner.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m130-qa/tablet-768x1024-03-settings.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m132-2-after/week-1440x900.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m132-2-after/week-390x844.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m132-2-after/week-768x1024.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m132-after/1024x768-week.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m132-after/1280x800-week.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m132-after/1440x900-week.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m132-after/360x800-week.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m132-after/390x844-week.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m132-after/768x1024-week.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m132-before/01-planner-week-1440.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m132-before/02-planner-day-1440.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m132-before/03-planner-month-1440.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m139-2/planner-day-1440x900.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m139-2/planner-day-390x844.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m139-2/planner-mobile-filters-open-360x800.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m139-2/planner-mobile-filters-open-390x844.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m139-2/planner-month-1440x900.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m139-2/planner-month-390x844.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m139-2/planner-week-1024x768.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m139-2/planner-week-1440x900.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m139-2/planner-week-360x800.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m139-2/planner-week-390x844.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m139-2/planner-week-768x1024.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m140/planner-day-1440x900.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m140/planner-mobile-filters-open-360x800.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m140/planner-mobile-filters-open-390x844.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m140/planner-month-1440x900.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m140/planner-week-1024x768.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m140/planner-week-1440x900.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m140/planner-week-360x800.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m140/planner-week-390x844.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m140/planner-week-768x1024.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m140/settings-1440x900.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m140/settings-360x800.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m140/settings-390x844.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m140/stats-panel-1440x900.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m140/stats-panel-360x800.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m140/task-modal-1440x900.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m140/template-modal-1440x900.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m140/timeline-modal-1440x900.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m141/daily-plan-1440x900.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m141/daily-plan-360x800.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m141/focus-mode-1440x900.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m141/focus-mode-390x844.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m141/onboarding-1440x900.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m141/onboarding-390x844.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m141/planner-week-1440x900.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m141/tag-picker-1440x900.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m146/landing-1440x900.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m146/planner-week-1440x900.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m146/planner-week-360x800.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m154/goal-workspace-1280.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m154/goal-workspace-390.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m154/goals-list-1280.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m154/goals-list-390.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m154/home-milestones-1280.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m154/home-milestones-390.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m154/planner-project-filter-1280.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m154/planner-project-filter-390.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m154/project-template-preview-1280.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m154/project-workspace-1280.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m154/project-workspace-390.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m154/projects-list-1280.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m154/projects-list-390.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m154/task-modal-project-1280.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m154/task-modal-project-390.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m155-2/planner-pill-1280.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m155-2/planner-pill-390.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m155-2/project-0-of-5-1280.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m155-2/project-1-of-5-1280.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m155-2/task-modal-project-1280.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m155/planner-pill-1280.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m155/project-workspace-1280.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m155/project-workspace-390.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m156/command-center-1280.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m156/command-center-320.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m156/focus-1440.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m156/goals-320.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m156/home-1440.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m156/home-320.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m156/insights-1440.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m156/planner-1440.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m156/planner-320.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m156/planner-day-1280.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m156/planner-month-1280.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m156/planner-week-1280.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m156/projects-320.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m156/settings-320.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m156/templates-1440.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m157/insights-smart-planning-1280.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m157/insights-smart-planning-390.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m157/settings-command-center-1280.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m158/insights-adaptive-1280.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m158/work-preferences-1280.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m158/work-preferences-390.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m160/command-palette-1280.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m160/focus-1280.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m160/goals-1280.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m160/home-1280.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m160/inbox-390.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m160/insights-1280.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m160/landing-1280.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m160/planner-1280.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m160/planner-390.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m160/projects-1280.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m160/settings-1280.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m161/goals-restored-1280.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m161/home-restored-1280.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m161/projects-restored-1280.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m161/settings-390.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m161/settings-backup-preview-1280.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m162/command-palette-1280.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m162/command-palette-empty-1280.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m162/home-1280.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m162/home-390.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m162/insights-1280.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m162/quickadd-nlp-1280.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m163/home-habits-1280.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m163/insights-habits-1280.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m163/routines-390.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m163/routines-session-1280.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m163/routines-today-1280.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m164/activity-390.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m164/activity-timeline-1280.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m164/home-next-action-1280.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m164/insights-intelligence-1280.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m165/calendar-390.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m165/calendar-day-1280.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m165/calendar-month-1280.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m165/calendar-week-1280.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m166-1/projects-unblocked-1280.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m166/projects-390.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m166/projects-dependencies-1280.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m167/projects-milestone-timeline-1280.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m167/taskmodal-dependencies-1280.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m168/calendar-390.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m168/home-1280.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m170-1/home-desktop.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m171-3/home-1280x720.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m171-3/home-1440x900.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m171-3/home-390x844.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m171-3/home-768x1024.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m172/activity-1280x720.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m172/activity-390x844.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m172/calendar-1280x720.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m172/calendar-390x844.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m172/focus-1280x720.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m172/focus-390x844.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m172/goals-1280x720.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m172/goals-390x844.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m172/home-1280x720.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m172/home-390x844.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m172/inbox-1280x720.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m172/inbox-390x844.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m172/insights-1280x720.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m172/insights-390x844.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m172/planner-1280x720.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m172/planner-390x844.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m172/projects-1280x720.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m172/projects-390x844.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m172/routines-1280x720.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m172/routines-390x844.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m172/settings-1280x720.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m172/settings-390x844.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m172/templates-1280x720.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m172/templates-390x844.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m179/activity-1440x900.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m179/activity-390x844.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m179/calendar-1440x900.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m179/calendar-390x844.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m179/focus-1440x900.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m179/focus-390x844.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m179/goals-1440x900.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m179/goals-390x844.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m179/home-1440x900.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m179/home-390x844.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m179/inbox-1440x900.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m179/inbox-390x844.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m179/insights-1440x900.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m179/insights-390x844.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m179/planner-1440x900.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m179/planner-390x844.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m179/projects-1440x900.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m179/projects-390x844.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m179/routines-1440x900.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m179/routines-390x844.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m179/settings-1440x900.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m179/settings-390x844.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m179/templates-1440x900.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/frontend-audit/m179/templates-390x844.png` | untracked | `EXCLUDE_GENERATED` | QA Artifacts | M130–M179 | Generated browser QA screenshot | No |
| `docs/performance/M175_PRODUCT_PERFORMANCE_AUDIT.md` | untracked | `INCLUDE_DOCUMENTATION` | Docs | M129.5–M188.2 | Milestone audit, product, or release-readiness report | No |
| `docs/product/M179_1_ACTUAL_UI_TRANSFORMATION.md` | untracked | `INCLUDE_DOCUMENTATION` | Docs | M129.5–M188.2 | Milestone audit, product, or release-readiness report | No |
| `docs/product/M179_2_DEEP_UI_UX_TRANSFORMATION.md` | untracked | `INCLUDE_DOCUMENTATION` | Docs | M129.5–M188.2 | Milestone audit, product, or release-readiness report | No |
| `docs/product/M179_3_FINAL_PRODUCT_POLISH.md` | untracked | `INCLUDE_DOCUMENTATION` | Docs | M129.5–M188.2 | Milestone audit, product, or release-readiness report | No |
| `docs/product/M179_ULTIMATE_PRODUCT_REFINEMENT.md` | untracked | `INCLUDE_DOCUMENTATION` | Docs | M129.5–M188.2 | Milestone audit, product, or release-readiness report | No |
| `docs/product/M180_PRODUCT_EVOLUTION_AND_FEATURE_EXPANSION.md` | untracked | `INCLUDE_DOCUMENTATION` | Docs | M129.5–M188.2 | Milestone audit, product, or release-readiness report | No |
| `docs/product/M181_INTELLIGENT_PLANNING_AND_PRODUCTIVITY_INTELLIGENCE.md` | untracked | `INCLUDE_DOCUMENTATION` | Docs | M129.5–M188.2 | Milestone audit, product, or release-readiness report | No |
| `docs/product/M182_ADAPTIVE_SCHEDULING_AND_WEEKLY_REVIEW.md` | untracked | `INCLUDE_DOCUMENTATION` | Docs | M129.5–M188.2 | Milestone audit, product, or release-readiness report | No |
| `docs/product/M183_WEEKLY_REVIEW_PERSONALIZATION_AND_RECOVERY.md` | untracked | `INCLUDE_DOCUMENTATION` | Docs | M129.5–M188.2 | Milestone audit, product, or release-readiness report | No |
| `docs/product/M184_ADVANCED_PERSONAL_WORKSPACE.md` | untracked | `INCLUDE_DOCUMENTATION` | Docs | M129.5–M188.2 | Milestone audit, product, or release-readiness report | No |
| `docs/product/M185_ADVANCED_WORKSPACE_CAPABILITIES.md` | untracked | `INCLUDE_DOCUMENTATION` | Docs | M129.5–M188.2 | Milestone audit, product, or release-readiness report | No |
| `docs/product/M186_COMPLETE_SAVED_VIEWS_AND_GLOBAL_SEARCH.md` | untracked | `INCLUDE_DOCUMENTATION` | Docs | M129.5–M188.2 | Milestone audit, product, or release-readiness report | No |
| `docs/product/M187_ADVANCED_PROJECT_WORKSPACES.md` | untracked | `INCLUDE_DOCUMENTATION` | Docs | M129.5–M188.2 | Milestone audit, product, or release-readiness report | No |
| `docs/product/M188_1_GIT_SYNCHRONIZATION_PREFLIGHT.md` | untracked | `INCLUDE_DOCUMENTATION` | Docs | M129.5–M188.2 | Milestone audit, product, or release-readiness report | No |
| `docs/product/M188_2_GITHUB_SYNC_PREFLIGHT.md` | untracked | `INCLUDE_DOCUMENTATION` | Docs | M129.5–M188.2 | Milestone audit, product, or release-readiness report | No |
| `docs/product/M188_GITHUB_REPOSITORY_MAINTENANCE.md` | untracked | `INCLUDE_DOCUMENTATION` | Docs | M129.5–M188.2 | Milestone audit, product, or release-readiness report | No |
| `docs/release-readiness/M160_AUDIT_REPORT.md` | untracked | `INCLUDE_DOCUMENTATION` | Docs | M129.5–M188.2 | Milestone audit, product, or release-readiness report | No |
| `docs/release-readiness/M161_DATA_LIFECYCLE_REPORT.md` | untracked | `INCLUDE_DOCUMENTATION` | Docs | M129.5–M188.2 | Milestone audit, product, or release-readiness report | No |
| `docs/release-readiness/M162_PRODUCT_EXPERIENCE_REPORT.md` | untracked | `INCLUDE_DOCUMENTATION` | Docs | M129.5–M188.2 | Milestone audit, product, or release-readiness report | No |
| `docs/release-readiness/M163_ROUTINES_HABITS_REPORT.md` | untracked | `INCLUDE_DOCUMENTATION` | Docs | M129.5–M188.2 | Milestone audit, product, or release-readiness report | No |
| `docs/release-readiness/M164_PRODUCTIVITY_INTELLIGENCE_REPORT.md` | untracked | `INCLUDE_DOCUMENTATION` | Docs | M129.5–M188.2 | Milestone audit, product, or release-readiness report | No |
| `docs/release-readiness/M165_CALENDAR_LIFE_PLANNING_REPORT.md` | untracked | `INCLUDE_DOCUMENTATION` | Docs | M129.5–M188.2 | Milestone audit, product, or release-readiness report | No |
| `docs/release-readiness/M166_ADVANCED_PROJECT_GOAL_MANAGEMENT_REPORT.md` | untracked | `INCLUDE_DOCUMENTATION` | Docs | M129.5–M188.2 | Milestone audit, product, or release-readiness report | No |
| `docs/release-readiness/M167_PRODUCT_CONSOLIDATION_REPORT.md` | untracked | `INCLUDE_DOCUMENTATION` | Docs | M129.5–M188.2 | Milestone audit, product, or release-readiness report | No |
| `docs/release-readiness/M168_FINAL_PRODUCT_RELIABILITY_AUDIT.md` | untracked | `INCLUDE_DOCUMENTATION` | Docs | M129.5–M188.2 | Milestone audit, product, or release-readiness report | No |
| `docs/release-readiness/M169_HOSTED_STAGING_INTEGRATION_REPORT.md` | untracked | `INCLUDE_DOCUMENTATION` | Docs | M129.5–M188.2 | Milestone audit, product, or release-readiness report | No |
| `docs/release-readiness/M170_PRODUCT_EXPERIENCE_4_REPORT.md` | untracked | `INCLUDE_DOCUMENTATION` | Docs | M129.5–M188.2 | Milestone audit, product, or release-readiness report | No |
| `docs/release-readiness/M171_DAILY_PRODUCTIVITY_WORKSPACE_REPORT.md` | untracked | `INCLUDE_DOCUMENTATION` | Docs | M129.5–M188.2 | Milestone audit, product, or release-readiness report | No |
| `docs/release-readiness/M178_FINAL_RELEASE_CANDIDATE_AUDIT.md` | untracked | `INCLUDE_DOCUMENTATION` | Docs | M129.5–M188.2 | Milestone audit, product, or release-readiness report | No |
| `docs/reliability/M176_RELIABILITY_AUDIT.md` | untracked | `INCLUDE_DOCUMENTATION` | Docs | M129.5–M188.2 | Milestone audit, product, or release-readiness report | No |
| `src/components/ActivityTimelineView.tsx` | untracked | `INCLUDE_PRODUCT` | Product | M129.5–M187 | New application module | Yes (src/) |
| `src/components/AppShell.tsx` | untracked | `INCLUDE_PRODUCT` | Product | M129.5–M187 | New application module | Yes (src/) |
| `src/components/CommandCenterModal.tsx` | untracked | `INCLUDE_PRODUCT` | Product | M129.5–M187 | New application module | Yes (src/) |
| `src/components/GlobalCommandPalette.tsx` | untracked | `INCLUDE_PRODUCT` | Product | M129.5–M187 | New application module | Yes (src/) |
| `src/components/GoalsView.tsx` | untracked | `INCLUDE_PRODUCT` | Product | M129.5–M187 | New application module | Yes (src/) |
| `src/components/InboxModal.tsx` | untracked | `INCLUDE_PRODUCT` | Product | M129.5–M187 | New application module | Yes (src/) |
| `src/components/ProjectsView.tsx` | untracked | `INCLUDE_PRODUCT` | Product | M129.5–M187 | New application module | Yes (src/) |
| `src/components/RoutinesView.tsx` | untracked | `INCLUDE_PRODUCT` | Product | M129.5–M187 | New application module | Yes (src/) |
| `src/components/SmartPlanningPanel.tsx` | untracked | `INCLUDE_PRODUCT` | Product | M129.5–M187 | New application module | Yes (src/) |
| `src/components/UnifiedCalendarView.tsx` | untracked | `INCLUDE_PRODUCT` | Product | M129.5–M187 | New application module | Yes (src/) |
| `src/components/WeeklyReviewModal.tsx` | untracked | `INCLUDE_PRODUCT` | Product | M129.5–M187 | New application module | Yes (src/) |
| `src/components/WorkPreferencesSection.tsx` | untracked | `INCLUDE_PRODUCT` | Product | M129.5–M187 | New application module | Yes (src/) |
| `src/components/ui/Button.tsx` | untracked | `INCLUDE_PRODUCT` | Product | M129.5–M187 | New application module | Yes (src/) |
| `src/components/ui/Card.tsx` | untracked | `INCLUDE_PRODUCT` | Product | M129.5–M187 | New application module | Yes (src/) |
| `src/components/ui/Checkbox.tsx` | untracked | `INCLUDE_PRODUCT` | Product | M129.5–M187 | New application module | Yes (src/) |
| `src/components/ui/IconButton.tsx` | untracked | `INCLUDE_PRODUCT` | Product | M129.5–M187 | New application module | Yes (src/) |
| `src/components/ui/index.ts` | untracked | `INCLUDE_PRODUCT` | Product | M129.5–M187 | New application module | Yes (src/) |
| `src/hooks/useProjectTasks.ts` | untracked | `INCLUDE_PRODUCT` | Product | M129.5–M187 | New application module | Yes (src/) |
| `src/utils/accountCleanup.test.ts` | untracked | `INCLUDE_TESTS` | Tests | M129.5–M187 | New unit/E2E regression test | Yes (src/) |
| `src/utils/accountCleanup.ts` | untracked | `INCLUDE_PRODUCT` | Product | M129.5–M187 | New application module | Yes (src/) |
| `src/utils/commandPalette.test.ts` | untracked | `INCLUDE_TESTS` | Tests | M129.5–M187 | New unit/E2E regression test | Yes (src/) |
| `src/utils/commandPalette.ts` | untracked | `INCLUDE_PRODUCT` | Product | M129.5–M187 | New application module | Yes (src/) |
| `src/utils/dailyWorkspace.test.ts` | untracked | `INCLUDE_TESTS` | Tests | M129.5–M187 | New unit/E2E regression test | Yes (src/) |
| `src/utils/dailyWorkspace.ts` | untracked | `INCLUDE_PRODUCT` | Product | M129.5–M187 | New application module | Yes (src/) |
| `src/utils/habitsAndRoutines.test.ts` | untracked | `INCLUDE_TESTS` | Tests | M129.5–M187 | New unit/E2E regression test | Yes (src/) |
| `src/utils/habitsAndRoutines.ts` | untracked | `INCLUDE_PRODUCT` | Product | M129.5–M187 | New application module | Yes (src/) |
| `src/utils/productivityIntelligence.test.ts` | untracked | `INCLUDE_TESTS` | Tests | M129.5–M187 | New unit/E2E regression test | Yes (src/) |
| `src/utils/productivityIntelligence.ts` | untracked | `INCLUDE_PRODUCT` | Product | M129.5–M187 | New application module | Yes (src/) |
| `src/utils/projectsAndGoals.test.ts` | untracked | `INCLUDE_TESTS` | Tests | M129.5–M187 | New unit/E2E regression test | Yes (src/) |
| `src/utils/projectsAndGoals.ts` | untracked | `INCLUDE_PRODUCT` | Product | M129.5–M187 | New application module | Yes (src/) |
| `src/utils/savedViews.test.ts` | untracked | `INCLUDE_TESTS` | Tests | M129.5–M187 | New unit/E2E regression test | Yes (src/) |
| `src/utils/savedViews.ts` | untracked | `INCLUDE_PRODUCT` | Product | M129.5–M187 | New application module | Yes (src/) |
| `src/utils/smartPlanner.test.ts` | untracked | `INCLUDE_TESTS` | Tests | M129.5–M187 | New unit/E2E regression test | Yes (src/) |
| `src/utils/smartPlanner.ts` | untracked | `INCLUDE_PRODUCT` | Product | M129.5–M187 | New application module | Yes (src/) |
| `src/utils/unifiedCalendar.test.ts` | untracked | `INCLUDE_TESTS` | Tests | M129.5–M187 | New unit/E2E regression test | Yes (src/) |
| `src/utils/unifiedCalendar.ts` | untracked | `INCLUDE_PRODUCT` | Product | M129.5–M187 | New application module | Yes (src/) |
| `src/utils/weeklyReview.test.ts` | untracked | `INCLUDE_TESTS` | Tests | M129.5–M187 | New unit/E2E regression test | Yes (src/) |
| `src/utils/weeklyReview.ts` | untracked | `INCLUDE_PRODUCT` | Product | M129.5–M187 | New application module | Yes (src/) |
| `src/utils/workPreferences.test.ts` | untracked | `INCLUDE_TESTS` | Tests | M129.5–M187 | New unit/E2E regression test | Yes (src/) |
| `src/utils/workPreferences.ts` | untracked | `INCLUDE_PRODUCT` | Product | M129.5–M187 | New application module | Yes (src/) |
| `tests/e2e/demo-auth-recovery.spec.ts` | untracked | `INCLUDE_TESTS` | Tests | M129.5–M187 | New unit/E2E regression test | Yes (src/) |

## 8. Remaining Uncertainties & Recommended Next Action
- **Uncertainties:** None. Every file is accounted for and verified.
- **Recommended Next Action:** Upon explicit user authorization, create branch `feat/m188-product-sync` from `6171895`, stage and commit the 3 exact file groups above (using explicit file paths, never `git add .`), and push to `origin`.
