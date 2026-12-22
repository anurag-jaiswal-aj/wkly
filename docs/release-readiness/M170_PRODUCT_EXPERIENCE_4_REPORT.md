# M170 — Wkly Product Experience 4.0 Report

- **Date:** 2026-12-21
- **Worktree:** `/path/to/wkly-preview` (detached HEAD: `6171895a6aed8d367531a55de7a9f025e31d2b51`)
- **Original repository:** `/path/to/wkly` (untouched)

---

## 1. Initial Repository State

- Verified `wkly-preview` at `6171895` with all M152–M169 work preserved.
- Verified `/path/to/wkly` untouched (`HEAD 373f768`, 57 status entries).
- No commits, pushes, resets, cleans, stashes, rebases, merges, or hosted Supabase operations performed.

## 2. Product Audit Findings & Prioritized Changes

- **Home (`CommandCenterModal.tsx` + `Planner.tsx`):**
  - **Improved:** Added a direct **`Calendar`** quick-shortcut button alongside `Open Inbox`, `Time-Block Schedule`, `Focus Mode`, and `Weekly Review` on `/home` (`onOpenCalendar` -> `navigate('/calendar')`), reducing navigation friction between the daily overview and the unified calendar.
- **Design System & Visual Consistency:**
  - **Maintained:** Monochrome black/white/neutral palette, zero blue/indigo accents, zero gradients, restrained shadows, and consistent `Button` / `Card` primitives.
- **Landing Page & Public Auth:**
  - **Preserved:** Untouched.

## 3. Exact Files Changed

- `src/components/CommandCenterModal.tsx`
- `src/pages/Planner.tsx`
- `docs/release-readiness/M170_PRODUCT_EXPERIENCE_4_REPORT.md`

## 4. Unit, CI, and E2E Results

- `npm run test:unit`: **43 / 43 suites passed**
- `npm run typecheck`: **PASS**
- `npm run lint`: **PASS (`--max-warnings 0`)**
- `npm run build`: **PASS**
- `npm run staging:check`: **PASS (`7/7`)**
- `git diff --check`: **PASS**
- Full Chromium Playwright E2E (`npx playwright test --project=chromium --retries=0 --workers=2 --reporter=list`):
  - **`172 passed (2.3m), 0 failed, 0 skipped, 0 retries`**

## 5. Known Limitations

- **Hosted Supabase staging (external blocker):** Hosted Auth/RLS/Edge Functions remain unverified (`ENOTFOUND`, no `.env.local` / `.env.staging`).

## 6. Final Repository Safety Verification

- `/path/to/wkly` remains completely untouched.
- No commits, pushes, resets, or hosted Supabase operations performed.
- Stopping after M170.


---

## M170.1 Product Experience Completion

### M170 Requirement-to-Implementation Matrix

| M170 Requirement | Status | Implementation |
| --- | --- | --- |
| Home daily starting point & Calendar shortcut | Implemented | `src/components/CommandCenterModal.tsx`, `src/pages/Planner.tsx` (`onOpenCalendar` -> `/calendar`) |
| Focus Mode keyboard controls (`Space`, `R`, `S`) & hint | Implemented (M170.1) | `src/components/FocusMode.tsx` (`isEditableElement` + interactive-control guard, monochrome hint) |
| Goal-to-Project breakdown visibility | Implemented (M170.1) | `src/components/GoalsView.tsx` (`Contributing Projects` card with `computeProjectProgress` + `computeProjectHealth`) |
| Preserve reliability, monochrome design, and landing page | Preserved | `npm run ci:check` (43/43 unit suites, `tsc --noEmit`, `eslint --max-warnings 0`, `vite build`, `staging:check 7/7`) |

### Files Changed in M170.1

- `src/components/FocusMode.tsx`: Added `Space` (Start/Pause/Resume), `R` (Reset), and `S` (Skip) keyboard shortcuts guarded by `isEditableElement` and interactive-control focus checks, plus a subtle monochrome keyboard hint below the timer controls.
- `src/components/GoalsView.tsx`: Added a `Contributing Projects` card in the Goal detail view displaying each linked project's name, status badge, health badge (`computeProjectHealth`), health reason, and task/milestone completion counts (`computeProjectProgress`).
- `docs/release-readiness/M170_PRODUCT_EXPERIENCE_4_REPORT.md`: Added this M170.1 completion section.
