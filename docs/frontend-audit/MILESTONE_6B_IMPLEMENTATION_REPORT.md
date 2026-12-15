# Milestone 6B — Calendar Layout and Interaction Redesign Report

## Summary

Milestone 6B addressed structural, responsive, and interaction gaps across `DayView.tsx`, `WeekView.tsx`, `DayColumn.tsx`, and `MonthView.tsx`.

## Changes Implemented

### 1. Day View (`src/components/DayView.tsx`)
- **Current-time indicator label:** Widened the time label container from `w-16` to `w-16 sm:w-20` so `h:mm a` timestamps no longer clip or wrap awkwardly on desktop/tablet.
- **Mobile untimed sidebar:** Bounded the `< lg` untimed tasks sidebar height with `max-h-[38vh] lg:max-h-none` so the hourly schedule remains accessible on smaller screens.
- **Untimed `+ Add` action:** Added a `+ Add` button (`aria-label="Add untimed task"`) in the Untimed Tasks header that calls `onAddTask(format(currentDate, 'yyyy-MM-dd'))`, pre-populating `TaskModal` with the active day's date.
- **Touch-discoverable slot `+ Add task`:** Updated slot `+ Add task` visibility from `opacity-0 group-hover:opacity-100` to `opacity-60 sm:opacity-0 sm:group-hover:opacity-100`.

### 2. Week View (`src/components/WeekView.tsx` & `src/components/DayColumn.tsx`)
- **Double-border removal:** Added `lg:border-r-0` to `DayColumn.tsx` so `WeekView`'s `lg:divide-x` provides a single crisp divider between columns.
- **Mobile auto-scroll to Today:** Added a `weekGridRef` and `useEffect` in `WeekView.tsx` that scrolls `[data-today="true"]` into view when the horizontal snap container overflows on `< lg` viewports.

### 3. Month View (`src/components/MonthView.tsx`)
- **Unbounded expanded cells:** Changed `CalendarDay` height from fixed `max-h-[200px]` to `${expanded ? '' : 'max-h-[200px]'}` so expanded days do not clip tasks.
- **Sticky weekday header:** Added `sticky top-0 z-10 bg-white dark:bg-black` to the `Mon–Sun` header row.
- **Touch-discoverable cell `+` button:** Updated cell `+` button visibility to `opacity-60 sm:opacity-0 sm:group-hover:opacity-100`.

## Verification

- **Workspace E2E (`npm run test:workspace`):** `9 passed (45.7s)`, including the new Milestone 6B test verifying DayView untimed `+ Add` date prepopulation, WeekView/MonthView navigation, mobile horizontal overflow (`375x812`), and responsive screenshots.
- **Screenshots:** Saved under `docs/frontend-audit/milestone-6b/` (`day-desktop-1440.png`, `week-desktop-1440.png`, `month-desktop-1440.png`, `week-tablet-768.png`, `day-tablet-768.png`, `day-mobile-375.png`, `week-mobile-375.png`, `month-mobile-375.png`).
