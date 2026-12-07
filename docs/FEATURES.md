# Wkly Feature Guide

- **Planner Views (`DayView`, `WeekView`, `MonthView`):** Switch between 1-day, 7-day, and full-month calendar grids with unified date navigation.
- **Task Lifecycle (`QuickAddTask`, `TaskModal`, `TaskCard`, `ConfirmDialog`):** Create tasks with natural-language parsing, edit title/description/date/priority/recurrence, and delete with confirmation.
- **Priorities:** Assign `low`, `medium`, or `high` priority and filter/sort tasks.
- **Subtasks (`subtaskUtils.ts`):** Add, rename, reorder, and complete checklist items inside `TaskModal`.
- **Tags (`TagPicker.tsx`, `TagsContext.tsx`):** Create color-coded tags and attach/remove them on tasks.
- **Recurrence (`recurrence.ts`):** Schedule `daily`, `weekly`, `biweekly`, or `monthly` tasks; completing an occurrence automatically schedules the next one.
- **Focus Mode (`FocusMode.tsx`, `focusTimer.ts`):** Distraction-free Pomodoro timer (`25m` work / `5m` break) with wall-clock deadline tracking and local session history.
- **Statistics (`StatsPanel.tsx`, `statsUtils.ts`):** Displays weekly completion rate, average tasks per day, focus time, active streak, and daily breakdown.
- **Settings & Themes (`Settings.tsx`, `useTheme.ts`):** Toggle Light/Dark mode (persisted in `localStorage`) and manage account settings.
- **Offline Behavior:** Demo Mode operates locally in `localStorage`; authenticated Supabase mode queues `createTask`, `updateTask`, `toggleTaskComplete`, and `deleteTask` when offline and replays them on reconnect.
