# Wkly — Minimalist Weekly Planner

**Less chaos. More clarity. Better weeks.**

Wkly is a minimalist, keyboard-first weekly task planner built with React, TypeScript, Tailwind CSS, and Supabase. It bounds your focus to a clear 7-day planning horizon (Monday–Sunday) with natural-language quick add, subtasks, tags, recurring tasks, a built-in Pomodoro Focus Mode, and weekly completion analytics.

---

## Key Features

- **Day, Week, and Month Views:** Switch between a 7-day weekly board, a focused single-day schedule, and a full monthly calendar grid.
- **Natural-Language Quick Add:** Parse dates, times, and priority flags client-side as you type (e.g., `"Team sync Friday 2pm high priority"`).
- **Task Lifecycle & Organization:** Rich task editor with title, description, priority (`low`, `medium`, `high`), color-coded tags, ordered subtasks, and drag-and-drop reordering.
- **Recurring Tasks:** Daily, weekly, bi-weekly, and monthly recurrence with automatic next-occurrence creation on completion.
- **Built-In Focus Mode:** Fullscreen Pomodoro sprint timer (`25m` work / `5m` break) with deadline-based wall-clock accuracy, task association, and **device-local** session history (`localStorage`).
- **Weekly Statistics:** Real-time completion rate, average tasks per day, focus time, active streak, and daily breakdown bar chart.
- **Light & Dark Themes:** Restrained monochrome and warm-neutral design system with persisted theme preference.
- **Demo Mode & Offline Support:** Local demo preview mode (`localStorage`-backed) and user-scoped offline queue (`useOfflineQueue`) with transient retry capping and permanent failure retention.

> **Note:** Additional capabilities documented under `docs/product/` (e.g., True undated Inbox via migration `038`, normalized execution history, Backup v3, and M400–M414 intelligence/usability enhancements) exist as **unreleased local working-tree changes** and are not yet part of `origin/main` at `d0eca14`.

---

## Technology Stack

- **Frontend:** React 18, TypeScript, Vite, Tailwind CSS, Framer Motion, `@dnd-kit/core` & `@dnd-kit/sortable`, `date-fns`, React Router
- **Backend / Data:** Supabase (PostgreSQL, Auth, Row-Level Security, `SECURITY DEFINER` RPCs, Realtime)
- **Testing & Quality:** `tsx` unit test suites, Playwright E2E, ESLint (`--max-warnings 0`), TypeScript (`tsc --noEmit`)

---

## Architecture Overview

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for full diagrams and details, [docs/FEATURES.md](docs/FEATURES.md) for the feature guide, and [docs/PORTFOLIO.md](docs/PORTFOLIO.md) for the portfolio summary.

---

## Getting Started

### Prerequisites
- Node.js 22+ (`v22.23.5` verified)
- npm

### Installation & Local Development

```bash
npm install
npm run dev
```

Open `http://localhost:5173` (or the port printed by Vite). On `/login`, click **Autofill Demo Credentials** and **Sign In** to explore the application locally without a Supabase backend.

### Configuration
Configure your Supabase project URL and anonymous key via Vite environment variables (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`) in a local `.env` file (never commit `.env` files).

---

## Testing Commands

```bash
# Run unit test suites
npm run test:unit

# Run TypeScript typecheck
npm run typecheck

# Run ESLint (zero warnings allowed)
npm run lint

# Build production bundle
npm run build

# Run full CI check (unit tests + typecheck + lint + build + staging check)
npm run ci:check
```

---

## Offline Functionality, Security & Known Limitations

- **Demo Mode:** Fully functional offline using `localStorage` (`wkly_demo_tasks`).
- **Authenticated Supabase Mode:** `createTask`, `updateTask`, `toggleTaskComplete`, and `deleteTask` enqueue into user-scoped `localStorage` (`wkly_offline_queue_<userId>`) when offline and replay via `createSupabaseOfflineExecutor` on reconnect (with a 3-attempt transient retry cap and `PT404`/`PT409` permanent failure retention). `reorderTasks` (`reorder_tasks_occ`) is intentionally online-only.
- **Committed Database Migrations (`HEAD`):** `29` migrations under `supabase/migrations/` (head in committed `HEAD`: `029_harden_workspace_state_rpcs.sql`).
- **Intentional Boundaries:** Focus timer and session history are **device-local** (`localStorage`) and are not synced across devices.
- **Verification Boundaries:** Local CI, unit tests, and Demo-mode Playwright journeys are verified. **Hosted staging and production remain `UNVERIFIED` / `ON HOLD`.**

---

## Screenshots

| Landing (Desktop) | Planner (Desktop) |
| :---: | :---: |
| ![Landing Desktop](docs/screenshots/landing-desktop.png) | ![Planner Desktop](docs/screenshots/planner-desktop.png) |

| Focus Mode | Weekly Stats |
| :---: | :---: |
| ![Focus Mode](docs/screenshots/focus-mode.png) | ![Weekly Stats](docs/screenshots/planner-stats.png) |

| Landing (Mobile) | Planner (Mobile) |
| :---: | :---: |
| ![Landing Mobile](docs/screenshots/landing-mobile.png) | ![Planner Mobile](docs/screenshots/planner-mobile.png) |
