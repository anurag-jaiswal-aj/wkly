# Milestone 11.7: Full-Fold Hero Composition & Autonomous Visual Refinement

## Root Cause

Removing `lg:min-h-[calc(100svh-4rem)]` in Milestone 11.6 allowed `#preview` (Product Visualization) to enter the first viewport at `1440×900` and `1920×1080`.

## Final Layout Implementation

In `src/components/landing/LandingHero.tsx`:
- Restored `lg:min-h-[calc(100svh-4rem)] lg:flex lg:flex-col lg:py-8` on `<section id="hero">`.
- Wrapped the upper 50:50 grid and lower centered CTA group together in `<div className="my-auto flex flex-col gap-10 lg:gap-12">` so they remain tightly coupled with intentional `48px` spacing, while `justify-between` anchors the capability strip at the bottom of the first viewport.

## Measured `#preview` Fold Positions

- `1920×1080`: `#preview top = 1081px` (below `1080px` fold)
- `1440×900`: `#preview top = 901px` (below `900px` fold)
- `1366×768`: `#preview top = 819px` (below `768px` fold)
- `1024×768`: `#preview top = 835px` (below `768px` fold)

## Verification

- Verified all 8 viewports (`1920×1080`, `1440×900`, `1366×768`, `1024×768`, `768×1024`, `430×932`, `375×812`, `320×720`) in `docs/landing-page-audit/screenshots/milestone-11-7/` with zero horizontal overflow and zero console errors.
- `npm run ci:check`: Passed (`test:unit` 18/18 suites, `typecheck`, `lint`, `build`, `staging:check`).
- `npm run test:workspace`: Running in background at report creation time.
