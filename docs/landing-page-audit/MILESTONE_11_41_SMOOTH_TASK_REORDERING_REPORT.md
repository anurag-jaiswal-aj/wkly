# Milestone 11.41 — Smooth Task Reordering Animation

## 1. Implementation Details

- **File Modified**: `src/components/landing/LandingPreview.tsx`
- **Framer Motion Integration**:
  - Imported `motion` and `useReducedMotion` from `framer-motion`.
  - Converted the shared `renderTaskCard` wrapper from `<div>` to `<motion.div key={task.id} ...>` so all calendar views (Day, Week desktop, Week mobile, and Month selected-day agenda) share the exact same layout animation behavior.
  - Used `layout={shouldReduceMotion ? false : 'position'}` to animate only card position without scaling or distorting text, borders, tags, or subtask indicators.
  - Configured a restrained, non-bouncy spring transition: `{ type: 'spring', stiffness: 420, damping: 36, mass: 0.8 }`.
  - Switched CSS `transition-all duration-150` on the card wrapper to `transition-colors duration-150` so CSS transitions do not conflict with Framer Motion's layout transform.

## 2. Reduced-Motion Behavior

- `useReducedMotion()` is checked on render. When `prefers-reduced-motion: reduce` is active, `layout` is set to `false` and `transition` is `{ duration: 0 }`, disabling layout movement animations while preserving immediate completion state updates and ordering.

## 3. Browser Interaction Results

Verified in Playwright on `http://localhost:5174/#preview` with zero console/page errors (`errors: []`):
- **Pending → Completed & Completed → Pending**: Checkbox updates immediately; completed task smoothly repositions to the top of its day's list, and toggling back to pending smoothly repositions it below completed tasks.
- **Rapid Consecutive Toggles**: Multiple consecutive checkbox clicks completed without flickering, duplicate cards, or broken ordering.
- **All Views & Themes**: Verified in Week (desktop & mobile), Day, and Month views across light and dark themes.
- **Reduced Motion**: Verified with `reducedMotion: "reduce"` context.

## 4. Screenshots

- `docs/landing-page-audit/screenshots/milestone-11-41/desktop-day-light.png`
- `docs/landing-page-audit/screenshots/milestone-11-41/desktop-month-dark.png`
- `docs/landing-page-audit/screenshots/milestone-11-41/desktop-week-dark.png`
- `docs/landing-page-audit/screenshots/milestone-11-41/mobile-week-light.png`

## 5. CI Verification

- `PATH="/opt/homebrew/Cellar/node@22/22.23.5_3/bin:$PATH" npm run ci:check` — **exit code `0`** (`test:unit` 18/18 suites, `typecheck`, `lint`, `build`, `staging:check`).
