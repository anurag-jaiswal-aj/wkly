# M162 — Wkly Personal Productivity Experience 3.0 Report

- **Date:** 2026-12-20
- **Worktree:** `/path/to/wkly-preview` (detached HEAD: `6171895a6aed8d367531a55de7a9f025e31d2b51`)
- **Original repository:** `/path/to/wkly` (untouched)
- **Screenshot evidence:** `docs/frontend-audit/m162/` (6 screenshots, all inspected)

---

## 1. Initial Product Experience Findings

Three parallel read-only specialist audits (`Home & Insights`, `NLP & QuickAdd`, `Global Command Palette`) surfaced the highest-leverage workflow gaps:
- **Home (`CommandCenterModal.tsx`):** Missing daily capacity/workload context, missing today's scheduled time-blocks view, no `Scheduled` badge or duration estimate hint on open tasks, and no bulk `Move all to Today` action for overdue items.
- **Task Capture (`naturalLanguageParser.ts` + `QuickAddTask.tsx`):** Did not parse task durations (`60m`, `1h 30m`, `1.5h`, `45 mins`), did not distinguish implicit default dates vs explicit parsed dates in the preview card, and had a subtle ordering edge case where explicit `"today"` could be overwritten by a subsequent numeric date pattern.
- **Insights (`SmartPlanningPanel.tsx` + `smartPlanner.ts`):** Displayed raw metrics and suggestions without concise, strictly data-backed observations summarizing overloaded days, unscheduled high-priority tasks, and strongest completion days.
- **Global Command Palette (`GlobalCommandPalette.tsx`):** Lacked `Home`/`End` navigation, `scrollIntoView` on active options, `role="combobox"` / `aria-activedescendant` / `aria-live` semantics, inline clear (`×`) button, secondary `item.description` line, category item counts, and interactive empty-state recovery chips.

---

## 2. Features & Workflows Improved

1. **Intelligent Task Capture (Duration + Date Intent):**
   - Deterministic local duration parsing (`1h 30m`, `1h30m`, `1.5h`, `2 hours`, `60m`, `45 mins`, `for 30 minutes`, bounded `1..480` min) with `formatParsedDuration`.
   - Fixed explicit `"today"` date guard (`if (!hasExplicitDate)`).
   - Live `~1h` duration badge and `(default)` implicit-date indicator in `QuickAddTask.tsx` preview card.
   - Wired parsed `durationMinutes` straight into `setTaskEstimates` / `setTaskEstimate` in `Planner.tsx`.
2. **Unified Today Experience (`/home`):**
   - Compact monochrome **Daily Capacity** bar (`0m planned / 6h capacity`, `Over capacity` pill) powered directly by `computeSmartDailyCapacity` and `getAvailableWorkingMinutes`.
   - **Today's Schedule** strip showing today's time blocks chronologically with clock range, task title, `Focus` button, and `Open timeline` link.
   - `Scheduled` badge and `~Xm` estimate hint on `Today's Open Tasks`.
   - Bulk **`Move all to Today`** button when more than 1 overdue task needs attention.
3. **Actionable Insights (`/insights`):**
   - Added pure `computePlanningInsights(workload, unscheduledHighPriorityCount)` returning up to 3 strictly data-backed observations (overloaded days, unscheduled high-priority tasks, strongest completion day, or honest no-data message when empty).
4. **Global Command Palette (`Cmd/Ctrl+K`):**
   - Added `Home`/`End` jumps, `scrollIntoView({ block: 'nearest' })`, `role="combobox"`, `aria-expanded`, `aria-activedescendant`, `role="group"` / `aria-labelledby`, `aria-live="polite"` labeled count (`16 commands` / `0 commands`).
   - Added inline clear (`×`) button, category header item counts, `item.description` secondary row text, and interactive no-results suggestion chips (`Planner`, `Projects`, `Goals`, `Focus`, `New Task`, `Clear search`).

---

## 3. Files Created & Modified

### Modified
- `src/utils/naturalLanguageParser.ts`
- `src/utils/naturalLanguageParser.test.ts`
- `src/components/QuickAddTask.tsx`
- `src/pages/Planner.tsx`
- `src/components/CommandCenterModal.tsx`
- `src/utils/smartPlanner.ts`
- `src/utils/smartPlanner.test.ts`
- `src/components/SmartPlanningPanel.tsx`
- `src/components/GlobalCommandPalette.tsx`

### Created
- `docs/frontend-audit/m162/*.png` (6 screenshots)
- `docs/release-readiness/M162_PRODUCT_EXPERIENCE_REPORT.md`

---

## 4. Important Architectural Decisions

- Zero duplicate calculation engines: Home reuses `computeSmartDailyCapacity` (`smartPlanner.ts`) and `getAvailableWorkingMinutes` (`workPreferences.ts`).
- Zero external APIs or LLM dependencies: NLP duration parsing is 100% deterministic local regex parsing bounded to `1..480` minutes.
- Zero fabricated scores/percentages: `computePlanningInsights` only emits factual statements backed by real task, capacity, and completion counts.
- Strictly minimalist monochrome design tokens matching the existing landing page (no blue/indigo accents, no gradients, no extra card nesting).

