# Milestone 11.20: Week View Header Alignment

## Files Changed

- `src/components/landing/HeroPlannerPreview.tsx`

## Changes Made

- Updated the calendar window header to `px-3.5 sm:px-4 py-3 ... flex flex-wrap xl:flex-nowrap items-center justify-between gap-2`.
- Added `min-w-0` + `whitespace-nowrap truncate` on the date range, `whitespace-nowrap shrink-0` on the `Week 43` badge, and `shrink-0` on the right group (`17 of 23 completed · 74%` + `Day / Week / Month` segmented control).

## Verification

- Verified single-row desktop Week header (`leftTop` vs `rightTop` diff `<= 6px` from `items-center`) at `1920×1080`, `1440×900`, and `1366×768`.
- Verified all 8 viewports (`1920×1080`, `1440×900`, `1366×768`, `1024×768`, `768×1024`, `430×932`, `375×812`, `320×720`) in `docs/landing-page-audit/screenshots/milestone-11-20/` with zero horizontal overflow and zero console errors.
- `npm run ci:check` and `npm run test:workspace` running with Node `v22.23.5`.
