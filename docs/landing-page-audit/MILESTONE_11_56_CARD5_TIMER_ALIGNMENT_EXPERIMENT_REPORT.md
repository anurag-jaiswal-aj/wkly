# Milestone 11.56 — Card 5 Preview Alignment Experiment

## 1. Implementation Details

- **File**: `src/components/landing/LandingBento.tsx`
- Updated Card 5's inner grid from `lg:grid-cols-[calc(40%-20px)_1fr]` (Milestone 11.55, aligned with Card 4) to `lg:grid-cols-[calc(60%+24px)_1fr]` so the Phase 2 Product Design Sprint inner preview aligns with the left edge of Card 2's Focus Timer inset panel.

## 2. Measurements

| Viewport | `c2TimerLeft` | `c5PreviewLeft` | `diff` | `c5PreviewWidth` | `c5PreviewRight` |
|---|---|---|---|---|---|
| `1920×1080` | `1147.39px` | `1146.19px` | `1.20px` | `504.81px` | `1651.00px` |
| `1440×900` | `899.39px` | `898.19px` | `1.20px` | `472.81px` | `1371.00px` |
| `1366×768` | `855.00px` | `853.80px` | `1.20px` | `443.20px` | `1297.00px` |

## 3. Comparison of the Two Alignments

- **Card 4 Alignment (Milestone 11.55)**: Gives the Phase 2 Product Design Sprint preview more horizontal breathing room (`~748px` at `1440×900`) and aligns with the 40:60 split of Row 2 directly above it.
- **Card 2 Focus Timer Alignment (Milestone 11.56)**: Creates a vertical line between Row 1's Focus Timer inset panel and Row 3's preview, but narrows the preview to `472.81px` at `1440×900` (`443.20px` at `1366×768`) while giving the left-side text column ~60% width.

## 4. Responsive & CI Verification

- **8-Viewport Check**: `1920×1080`, `1440×900`, `1366×768`, `1024×768`, `768×1024`, `430×932`, `375×812`, `320×720` all passed with `overflow: false` and `errors: []`.
- **CI**: `PATH="/opt/homebrew/Cellar/node@22/22.23.5_3/bin:$PATH" npm run ci:check` — **exit code `0`** (`test:unit` 18/18 suites, `typecheck`, `lint`, `build`, `staging:check`).

## 5. Screenshots

- `docs/landing-page-audit/screenshots/milestone-11-56/desktop-features-1440-light.png`
- `docs/landing-page-audit/screenshots/milestone-11-56/desktop-features-1440-dark.png`
- `docs/landing-page-audit/screenshots/milestone-11-56/mobile-features-375-light.png`
