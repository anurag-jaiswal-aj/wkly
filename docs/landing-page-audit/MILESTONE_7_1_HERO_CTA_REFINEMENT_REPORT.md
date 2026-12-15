# Milestone 7.1: Remove Eyebrow & Add Secondary CTA

## Summary of Changes

Updated `src/components/landing/LandingHero.tsx` to:
1. **Remove the eyebrow badge**: Removed the `<Badge>` element (`"A clearer way to plan your week · Built for focused work"`) and its unused `Badge` import.
2. **Add secondary CTA**: Added `"Explore the Planner"` (`variant="secondary"`, `size="lg"`, `href="#preview"`, `onClick={handleScrollToPreview}`) immediately beside `"Go to your Planner"` in the authenticated `user` branch (matching the existing unauthenticated branch).

## Verification

- `npm run ci:check`: Passed (`test:unit` 18/18 suites, `typecheck`, `lint`, `build`, `staging:check`).
- Browser screenshots captured at `http://localhost:5174/` for `1440x900`, `1366x768`, `375x812`, and `320x720` in `docs/landing-page-audit/screenshots/milestone-7-1/`.
