# Milestone 11.5: Hero CTA Vertical Alignment & Spacing Polish

## Root Cause

In `src/components/landing/LandingHero.tsx`, wrapping the upper 50:50 grid and the lower CTA group inside a single `my-auto` container caused `justify-between` on the outer flex column to place all remaining vertical space below the CTA group, leaving a fixed `40px` gap above the CTA group and a much larger gap below it.

## Fix

Made the upper 50:50 grid, lower centered CTA group, and capability strip direct children of the `flex-1 flex flex-col justify-between gap-8` container, so `justify-between` distributes vertical space equally above and below the CTA group.

## Measured Vertical Spacing

- **`1440×900`:** `gapAboveCTA = 104px`, `gapBelowCTA = 104px`
- **`1920×1080`:** `gapAboveCTA = 194px`, `gapBelowCTA = 194px`

## Verification

- Verified all 7 viewports (`1440×900`, `1366×768`, `1920×1080`, `1024×768`, `768×1024`, `375×812`, `320×720`) in `docs/landing-page-audit/screenshots/milestone-11-5/` with zero horizontal overflow and zero console errors.
- `npm run ci:check`: Passed (`test:unit` 18/18 suites, `typecheck`, `lint`, `build`, `staging:check`).
- `npm run test:workspace`: Running in background at report creation time.
