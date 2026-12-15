# Milestone 11.11: Add Single Hero CTA to Left Column

## Files Changed

- `src/components/landing/LandingHero.tsx`

## Final Composition

- **Left column (50%):**
  1. `Take control of your week.`
  2. `Not just your to-do list.`
  3. `Bring your priorities, plans, and daily tasks into one clear view. Spend less time managing your workload and more time making meaningful progress.`
  4. `Less chaos. More clarity. Better weeks.`
  5. Single left-aligned primary black CTA button: `Go to your Planner` (`to="/planner"`).
- **Right column (50%):** Interactive Wkly Planner preview unchanged.

## Verification

- Verified all 6 viewports (`1440×900`, `1366×768`, `1024×768`, `768×1024`, `375×812`, `320×720`) in `docs/landing-page-audit/screenshots/milestone-11-11/` with zero horizontal overflow, zero console errors, and exactly 1 hero CTA link (`href="/planner"`).
- `npm run ci:check`: Passed (`test:unit` 18/18 suites, `typecheck`, `lint`, `build`, `staging:check`).
- `npm run test:workspace`: Running in background at report creation time.
