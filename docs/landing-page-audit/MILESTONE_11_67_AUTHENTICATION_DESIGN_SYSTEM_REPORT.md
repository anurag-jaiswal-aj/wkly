# Milestone 11.67 — Unified Wkly Authentication Design System

## 1. Files Changed

- `src/components/PublicAuthLayout.tsx`:
  - Applied `.landing-page`, `bg-landing-canvas`, `text-landing-text-primary`, and `font-landing-sans` to the shared authentication shell.
  - Updated the brand wordmark to `wkly` matching the landing navbar (`text-lg font-bold tracking-tight`).
  - Updated the form card to `bg-landing-card border border-landing-border-subtle rounded-landing-card p-6 sm:p-8 shadow-landing-card`.
  - Added `useReducedMotion()` support for the entrance transition.
- `src/pages/Login.tsx`:
  - Updated labels, `Forgot password?` link, show/hide password toggle, and the `Local Demo Preview` panel to use `landing-*` surface, border, radius, and typography tokens while preserving all demo autofill and sign-in functionality.
- `src/pages/Register.tsx`:
  - Updated labels and `Sign in` link to use `landing-*` tokens while preserving all validation and registration functionality.
- `ForgotPassword.tsx` and `UpdatePassword.tsx` automatically inherit the unified `PublicAuthLayout` styling.

## 2. Functional, Responsive & CI Verification

- **Auth Flows**: Verified `/login` (demo credential autofill, show/hide password toggle), `/register`, `/forgot-password`, and `/update-password` in Playwright.
- **8-Viewport Check (`/login` & `/register`)**: `1920×1080`, `1440×900`, `1366×768`, `1024×768`, `768×1024`, `430×932`, `375×812`, `320×720` all passed in light and dark themes with `overflow: false` and `errors: []`.
- **CI**: `PATH="/opt/homebrew/Cellar/node@22/22.23.5_3/bin:$PATH" npm run ci:check` — **exit code `0`** (`test:unit` 18/18 suites, `typecheck`, `lint`, `build`, `staging:check`).

## 3. Screenshots

- `docs/landing-page-audit/screenshots/milestone-11-67/before-login-1440-light.png`
- `docs/landing-page-audit/screenshots/milestone-11-67/before-register-1440-light.png`
- `docs/landing-page-audit/screenshots/milestone-11-67/after-login-1440-light.png`
- `docs/landing-page-audit/screenshots/milestone-11-67/after-login-1440-dark.png`
- `docs/landing-page-audit/screenshots/milestone-11-67/after-register-1440-light.png`
- `docs/landing-page-audit/screenshots/milestone-11-67/after-register-1440-dark.png`
- `docs/landing-page-audit/screenshots/milestone-11-67/after-login-375-light.png`
- `docs/landing-page-audit/screenshots/milestone-11-67/after-register-375-light.png`
