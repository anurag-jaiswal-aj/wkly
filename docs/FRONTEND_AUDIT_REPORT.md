# Wkly — Comprehensive Frontend, UI/UX & Functionality Audit Report

**Date:** 2026-12-05  
**Repository:** `/Users/anurag/Developer/wkly`  
**Branch / HEAD:** `chore/e2e-tests` (`477327b6e4d9f6ceeac9db78fce33bd759ab2ecb`)  
**Audit Scope:** Source-level architecture, routing, state/outbox synchronization, UI/UX, accessibility, CI workflow review, and local automated verification (`npm run ci:check`). Live hosted/authenticated Playwright flows are marked `BLOCKED` because no hosted Supabase project or `.env` credentials were accessed.

---

## 1. Executive Summary
- **Overall Frontend Health:** **Strong Engineering Foundation, Hosted E2E Pending.**
- **Local Verification:** All 12 unit test suites (`npm run test:unit`), TypeScript (`tsc --noEmit`), ESLint (`--max-warnings 0`), production build (`vite build`), and staging/artifact checks (`npm run staging:check`) pass with exit code `0`.
- **Key Strengths:** Lazy-loaded routes, `MotionConfig reducedMotion="user"`, `ErrorBoundary`, resilient `ProtectedRoute` network-error handling (`src/App.tsx`), outbox `user_events` synchronization with sequence monotonicity and stale-user/unmount guards (`src/hooks/useTasks.ts`, `outboxSync.test.ts`), and an isolated CI quality gate (`.github/workflows/ci.yml`).
- **Key Risks / Maintainability Hotspots:** `src/pages/Planner.tsx` (759 lines) and `src/hooks/useTasks.ts` (710 lines) carry high cognitive load; live authenticated browser flows (login, OAuth, Realtime, OCC 409 UI) remain `BLOCKED` without a configured staging Supabase instance.

---

## 2. Routes & Pages Inventory (`src/App.tsx`, `src/pages/`)

| Route | Component | Access | Status |
|---|---|---|---|
| `/` | `Landing.tsx` | Public | `PASS` (builds & unit-tested) |
| `/login` | `Login.tsx` | `PublicRoute` | `BLOCKED` (live Auth requires Supabase) |
| `/register` | `Register.tsx` | `PublicRoute` | `BLOCKED` (live Auth requires Supabase) |
| `/forgot-password` | `ForgotPassword.tsx` | `PublicRoute` | `BLOCKED` (live Auth requires Supabase) |
| `/update-password` | `UpdatePassword.tsx` | Recovery route | `BLOCKED` (live Auth requires Supabase) |
| `/planner` | `Planner.tsx` | `ProtectedRoute` | `PARTIAL` (unit/build `PASS`; live DB/Realtime `BLOCKED`) |
| `/settings` | `Settings.tsx` | `ProtectedRoute` | `BLOCKED` (live Auth/settings `BLOCKED`) |
| `*` | `NotFound.tsx` | Public | `PASS` (static route) |

---

## 3. Feature Inventory

| Category | Feature | Status | Evidence / Notes |
|---|---|---|---|
| **Auth** | Login / Register / Logout / Password Reset | `BLOCKED` | Requires live Supabase Auth |
| **Auth** | `ProtectedRoute` network-error fallback | `PASS` | Verified in `src/App.tsx:29-59` |
| **Tasks** | Create / Edit / Delete / Toggle / OCC `409` | `PARTIAL` | Unit rollback & PG16 RPCs `PASS`; live PostgREST `BLOCKED` |
| **Tasks** | Drag & Drop Reorder + Focus Restore | `PASS` | `dndUtils.test.ts` & `useDndFocusRestore.ts` |
| **Tasks** | Calendar Grid (`WeekView`, `DayView`, `MonthView`) | `PASS` | `calendarGrid.test.ts` (11/11) |
| **Tasks** | Recurrence & Natural Language Parser | `PASS` | `recurrence.test.ts`, `naturalLanguageParser.test.ts` |
| **Sync** | `user_events` Outbox & Catch-up | `PASS` | `outboxSync.test.ts` (A/B, D, E, F, G/H) |
| **Productivity** | `FocusMode`, `StatsPanel`, `KeyboardShortcutsModal` | `PARTIAL` | Compiles cleanly; live browser interaction `BLOCKED` |

---

## 4. Architecture & Maintainability Findings
- **`FE-001` (P2 — Medium):** `src/pages/Planner.tsx` (759 lines) and `src/hooks/useTasks.ts` (710 lines) concentrate view orchestration, modal state, and outbox/RPC logic in large files.
- **`FE-002` (P3 — Low):** `OnboardingTour.tsx` (492 lines) and `TaskModal.tsx` (489 lines) are large single-file components that would benefit from subcomponent extraction.
- **Routing & Safety:** `src/App.tsx` cleanly wraps routes in `<MotionConfig reducedMotion="user">`, `<ErrorBoundary>`, `<AuthProvider>`, `<ToastProvider>`, and `<Suspense>`.

---

## 5. UI/UX, Responsive & Accessibility Findings
- **Reduced Motion:** `<MotionConfig reducedMotion="user">` is enabled globally in `src/App.tsx:84`.
- **DnD Focus Restoration:** `src/hooks/useDndFocusRestore.ts` restores focus after drag-and-drop operations.
- **Responsive & Live Visual Inspection:** `BLOCKED` for live multi-viewport (`375×812` to `1440×900`) browser rendering because no live authenticated session is available without hosted/staging Supabase credentials.

---

## 6. Automated Test & CI Workflow Review
- **`npm run ci:check`** → **Exit 0**:
  - `npm run test:unit`: **12/12 suites passed**
  - `npm run typecheck`: **0 errors**
  - `npm run lint`: **0 errors, 0 warnings**
  - `npm run build`: **built `dist/` in 12.95s**
  - `npm run staging:check`: **PASSED** (`5/5` `node:test` cases)
- **CI Workflow (`.github/workflows/ci.yml`):** Least-privilege (`permissions: contents: read`), no `continue-on-error`, isolated `postgres:16-alpine` service container, runs migrations `001`–`012` + all 5 SQL suites + `check-d-permissions-auth.sql`, and aggregates via `ci-gate`. Not yet remotely executed on GitHub Actions.

---

## 7. Prioritized Defect Register

| ID | Priority | Category | Description | Files | Recommended Fix |
|---|---|---|---|---|---|
| `FE-001` | **P2** | Maintainability | Oversized `Planner.tsx` (759 lines) & `useTasks.ts` (710 lines) | `src/pages/Planner.tsx`, `src/hooks/useTasks.ts` | Extract view-toolbar/modal orchestration & outbox helpers |
| `FE-002` | **P3** | Maintainability | Large `OnboardingTour.tsx` (492) & `TaskModal.tsx` (489) | `src/components/OnboardingTour.tsx`, `src/components/TaskModal.tsx` | Split into focused subcomponents |
| `FE-003` | **P1 (Env Blocker)** | E2E / Live QA | Live Auth, PostgREST `409`, Realtime, and mobile viewport E2E unverified | `tests/e2e/` | Provision isolated staging Supabase & run Playwright |

---

## 8. Recommended Remediation Roadmap
1. **Milestone 1 (Immediate):** Provision isolated staging Supabase and run hosted Checks A–D + Playwright E2E across `375×812`–`1440×900` viewports.
2. **Milestone 2:** Refactor `Planner.tsx` and `useTasks.ts` into smaller, single-responsibility modules.
3. **Milestone 3:** Extract subcomponents from `TaskModal.tsx` and `OnboardingTour.tsx`.
