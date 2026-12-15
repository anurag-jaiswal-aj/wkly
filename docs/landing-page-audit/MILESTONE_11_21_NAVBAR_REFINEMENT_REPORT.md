# Milestone 11.21: Navbar Design, UX & Responsive Refinement

## Audit & Design Decisions

- **Layout & Centering:** `LandingNav.tsx` uses `md:grid md:grid-cols-[1fr_auto_1fr]` with `md:justify-self-end` on the right action group, keeping `"Less chaos. More clarity. Better weeks."` geometrically centered (`0px` offset) across all desktop and tablet viewports (`768px`–`1920px`).
- **Mobile (`< 768px`):** The tagline is hidden (`hidden md:block`) so the brand, theme toggle, and mobile menu/auth actions never collide or overflow at `320px`–`430px`.
- **Theme Toggle & Auth Actions:** Theme toggle updates `aria-label` between `"Switch to dark mode"` and `"Switch to light mode"` with a `44×44px` touch target; `Sign In` (`/login`) and `Get Started` (`/register`) remain visually distinct.

## Verification

- Verified all 8 viewports (`1920×1080`, `1440×900`, `1366×768`, `1024×768`, `768×1024`, `430×932`, `375×812`, `320×720`) in `docs/landing-page-audit/screenshots/milestone-11-21/` with `0px` tagline center offset, zero horizontal overflow, and zero console errors.
- `npm run ci:check` and `npm run test:workspace` running with Node `v22.23.5`.