---

## 5. New Functionality & 6. Existing Functionality Reused

- **New:** `formatParsedDuration`, `durationMinutes` parsing, `computePlanningInsights`, Home `Daily Capacity` bar & `Today's Schedule` strip, bulk `Move all to Today`, Command Palette `combobox` semantics + recovery chips.
- **Reused:** `setTaskEstimate`, `computeSmartDailyCapacity`, `computeWeeklyWorkload`, `getAvailableWorkingMinutes`, `useModalFocusTrap`, `Checkbox`, `Button`, `Card`, `formatFocusedDuration`.

---

## 7. Tests Added

- **`src/utils/naturalLanguageParser.test.ts`:** compound (`1h 30m`), decimal (`1.5h`), single-unit (`60m`, `45 mins`), leading `for`, time-vs-duration non-collision (`10am`), `formatParsedDuration`, and explicit `"today"` precedence over `MM/DD`.
- **`src/utils/smartPlanner.test.ts`:** Test #6 covering `computePlanningInsights` across empty weeks, overloaded days, unscheduled high-priority counts, and strongest completion day.

---

## 8. Unit Test Results

- `npm run test:unit`: **40 / 40 suites passed**

## 9. E2E Results

- Full Chromium Playwright E2E (`npx playwright test --project=chromium --retries=0 --workers=2 --reporter=list`):
  - **172 passed (2.3m), 0 failed, 0 skipped, 0 retries**

## 10. Responsive QA Results

Live 9-route × 9-viewport sweep (`320×640`, `360×800`, `390×844`, `430×932`, `768×1024`, `1024×768`, `1280×720`, `1440×900`, `1920×1080`):
- **81 / 81 horizontal overflow checks passed (`0` failures)**
- **0** console errors, **0** `pageerror` exceptions

## 11. Screenshot Evidence

All 6 screenshots inspected in `docs/frontend-audit/m162/`:
- `quickadd-nlp-1280.png` — `Finish portfolio` preview card displaying `Dec 21, 2026`, `~1h`, and monochrome `High` badge.
- `home-1280.png` — Overview with `Daily Capacity` bar (`0m planned / 6h capacity`).
- `home-390.png` — Clean mobile Overview layout with zero horizontal overflow.
- `command-palette-1280.png` — Category item count (`NAVIGATION 9`) and `16 commands` footer.
- `command-palette-empty-1280.png` — Inline `×` clear button, clickable recovery chips (`Planner`, `Projects`, `Goals`, `Focus`, `New Task`, `Clear search`), and `0 commands` footer.
- `insights-1280.png` — `Planning Observations` card displaying factual data (`2 high-priority tasks remain unscheduled...`).

*(Note: In the live QA script, `getByRole('button', { name: 'Clear search' })` hit Playwright strict mode because both the inline `×` clear button and the empty-state `Clear search` chip share that accessible name; visual inspection of `command-palette-empty-1280.png` confirmed both render cleanly.)*

## 12. Performance & Accessibility Findings

- Added `role="combobox"`, `aria-expanded`, `aria-activedescendant`, `role="group"`, `aria-labelledby`, `aria-live="polite"`, `Home`/`End`, and `scrollIntoView({ block: 'nearest' })` to `GlobalCommandPalette`.
- All new derivations (`smartCapacity`, `insights`) are memoized via `useMemo`.
- No infinite loops, listener leaks, or console warnings.

## 13. Remaining Limitations

- Hosted Supabase staging remains externally blocked (`ENOTFOUND`, no `.env.staging` / `.env.local`).
- `QuickAddTask` preview card remains lightweight read-only before submission; inline chip editing could be a future refinement if needed.
- Modal vs page prop divergence noted in the audit (`Planner.tsx` modal instance of `WeeklyReviewModal` / `CommandCenterModal`) was kept minimal and low-risk; page variants remain the primary routes.

## 14. Git State & Repository Safety Confirmation

- `npm run ci:check`: **PASS** (`40/40` unit suites, `tsc --noEmit`, `eslint --max-warnings 0`, `vite build`, `staging:check 7/7`)
- `git diff --check`: **PASS**
- Original repository `/path/to/wkly`: **completely untouched**
- No commits, pushes, resets, cleans, or hosted Supabase operations performed.

---

## Final Decision

Wkly achieved a **clear, meaningful improvement in daily usability and cross-feature cohesion** in M162: capturing a task with duration (`60m`), viewing daily capacity and schedule directly on `/home`, seeing factual planning observations on `/insights`, and navigating via an accessible, forgiving `Cmd/Ctrl+K` Command Palette all reuse the existing architecture cleanly with zero regressions (`40/40` unit, `172/172` E2E, `81/81` responsive checks). Stopping after M162.
