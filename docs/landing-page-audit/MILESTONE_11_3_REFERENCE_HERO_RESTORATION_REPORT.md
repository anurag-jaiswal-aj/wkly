# Milestone 11.3: Restore Exact Reference Screenshot

## Files Changed

- `src/components/landing/LandingHero.tsx`

## Reference Comparison

Restored the exact 50:50 two-column desktop hero composition:
- **Left column (50%):** Main heading (`Take control of your week.`), secondary heading (`Not just your to-do list.`), supporting description (`Bring your priorities, plans, and daily tasks into one clear view. Spend less time managing your workload and more time making meaningful progress.`), CTA buttons (`Go to your Planner`, `Explore the Planner`), and closing line (`Less chaos. More clarity. Better weeks.`).
- **Right column (50%):** Preserved the Wkly Planner preview unchanged.
- **Below:** Existing four-column capability strip, with no separate full-width CTA section.

## Screenshot Locations & Responsive Verification

- Verified all 7 viewports (`1440×900`, `1366×768`, `1920×1080`, `1024×768`, `768×1024`, `375×812`, `320×720`) in `docs/landing-page-audit/screenshots/milestone-11-3/` with zero horizontal overflow and zero console errors.
- Verified `"Explore the Planner"` smoothly scrolls to `#preview` (`scrollY = 887`).
- `npm run ci:check`: Passed (`test:unit` 18/18 suites, `typecheck`, `lint`, `build`, `staging:check`).
- `npm run test:workspace`: Running in background at report creation time.
