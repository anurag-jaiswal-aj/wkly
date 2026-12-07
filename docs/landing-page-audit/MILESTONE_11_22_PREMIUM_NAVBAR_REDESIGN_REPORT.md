# Milestone 11.22: Wkly Premium Navbar Redesign

## Files Changed

- `src/components/landing/LandingNav.tsx`

## Wordmark & Composition Treatment

- **Wordmark (`wkly`):** Removed the `W` icon box completely; styled `wkly` as a Swiss-inspired editorial wordmark (`text-xl font-bold tracking-[-0.04em] lowercase font-landing-sans`).
- **Centered Tagline:** `"Less chaos. More clarity. Better weeks."` geometrically centered via `md:grid md:grid-cols-[1fr_auto_1fr]` in `text-[13px] tracking-[0.01em] text-landing-text-secondary`.
- **Right Actions:** Theme toggle, `Sign In` (`/login`), and `Get Started` (`/register`) right-aligned via `md:justify-self-end`.

## Verification

- Verified all 8 viewports (`1920×1080`, `1440×900`, `1366×768`, `1024×768`, `768×1024`, `430×932`, `375×812`, `320×720`) in `docs/landing-page-audit/screenshots/milestone-11-22/` with text-only `"wkly"` wordmark, zero horizontal overflow, and zero console errors.
- `npm run ci:check` and `npm run test:workspace` running with Node `v22.23.5`.
