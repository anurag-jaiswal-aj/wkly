# Milestone 11.6: Landing Hero Vertical Rhythm Correction

## Root Cause

`lg:min-h-[calc(100svh-4rem)]` + `justify-between` on `src/components/landing/LandingHero.tsx` forced the hero to stretch to `836px` (`1440×900`) and `1016px` (`1920×1080`), creating artificial empty vertical bands (`104px` / `194px`) between the upper 50:50 grid, the CTA group, and the capability strip.

## Fix

Removed `lg:min-h-[calc(100svh-4rem)]`, `lg:flex lg:flex-col lg:justify-between`, and `flex-1 flex flex-col justify-between` in `src/components/landing/LandingHero.tsx`, replacing them with natural editorial padding (`pt-8 pb-10 sm:pt-10 sm:pb-12 lg:pt-14 lg:pb-10`) and consistent vertical rhythm (`flex flex-col gap-10 lg:gap-12`).

## Verification

- Verified all 7 viewports (`1440×900`, `1366×768`, `1920×1080`, `1024×768`, `768×1024`, `375×812`, `320×720`) in `docs/landing-page-audit/screenshots/milestone-11-6/` with zero horizontal overflow and zero console errors.
- `npm run ci:check`: Passed (`test:unit` 18/18 suites, `typecheck`, `lint`, `build`, `staging:check`).
- `npm run test:workspace`: Running in background at report creation time.
