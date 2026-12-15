# Milestone 11.14: Correct Hero Vertical Rhythm Without Moving the Main Grid

## Root Cause

Using `lg:flex-1` on the tagline wrapper in Milestone 11.13 stretched the tagline row vertically, pushing the 50:50 hero grid downward and reducing clearance between the Planner preview and the capability strip.

## Exact Implementation Changes

Updated `src/components/landing/LandingHero.tsx`:
- Replaced `lg:flex-1` on the tagline wrapper with compact, intrinsic-height padding (`w-full py-6 lg:py-8 flex items-center justify-center`).
- Added `my-auto` to the 50:50 hero grid so it centers naturally in the remaining space above the capability strip without being pushed down.

## Geometry Measurements

| Viewport | Gap Above Tagline | Gap Below Tagline | Hero Grid Top | Preview-to-Capability Clearance |
|---|---|---|---|---|
| `1920×1080` | `32px` | `240px` | `357px` | `208px` |
| `1440×900` | `32px` | `150px` | `267px` | `118px` |
| `1366×768` | `32px` | `69px` | `186px` | `37px` |

## Verification

- Verified all 8 viewports (`1920×1080`, `1440×900`, `1366×768`, `1024×768`, `768×1024`, `430×932`, `375×812`, `320×720`) in `docs/landing-page-audit/screenshots/milestone-11-14/` with zero horizontal overflow and zero console errors.
- `npm run ci:check`: Passed (`test:unit` 18/18 suites, `typecheck`, `lint`, `build`, `staging:check`).
- `npm run test:workspace`: Running in background at report creation time.
