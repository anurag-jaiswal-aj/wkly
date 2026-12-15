# Milestone 11.40 — Core Capabilities Grid Equalization, Task Completion Reordering & Timer Badge Cleanup

## 1. Files Changed & Implementation Details

- `src/components/landing/LandingBento.tsx`:
  - Added `lg:auto-rows-fr` to the 10-column desktop Bento grid container (`lg:grid-cols-10 lg:auto-rows-fr`) and `lg:h-full min-h-0` to all five capability cards (plus `overflow-hidden` on Card 5) so all three rows share the exact same height on desktop while preserving natural responsive stacking below `lg`.
  - Removed the `Focus Sprint · Interval 1 of 4` `<Badge>` from the Focus Mode HUD while preserving the auto-starting `25:00` countdown, pause/resume, and reset controls.
- `src/components/landing/LandingPreview.tsx`:
  - Added `.sort((a, b) => Number(b.completed) - Number(a.completed))` to `getTasksForDate(date)` so completed tasks stably move to the top of each day's list and pending tasks follow, preserving original relative order within each group without mutating underlying task data.
  - Because Day, Week (desktop and mobile), and Month views all derive their per-day task lists from `getTasksForDate`, completion reordering and cross-view synchronization work uniformly across all views.

## 2. Layout Measurements (`1440×900` Desktop)

- **Row 1 (60:40)**: Card 1 `806.39px × 365.25px`, Card 2 `529.61px × 365.25px`
- **Row 2 (40:60)**: Card 3 `529.59px × 365.25px`, Card 4 `806.41px × 365.25px`
- **Row 3 (100%)**: Card 5 `1360.00px × 365.25px`
- All three rows match at `365.25px` height.

## 3. Task Ordering & Cross-View Synchronization

- Verified in Playwright on `http://localhost:5174/`:
  - Toggling a pending task to completed moves it to the top of its day's list.
  - Switching between Week, Day, and Month views preserves the synchronized completion state and completed-first ordering.
  - Toggling a completed task back to pending moves it below completed tasks.
  - `PRODUCT VISUALIZATION` label and `Designed for the rhythm of your week.` heading remain unchanged.

## 4. Focus Timer Behavior

- `Focus Sprint · Interval 1 of 4` badge count: `0` (removed).
- Fresh load auto-starts at `25:00` (`25:00` → `24:58`), Pause freezes (`24:58` → `24:58`), Resume continues (`24:57`), Reset restores `25:00`.

## 5. Eight-Viewport Verification

All 8 viewports passed with `overflow: false` and `errors: []`:
- `1920×1080`, `1440×900`, `1366×768`, `1024×768`, `768×1024`, `430×932`, `375×812`, `320×720`.

## 6. CI Verification

- `PATH="/opt/homebrew/Cellar/node@22/22.23.5_3/bin:$PATH" npm run ci:check` — **exit code `0`** (`test:unit` 18/18 suites, `typecheck`, `lint`, `build`, `staging:check`).

## 7. Screenshots

- `docs/landing-page-audit/screenshots/milestone-11-40/desktop-features-light.png`
- `docs/landing-page-audit/screenshots/milestone-11-40/desktop-features-dark.png`
- `docs/landing-page-audit/screenshots/milestone-11-40/mobile-features-light.png`
