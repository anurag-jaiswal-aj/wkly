# Milestone 11.17: Fully Functional Interactive Landing Page Calendar

## Files Changed

- `src/components/landing/HeroPlannerPreview.tsx` (new self-contained interactive preview component)
- `src/components/landing/LandingHero.tsx` (replaced static preview markup with `<HeroPlannerPreview />`)

## Interactions Implemented

- **Day / Week / Month view switching:** Accessible `<button type="button" aria-pressed={active}>` controls preserving `selectedDate` across all three views.
- **Date selection:** Clicking any day in Week view or Month view updates `selectedDate`, visually distinguishing `selectedDate` from `today` (`2026-10-22`), and updates the task list and completion summary below.
- **Previous / Next navigation:** Header chevron buttons step by day, week, or month depending on the active view, with ISO week number and date range recalculation.
- **Interactive task checkboxes:** `<button type="button" role="checkbox" aria-checked={t.done}>` with `e.stopPropagation()` toggles completion in isolated local React state, immediately updating strikethrough styling, day completion count (`3/4` → `4/4`), and scope completion count/percentage (`18 of 24 completed · 75%` → `19 of 24 completed · 79%`).
- **Month view grid:** Proper Monday-first calendar grid with subtle task-indicator dots on days with tasks.

## Runtime & Test Status

- `node` / `npm` commands on this host currently fail with `dyld: Library not loaded: /opt/homebrew/opt/simdjson/lib/libsimdjson.27.dylib` (Homebrew `simdjson` 5.4.1 / `node` 24.10.0 mismatch), so `npm run ci:check` and `npm run test:workspace` could not be executed in this shell.
- Interactive verification performed via Antigravity browser preview at `http://localhost:5174/`.
