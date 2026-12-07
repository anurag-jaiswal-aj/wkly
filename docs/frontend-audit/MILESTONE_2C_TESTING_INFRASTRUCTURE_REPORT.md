# Wkly — Milestone 2C: Isolated Local Workspace Preview & Browser Testing Infrastructure

**Date:** 2026-12-05  
**Repository:** `/Users/anurag/Developer/wkly`  
**Branch / HEAD:** `chore/e2e-tests` (`477327b6e4d9f6ceeac9db78fce33bd759ab2ecb`)

## 1. Architecture Chosen
- **Playwright Network-Boundary Hermetic Interceptor (`tests/e2e/utils.ts` + `tests/e2e/workspace-preview.spec.ts`):**
  - Intercepts Supabase Auth, PostgREST, and RPC calls via `page.route()` in Playwright without modifying `ProtectedRoute`, `src/lib/supabase.ts`, or any production bundle code.
  - Renders the **real** `Planner`, `DayView`, `WeekView`, `MonthView`, `TaskCard`, and search/filter components with deterministic in-memory fixtures.

## 2. Commands Added (`package.json`)
- `npm run test:workspace` — runs `playwright test tests/e2e/workspace-preview.spec.ts` against the isolated hermetic Planner.
- `npm run test:workspace:headed` — runs the same suite with a visible browser window (`--headed`).

## 3. Scenarios & Screenshots (`docs/frontend-audit/local-workspace-preview/`)
- `planner-desktop-1440.png` (`1440×900`)
- `planner-day-view.png`, `planner-month-view.png` (Day/Week/Month view switching)
- `planner-search.png` (Search + `Clear search` button)
- `planner-mobile-375.png` (`375×812`), `planner-tablet-768.png` (`768×1024`), plus `430×932` and `1366×768` zero-overflow checks.

## 4. Production Isolation & Verification
- Zero test-only code is imported by `src/App.tsx` or `src/main.tsx`.
- `npm run test:workspace` → **Exit 0** (`1 passed (9.2s)`).
- `npm run ci:check` executed after final edits.
- **Limitation:** Mocked network responses verify frontend UI/UX only, not hosted Supabase RLS/PostgREST/Realtime.
