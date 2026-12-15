# Wkly Landing Page — Milestone 7: Premium Hero Copy & Positioning Report

## 1. Exact Copy Changes (`src/components/landing/LandingHero.tsx`)
- **Eyebrow:** `"Intentional weekly planning for deep work · 7-Day Horizon"` → `"A clearer way to plan your week · Built for focused work"`
- **Main heading (`h1`):** `"Make space for what matters."` → `"Take control of your week."`
- **Secondary headline:** `"Plan your week with calm precision."` → `"Not just your to-do list."`
- **Supporting description:** `"Wkly gives you a clear 7-day horizon to prioritize commitments and focus on daily execution. Escape the endless backlog."` → `"Plan your priorities, see the week ahead, and make meaningful progress without getting buried in an endless backlog."`
- **Preserved unchanged:** Right-side Wkly Planner preview, CTA buttons & behavior, trust message, 4-column capability strip, navbar, and all other landing-page sections.

## 2. Browser & Viewport Verification (`http://localhost:5174/`)
- **Screenshots:** `docs/landing-page-audit/screenshots/milestone-7/` (`hero-before-1440x900.png`, `hero-after-1440x900.png`, `hero-after-1366x768.png`, `hero-after-375x812.png`).
- **Console / Network Errors:** `0` console errors, `0` failed requests.
- **1440×900:** Last capability item ends at `y = 859` (above fold); `#preview` starts at `y = 901` (below fold).
- **1366×768:** Last capability item ends at `y = 727` (above fold); `#preview` starts at `y = 769` (below fold).
- **375×812:** `overflow: false`, clean vertical reading order.

## 3. CI & E2E Results
- `npm run ci:check` → **Passed** (`18/18` unit suites, `tsc --noEmit`, `eslint`, `vite build`, `staging:check` 5/5).
- `npm run test:workspace` → **17 passed, 0 failed** (`1.0m`).
