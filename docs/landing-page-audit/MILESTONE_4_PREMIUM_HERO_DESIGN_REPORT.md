# Wkly Landing Page — Milestone 4: Premium Product-Led Editorial Hero Report

## 1. Why Milestone 3 Was Rejected
- Milestone 3's 12-column left/right split with a numbered `01–04` capability list felt overly structured and template-like rather than an art-directed editorial hero.

## 2. Selected Composition (`src/components/landing/LandingHero.tsx`)
- **Wide Editorial Statement + Anchored Capability Bar (`max-w-6xl`, `lg:min-h-[calc(100svh-4rem)] lg:justify-between`):**
  - **Top Editorial Block:** Eyebrow badge + monumental `h1` (`Make space for what matters.`, `lg:text-[5rem] xl:text-[5.75rem] leading-[0.98] tracking-[-0.035em]`).
  - **Split Editorial Sub-row (`lg:grid-cols-12 items-end`):** Secondary headline (`Plan your week with calm precision.`) and narrative on the left (`lg:col-span-7`); primary CTA group and trust statement aligned to the right baseline (`lg:col-span-5`).
  - **Bottom Anchored Capability Bar (`border-t border-landing-border-subtle`, `lg:grid-cols-4`):** Full-width 4-column horizontal capability strip (`Keyboard-first navigation`, `Natural language input`, `Subtasks & tags`, `Built-in Pomodoro focus mode`).

## 3. Browser & Viewport Verification (`http://localhost:5174/`)
- **Screenshots:** `docs/landing-page-audit/screenshots/milestone-4/` (`hero-before-1440x900.png`, `hero-after-1440x900.png`, `hero-after-1366x768.png`, `hero-after-1920x1080.png`, `hero-after-375x812.png`, `hero-after-320x720.png`, plus `430x932`, `768x1024`, `1024x768`).
- **Console / Network Errors:** `0` console errors, `0` failed requests.
- **Desktop Fold:** `#preview` starts at `y = 901` (`1440×900`), `y = 769` (`1366×768` & `1024×768`), and `y = 1081` (`1920×1080`), with all hero content visible above the fold.
- **All 8 Viewports:** `overflow: false`.

## 4. CI & E2E Results
- `npm run ci:check` → **Passed** (`18/18` unit suites, `tsc --noEmit`, `eslint`, `vite build`, `staging:check` 5/5).
- `npm run test:workspace` → **17 passed, 0 failed** (`1.0m`).
