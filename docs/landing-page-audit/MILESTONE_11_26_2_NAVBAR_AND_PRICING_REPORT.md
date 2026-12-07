# Milestone 11.26.2 — Wkly Navbar Loading Stability & Three-Tier Subscription Experience Report

**Date:** 2026-12-06  
**Final Status:** **PASS**

---

## 1. Navbar Loading Flash — Root Cause & Fix
- **Root Cause:** In `src/components/landing/LandingNav.tsx:102-104`, while `AuthContext` was initializing (`loading === true`), the navbar rendered `<div className="h-9 w-24 bg-landing-inset animate-pulse rounded-landing-control" />` instead of `Sign In` and `Get Started`.
- **Exact Fix:** Changed the condition to `{!loading && user ? (<Planner ... />) : (<Sign In + Get Started ... />)}` so unauthenticated visitors see `Sign In` and `Get Started` immediately on first React render with zero skeleton placeholder, while authenticated users transition cleanly to `Planner` once `loading` resolves.

## 2. Three-Tier Subscription Experience & Feature Allocation
Updated `src/components/landing/LandingPricing.tsx` with three transparent tiers backed by a read-only audit of Wkly's actual codebase:
- **Free (`AVAILABLE NOW`, `₹0`, *For personal weekly planning*):** 7-day weekly planner, Task creation and management, Priorities, subtasks and tags, Recurring tasks, Focus / Pomodoro mode, Keyboard-first navigation, Basic progress tracking — all verified as implemented today.
- **Plus (`PLANNED`, `Pricing to be announced`, *For more structured productivity*):** Everything in Free, Advanced planning views and filters, Custom planning templates, Deeper productivity insights, Extended task history, Calendar integrations, More flexible organization — clearly marked as proposed future capabilities.
- **Pro (`PLANNED`, `Pricing to be announced`, *For advanced productivity and control*):** Everything in Plus, Advanced productivity analytics, Automated recurring workflows, Multi-project planning, Advanced reports and exports, Customizable productivity workflows, Advanced planning controls — clearly marked as proposed future capabilities.
- **Transparency Note:** Added `Plus and Pro are planned for a future release. Pricing and final feature availability will be announced once confirmed.` below the cards.

## 3. Responsive & Theme Verification
- **8-Viewport Check** (`1920×1080`, `1440×900`, `1366×768`, `1024×768`, `768×1024`, `430×932`, `375×812`, `320×720`): **0 horizontal overflow**, **0 console errors**.
- **Screenshots:** Saved under [`docs/landing-page-audit/screenshots/milestone-11-26-2/`](file:///Users/anurag/Developer/wkly/docs/landing-page-audit/screenshots/milestone-11-26-2/) (`01-navbar-initial-desktop.png` through `09-full-page-mobile-light.png`).

## 4. Test Results (Node 22.23.5)
- **`npm run ci:check`**: **Passed** (exit code `0` — `test:unit` 18/18 suites, `typecheck`, `lint`, `build`, `staging:check`).
- **`npm run test:workspace`**: **Passed** (exit code `0` — **17 passed (1.1m)** in `tests/e2e/workspace-preview.spec.ts`).
