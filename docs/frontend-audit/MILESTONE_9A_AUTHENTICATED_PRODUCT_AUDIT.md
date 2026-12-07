# Milestone 9A — Authenticated Product Exploration & Functional Audit

## A. Executive Summary
The authenticated Wkly application (`http://localhost:5174/`, explored via Local Demo Mode `demo@wkly.local`) has strong core task-management, calendar, Focus Mode, and Weekly Stats functionality, but exhibits several **P1/P2** functional, console, responsive, and visual-polish issues that should be addressed before a major UI redesign:
- **P1:** `tagStore.ts` still issues live `supabase.co/rest/v1/tags` network requests in Demo Mode (`net::ERR_NAME_NOT_RESOLVED`).
- **P1:** `Warning: Maximum update depth exceeded` in `Planner`, `DayTimedTaskItem`, `MonthTaskItem`, and `FocusMode` (Framer Motion / state update loop).
- **P1:** Clicking **Account Settings** in the `/planner` header updates the URL to `/settings` without unmounting `Planner` unless a full page reload occurs.
- **P2:** Header controls overflow/clip on Tablet (`768×1024`) and Mobile (`375×812`).
- **P2:** Week View (7-column grid at `1440×900`) and Month View task titles are squeezed/truncated to 1–3 characters.

## B. Feature Coverage

| Feature | Tested Interactions | Status | Notes |
|---|---|---|---|
| **Demo Auth (`/login`)** | Autofill, Sign In, Sign Out, reload | Working | Local demo auth works cleanly |
| **Week / Day / Month Views** | View switch, Prev/Next/Today, search, filters | Partial | Functional, but Week/Month task titles squeeze/truncate |
| **TaskModal** | Open/close, fields, priority, tags, subtasks | Working | All fields present |
| **Focus Mode** | Open/close, timer, task association | Partial | Works, but `Maximum update depth exceeded` warning + translucent backdrop bleed |
| **Weekly Stats** | Expand/collapse, metrics, bar chart | Working | Shows `54%` (`7/13`), `1.9` avg, `4 days` streak |
| **Settings (`/settings`)** | Direct navigation, sections | Partial | Client-side link from `/planner` fails to render `/settings`; low-contrast text, no back link |

## C. Screen-by-Screen & Responsive Findings
- **`1440×900` (Desktop):** Zero document horizontal overflow; however, Week View task titles wrap 1 character per line in narrow columns, and `+ New Task` / `Demo Mode` header pills wrap to 2 lines.
- **`768×1024` (Tablet):** Header controls (`Month view`, `View keyboard shortcuts`) clip past `768px` on the right (`833.3px`, `787.5px`).
- **`375×812` (Mobile):** Header period-selector row (`Next period`, `Today`) clips past `375px` (`457.7px`, `546.3px`).
- **Month View:** Task pills truncate to 1–3 characters with cell-level horizontal scrollbars.
- **Focus Mode:** Semi-transparent backdrop lets underlying Planner header/cards bleed through.
- **Settings (`/settings`):** Very low-contrast faded text on white background and no back-to-planner link.

## D. Prioritized Functional & Visual Backlog
1. **P1:** Wire `tagStore.ts` / `TagsContext.tsx` to `loadDemoTags()`/`saveDemoTags()` in Demo Mode so no `supabase.co` requests fire.
2. **P1:** Fix `Maximum update depth exceeded` in `Planner` / `DayTimedTaskItem` / `MonthTaskItem` / `FocusMode`.
3. **P1:** Fix client-side navigation from `/planner` to `/settings`.
4. **P2:** Fix Planner header responsive wrapping/clipping at `768×1024` and `375×812`.
5. **P2:** Improve Week View & Month View task-title readability, Focus Mode backdrop opacity, `/settings` contrast + back link, and `"Found 1 task"` pluralization.

## E. Recommended Redesign Sequence
1. **Milestone 9B — Console & Navigation Stability:** Fix `tagStore` demo isolation, `Maximum update depth exceeded`, and `/settings` client-side routing.
2. **Milestone 9C — Planner Header & Calendar Readability:** Fix `768px`/`375px` header clipping, Week/Month task-card title space, Focus Mode backdrop, and `/settings` contrast/navigation.
