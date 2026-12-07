# Milestone 11.61 — Complete Final CTA Section Rebuild

## 1. Removed from Previous Composition

- Removed the large rounded card container (`rounded-landing-window border bg-landing-card shadow-landing-elevated`).
- Removed the centered vertical stack, the 7-day decorative dot/bar motif, and the `Badge` component.

## 2. New Asymmetric Editorial Composition (`src/components/landing/LandingCTA.tsx`)

- **Open Editorial Section**: `border-t border-landing-border-subtle bg-landing-bg` with `py-16 sm:py-20 lg:py-24`.
- **Left Column (`lg:col-span-7`)**: Uppercase mono eyebrow (`Fast • Focused • Minimal`) and dominant `<h2>` (`Make space for what matters this week.`) at `lg:text-[3.25rem] leading-[1.08]`.
- **Right Column (`lg:col-span-5`)**: Existing description (`max-w-[46ch]`) paired with `Start planning free` (`/register`) and `Sign In` (`/login`).
- **Bottom Reassurance Strip**: `mt-12 sm:mt-14 pt-6 border-t border-landing-border-subtle` displaying the three trust points (`No credit card required`, `Works offline, syncs everywhere`, `Keyboard-first workflow`) in a balanced horizontal row.

## 3. Browser, Responsive & CI Verification

- **CTA Links**: `Start planning free` → `/register`, `Sign In` → `/login`.
- **8-Viewport Check**: `1920×1080`, `1440×900`, `1366×768`, `1024×768`, `768×1024`, `430×932`, `375×812`, `320×720` all passed in light and dark themes with `overflow: false` and `errors: []`.
- **CI**: `PATH="/opt/homebrew/Cellar/node@22/22.23.5_3/bin:$PATH" npm run ci:check` — **exit code `0`** (`test:unit` 18/18 suites, `typecheck`, `lint`, `build`, `staging:check`).

## 4. Screenshots

- `docs/landing-page-audit/screenshots/milestone-11-61/desktop-cta-1440-light.png`
- `docs/landing-page-audit/screenshots/milestone-11-61/desktop-cta-1440-dark.png`
- `docs/landing-page-audit/screenshots/milestone-11-61/mobile-cta-375-light.png`
