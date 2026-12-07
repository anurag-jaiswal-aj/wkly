# Wkly Landing Page — Milestone 6: Product-Centered Hero Scale Refinement Report

## 1. Files Changed
- `src/components/landing/LandingHero.tsx`

## 2. Scale & Proportion Changes (Preserving Milestone 5 Composition)
- **Container Width:** `max-w-6xl` → `max-w-[1320px]` (`lg:px-8`).
- **Left Editorial Block:**
  - `h1`: `lg:text-[3.5rem] xl:text-[4.25rem] leading-[1.02]`
  - Secondary headline: `lg:text-[1.75rem] xl:text-[2.125rem] mt-3 sm:mt-4`
  - Supporting copy: `lg:text-lg max-w-lg`
  - Trust text: `sm:text-sm`
- **Right Authentic Planner Preview:**
  - Header padding `px-5 py-3.5`, date `text-sm`, `Week 43` badge `text-xs`, progress `text-xs`.
  - 7-day strip `py-3`, day labels `text-[11px]`, date circle `w-7 h-7 text-sm`.
  - Task list `p-5 space-y-3`, task rows `px-4 py-3`, checkboxes `w-5 h-5`, task titles `text-sm lg:text-[15px]`, tags/subtasks `text-[11px]`.
- **Bottom Capability Strip:** `pt-6 pb-2`, `text-xs sm:text-sm lg:text-[15px]`.

## 3. Browser & Viewport Verification (`http://localhost:5174/`)
- **Screenshots:** `docs/landing-page-audit/screenshots/milestone-6/` (`hero-before-1440x900.png`, `hero-after-1440x900.png`, `hero-after-1366x768.png`, `hero-after-1920x1080.png`, `hero-after-375x812.png`, `hero-after-320x720.png`).
- **Console / Network Errors:** `0` console errors, `0` failed requests.
- **Desktop Fold:** `#preview` starts at `y = 901` (`1440×900`), `y = 769` (`1366×768`), and `y = 1081` (`1920×1080`), with all hero content visible above the fold.
- **All 5 Tested Viewports:** `overflow: false`.

## 4. CI & E2E Results
- `npm run ci:check` → **Passed** (`18/18` unit suites, `tsc --noEmit`, `eslint`, `vite build`, `staging:check` 5/5).
- `npm run test:workspace` → **17 passed, 0 failed** (`1.0m`).
