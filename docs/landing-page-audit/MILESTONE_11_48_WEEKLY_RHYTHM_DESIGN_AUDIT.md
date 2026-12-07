# Milestone 11.48 — Weekly Rhythm Section Design Audit

## 1. Current Implementation & Content Structure

- **Component**: `src/components/landing/LandingWorkflow.tsx` (83 lines, static section `#workflow`, `scroll-mt-20`).
- **Header**: Centered eyebrow (`Weekly Rhythm`), `<h2>` (`How Wkly transforms your week`), and subtitle (`Three simple habits that replace endless task anxiety with steady, focused progress.`).
- **Layout**: 3-column grid (`grid-cols-1 md:grid-cols-3 gap-8 lg:gap-12`) with open columns topped by `border-t-2 border-landing-border-strong pt-6`.
- **Step Data**: Three items (`01`, `02`, `03`) each containing `step`, `badge`, `title`, `tagline`, `description`, and an unused `icon` field (`calendar_today`, `low_priority`, `insights`).

## 2. Browser & Viewport Findings

Captured in Playwright on `http://localhost:5174/` across 6 viewports (`1920×1080`, `1440×900`, `1024×768`, `768×1024`, `430×932`, `375×812`) in light and dark themes:
- **Overflow & Errors**: `overflow: false` on all 6 viewports; `errors: []`.
- **Screenshots**:
  - `docs/landing-page-audit/screenshots/milestone-11-48/desktop-1440-light.png`
  - `docs/landing-page-audit/screenshots/milestone-11-48/desktop-1440-dark.png`
  - `docs/landing-page-audit/screenshots/milestone-11-48/mobile-375-light.png`

## 3. Strengths Worth Preserving

- **Restrained, card-less structure**: Open columns with `border-t-2 border-landing-border-strong` provide a visual breather between the dense Bento grid (`LandingBento.tsx`) and Pricing cards (`LandingPricing.tsx`).
- **Monochrome editorial tokens**: Consistent use of `landing-heading-xl`, `landing-heading-md`, `landing-body-subtle`, `font-landing-mono`, and `tabular-nums` on `01`, `02`, `03`.
- **Clean accessibility & zero motion bloat**: Proper `<section id="workflow">` + `<h2>`/`<h3>` hierarchy and zero unnecessary animations.

## 4. Specific Design & Content Weaknesses

1. **Generic 3-equal-column SaaS pattern**: Three identical-width, identical-weight columns feel like a standard SaaS template rather than an intentional editorial rhythm.
2. **Triple-labeling redundancy**: Each column repeats the step identity three times (`01`, `Step 1 • Scope`, and `Scope the horizon (Monday)`).
3. **Chronological friction in taglines**: `(Monday)` vs. `"Sunday evening or Monday morning"`, and `(Midweek)` for prioritization/tagging/checklists (which happens before execution, not midweek).
4. **Header-to-body disconnect on desktop**: Centered header above left-aligned editorial rules creates a slight visual disconnect at `1440px+`.
5. **Dead/redundant code**: Unused `icon` property in `steps`, `key={idx}` instead of `key={item.step}`, unused `overflow-hidden`, and competing Tailwind + custom `landing-*` typography classes.
6. **Tablet (`768px`) column squeeze**: Jumping directly to `md:grid-cols-3` at `768px` leaves ~213px per column.

## 5. Recommended Design Direction: Asymmetric "Editorial Index"

Replace the centered-header + 3-equal-column grid with an **asymmetric 12-column editorial split** (`lg:grid-cols-12 gap-10 lg:gap-16`):

- **Left Column (`lg:col-span-4`, `lg:sticky lg:top-28`)**: Left-aligned `Weekly Rhythm` eyebrow, `How Wkly transforms your week` heading, and subtitle.
- **Right Column (`lg:col-span-8`)**: A vertical stack of 3 horizontal rows separated by `border-t border-landing-border-strong` (with `border-b` on the final row), where each row pairs:
  - Left: `01` (`tabular-nums`) + a single concise mono phase label (e.g., `Plan · Sun / Mon`).
  - Right: `<h3>` title + `description` (`max-w-[52ch]`).

**Why this is stronger**:
- Eliminates the generic 3-equal-cards/columns SaaS trope.
- Collapses the triple-labeled metadata into one crisp index + phase label.
- Creates genuine top-to-bottom temporal rhythm (`Plan → Structure → Execute`) and contrasts cleanly with the multi-column grids in `LandingBento` and `LandingPricing`.

## 6. Proposed Implementation Scope & Affected Files

- **Affected file**: `src/components/landing/LandingWorkflow.tsx` (only).
- **Changes**:
  - Restructure `<section id="workflow">` to the 12-column asymmetric split on `lg+` (stacking cleanly on `< lg`).
  - Remove unused `icon` property and `overflow-hidden`; key rows by `item.step`.
  - Deduplicate `badge` + `tagline` into a single phase label.

## 7. Proposed Content Refinements (For Approval)

- **01** | Phase: `Plan · Sun / Mon` | Title: `Organize your week`
  - *"Map out your week on Sunday evening or Monday morning. Distribute priorities across Monday through Sunday with realistic daily capacity—no endless backlog guilt."*
- **02** | Phase: `Structure · Ongoing` | Title: `Prioritize your commitments`
  - *"Flag what matters with urgency levels, group work by domain (`#work`, `#health`, `#life`), and break complex projects into calm, actionable checklists."*
- **03** | Phase: `Execute · Daily` | Title: `Focus and make progress`
  - *"Launch full-screen Pomodoro focus mode to power through today's priorities. Check off completed commitments and watch your weekly momentum build in real time."*
