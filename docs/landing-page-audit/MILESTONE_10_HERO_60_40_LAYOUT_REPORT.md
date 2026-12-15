# Milestone 10: Hero 60:40 Column Rebalancing

## Summary of Changes

Updated `src/components/landing/LandingHero.tsx`:
- Replaced `lg:grid-cols-12` (`lg:col-span-5` / `lg:col-span-7`) with `lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]`.
- Preserved all approved copy, CTAs, Planner preview content, capability strip, and mobile stacking.

## Measured Column Widths (Excluding Inter-Column Gap)

| Viewport | Left Column | Right Column | Gap | Ratio |
|---|---|---|---|---|
| `1024×768` | `552px` | `368px` | `40px` | `60.0% / 40.0%` |
| `1366×768` | `743px` | `495px` | `48px` | `60.0% / 40.0%` |
| `1440×900` | `787px` | `525px` | `48px` | `60.0% / 40.0%` |
| `1920×1080` | `835px` | `557px` | `48px` | `60.0% / 40.0%` |

## Responsive & Test Verification

- Verified all 8 viewports (`1440×900`, `1366×768`, `1920×1080`, `1024×768`, `768×1024`, `430×932`, `375×812`, `320×720`) in `docs/landing-page-audit/screenshots/milestone-10/` with zero horizontal overflow and zero console errors.
- `npm run ci:check`: Passed (`test:unit` 18/18 suites, `typecheck`, `lint`, `build`, `staging:check`).
- `npm run test:workspace`: Running in background at report creation time.
