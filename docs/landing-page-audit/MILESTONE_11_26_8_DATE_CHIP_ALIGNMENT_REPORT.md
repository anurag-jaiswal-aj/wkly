# Milestone 11.26.8 — Natural Language Quick Add Date Chip: Root-Cause Alignment Report

**Date:** 2026-12-07  
**Final Status:** **PASS**

---

## 1. Root Cause
- The `calendar_today` Material Symbols font glyph in `LandingBento.tsx` had internal font-box ascender/baseline metrics that caused it to sit visibly higher than `"Friday, 2:00 PM"` inside `<Badge>`, even with `items-center` and `leading-none`.

## 2. Exact Fix
- **`src/components/landing/LandingBento.tsx`:** Replaced the Material Symbols `calendar_today` font glyph with a dedicated inline `14×14` SVG calendar icon (`viewBox="0 0 16 16"`, `w-3.5 h-3.5`) inside a fixed `w-3.5 h-4 inline-flex items-center justify-center shrink-0` wrapper and `leading-4` text span, using an explicit `inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-landing-badge` date chip.
- Both the date chip and the adjacent `High Priority` badge now sit on the exact same horizontal alignment axis in Light and Dark themes, on Desktop and Mobile.

## 3. Screenshots
- [`desktop-features-light.png`](file:///Users/anurag/Developer/wkly/docs/landing-page-audit/screenshots/milestone-11-26-8/desktop-features-light.png)
- [`desktop-features-dark.png`](file:///Users/anurag/Developer/wkly/docs/landing-page-audit/screenshots/milestone-11-26-8/desktop-features-dark.png)
- [`mobile-features-light.png`](file:///Users/anurag/Developer/wkly/docs/landing-page-audit/screenshots/milestone-11-26-8/mobile-features-light.png)

## 4. CI Results (Node 22.23.5)
- **`npm run ci:check`**: **Passed** (exit code `0` — `test:unit` 18/18 suites, `typecheck`, `lint`, `build`, `staging:check`).
