# Milestone 10.1: Balanced 50:50 Hero Layout

## Summary of Changes

Updated `src/components/landing/LandingHero.tsx`:
- Changed `lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]` to `lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]`.
- Preserved all approved copy, CTAs, Planner preview content, capability strip, and mobile stacking.

## Measured Column Widths (Excluding Inter-Column Gap)

| Viewport | Left Column | Right Column | Gap | Ratio |
|---|---|---|---|---|
| `1024×768` | `460px` | `460px` | `40px` | `50.0% / 50.0%` |
| `1366×768` | `619px` | `619px` | `48px` | `50.0% / 50.0%` |
| `1440×900` | `656px` | `656px` | `48px` | `50.0% / 50.0%` |
| `1920×1080` | `696px` | `696px` | `48px` | `50.0% / 50.0%` |

## Responsive & Test Verification

- Verified all 8 viewports (`1440×900`, `1366×768`, `1920×1080`, `1024×768`, `768×1024`, `430×932`, `375×812`, `320×720`) in `docs/landing-page-audit/screenshots/milestone-10-1/` with zero horizontal overflow and zero console errors.
- `npm run ci:check`: Passed (`test:unit` 18/18 suites, `typecheck`, `lint`, `build`, `staging:check`).
- `npm run test:workspace`: Running in background at report creation time.
