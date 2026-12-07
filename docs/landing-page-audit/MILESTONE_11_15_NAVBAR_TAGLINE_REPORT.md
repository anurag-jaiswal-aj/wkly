# Milestone 11.15: Navbar Tagline Replacement

## Files Changed

- `src/components/landing/LandingNav.tsx`
- `src/components/landing/LandingHero.tsx`

## Changes Made

- **Navbar (`LandingNav.tsx`):** Replaced the four desktop navigation links (`Product`, `Features`, `Workflow`, `Shortcuts`) with `"Less chaos. More clarity. Better weeks."` centered horizontally via `md:grid md:grid-cols-[1fr_auto_1fr]`, while keeping the brand on the left and theme toggle + auth actions on the right (`md:justify-self-end`). Hidden below `md` (`hidden md:block`) to prevent overlap on mobile.
- **Hero (`LandingHero.tsx`):** Removed the top tagline row completely; preserved the 50:50 grid, left-side copy + `Go to your Planner` CTA, right-side Planner preview, and capability strip.

## Verification

- Verified all 8 viewports (`1920×1080`, `1440×900`, `1366×768`, `1024×768`, `768×1024`, `430×932`, `375×812`, `320×720`) in `docs/landing-page-audit/screenshots/milestone-11-15/` with zero horizontal overflow, zero console errors, tagline present in `<header>` on desktop/tablet, and absent from `#hero`.
- `npm run ci:check`: Passed (`test:unit` 18/18 suites, `typecheck`, `lint`, `build`, `staging:check`).
- `npm run test:workspace`: Running in background at report creation time.
