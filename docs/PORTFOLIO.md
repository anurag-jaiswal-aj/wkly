# Wkly — Portfolio Project Summary

- **Project Name:** Wkly
- **One-Line Summary:** A minimalist, keyboard-first weekly task planner with natural-language quick add, Pomodoro Focus Mode, weekly analytics, and offline-capable task mutations.
- **Problem Solved:** Replaces overwhelming infinite backlogs with an intentional 7-day planning horizon (Monday–Sunday) that keeps daily priorities, focus sprints, and weekly momentum in one calm view.
- **Key Capabilities:** Day/Week/Month views, natural-language task parsing, drag-and-drop reordering, subtasks, color-coded tags, recurring tasks, Pomodoro Focus Mode, weekly statistics, and Light/Dark themes.
- **Architecture & Tech Stack:** React 18, TypeScript, Vite, Tailwind CSS, Framer Motion, `@dnd-kit`, `date-fns`, Supabase (PostgreSQL RPCs, Auth, RLS, Realtime).
- **Important Engineering Decisions:**
  - Deadline-based wall-clock Pomodoro timer (`focusTimer.ts`) immune to background tab throttling.
  - User-scoped offline mutation queue (`useOfflineQueue.ts` + `offlineExecutor.ts`) with head-of-line entity blocking, 3-attempt transient retry capping, and permanent failure retention.
  - Local Demo Mode (`demoMode.ts`) for zero-setup evaluation without backend credentials.
- **Verified Engineering Accomplishments:**
  - `npm run ci:check` passes (18/18 unit test suites, `tsc --noEmit`, `eslint --max-warnings 0`, `vite build`, 5/5 `staging:check`).
  - Playwright browser verification across 8 viewports (`1440x900` down to `320x700`) with zero horizontal overflow and zero console/page errors.
- **Known Limitations:** Live hosted Supabase RPC replay, remote RLS, and hosted Realtime are unverified in the local-only environment.
