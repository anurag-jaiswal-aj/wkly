# Wkly

**Make your week work for you.**

Wkly is a minimalist, keyboard-first personal productivity SaaS built with React, TypeScript, Tailwind CSS, and Supabase. It connects weekly planning, daily execution, Pomodoro focus sprints, and completion insights inside a calm monochrome workspace designed for focus rather than configuration overhead.

| Landing Page | Weekly Planner |
| :---: | :---: |
| ![Wkly Landing Page — Desktop](docs/screenshots/landing-desktop.png) | ![Wkly Planner — Desktop](docs/screenshots/planner-desktop.png) |

---

## Why Wkly

Most task managers stop at capturing an endless list. Wkly keeps your commitments bounded to a clear **7-day planning horizon (Monday–Sunday)** so you can capture quickly, plan realistically, execute with focus, and review what actually happened.

- **Day, Week, and Month Views** — Switch between a single-day schedule, a 7-day weekly board, and a full monthly calendar grid.
- **Natural-Language Quick Add** — Parse dates, times, and priority flags client-side as you type (e.g., `"Team sync Friday 2pm high priority"`).
- **Rich Task Lifecycle** — Priorities (`low`, `medium`, `high`), color-coded tags, ordered subtasks, drag-and-drop reordering, and recurring tasks (daily, weekly, bi-weekly, monthly).
- **Built-In Focus Mode** — Fullscreen Pomodoro sprint timer (`25m` work / `5m` break) with deadline-based wall-clock accuracy, task association, and **device-local** session history (`localStorage`).
- **Weekly Insights** — Real-time completion rate, average tasks per day, focus time, active streak, and daily breakdown chart.
- **Calm Monochrome Design** — Restrained light and dark themes with persisted theme preferences and zero visual clutter.

> **Public `main` vs. Local Development:** This README reflects the committed `main` branch (`e213612`, migrations `001–029`). Newer capabilities documented under `docs/product/` (e.g., True undated Inbox via migration `038`, normalized execution history, Backup v3, and M400–M414 intelligence/usability enhancements) exist as **unreleased local working-tree changes** and are not yet part of `origin/main`.

---

## Product Gallery

| Focus Mode | Weekly Statistics |
| :---: | :---: |
| ![Wkly Focus Mode](docs/screenshots/focus-mode.png) | ![Wkly Weekly Stats](docs/screenshots/planner-stats.png) |

| Landing (Mobile) | Planner (Mobile) |
| :---: | :---: |
| ![Wkly Landing Page — Mobile](docs/screenshots/landing-mobile.png) | ![Wkly Planner — Mobile](docs/screenshots/planner-mobile.png) |

---

## Architecture & Engineering Highlights

- **Frontend:** React 18, TypeScript, Vite, Tailwind CSS, Framer Motion, `@dnd-kit/core` & `@dnd-kit/sortable`, `date-fns`, React Router.
- **Backend & Data:** Supabase (PostgreSQL, Auth, Row-Level Security, `SECURITY DEFINER` RPCs, Realtime). Committed migrations in `HEAD`: `29` (`supabase/migrations/001`–`029_harden_workspace_state_rpcs.sql`).
- **Offline-First Persistence:** Authenticated `createTask`, `updateTask`, `toggleTaskComplete`, and `deleteTask` enqueue into user-scoped `localStorage` (`wkly_offline_queue_<userId>`) when offline and replay via `createSupabaseOfflineExecutor` on reconnect, with a 3-attempt transient retry cap and `PT404`/`PT409` conflict/failure retention. `reorderTasks` (`reorder_tasks_occ`) is intentionally online-only.
- **Account Isolation & Boundaries:** PostgreSQL RLS isolates user data per account. Focus timer and session history remain intentionally **device-local** (`localStorage`).
- **Quality & CI:** `tsx` unit test suites, Playwright E2E, ESLint (`--max-warnings 0`), TypeScript (`tsc --noEmit`), and Vite production builds.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for diagrams, [docs/FEATURES.md](docs/FEATURES.md) for the feature guide, and [docs/PORTFOLIO.md](docs/PORTFOLIO.md) for the portfolio summary.

---

## Getting Started

### Prerequisites
- Node.js 22+ (`v22.23.5` verified)
- npm

### Local Development
```bash
npm install
npm run dev
```

Open the URL printed by Vite (e.g., `http://localhost:5173`). On `/login`, click **Autofill Demo Credentials** and **Sign In** to explore Demo Mode locally without a Supabase backend (`localStorage`-backed via `wkly_demo_tasks`).

### Environment Configuration
Configure your Supabase project URL and anonymous key via `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in a local `.env` file (never commit `.env` files).

---

## Testing & Verification

```bash
npm run test:unit     # Unit test suites (tsx)
npm run typecheck     # TypeScript strict check (tsc --noEmit)
npm run lint          # ESLint (--max-warnings 0)
npm run build         # Production Vite build
npm run ci:check      # Full check: unit + typecheck + lint + build + staging check
```

---

## Known Limitations & Status

- **Hosted staging & production:** **`UNVERIFIED` / `ON HOLD`.** Local CI, unit tests, and Playwright journeys are verified locally; remote hosted Supabase RPC replay, RLS, and Realtime have not been executed in this environment.
- **Focus history:** Intentionally device-local (`localStorage`), not synced across devices.
- **Documentation index:** Additional engineering and historical milestone reports live under `docs/product/` (including [M415 repository hygiene](docs/product/repository-hygiene/README.md) and [M414 Product Reality Lab](docs/product/reality-lab/README.md)).
