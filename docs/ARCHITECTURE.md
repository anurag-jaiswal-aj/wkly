# Wkly Architecture

## System Overview

Wkly is a client-rendered React + TypeScript SPA built with Vite, backed by Supabase (Auth, PostgreSQL RPCs, and Realtime) and a local Demo Mode (`localStorage`).

```mermaid
flowchart LR
  UI["React UI (Planner, Views, Modals)"] --> Hooks["Hooks (useTasks, useOfflineQueue, useTags)"]
  Hooks -->|Demo Mode| Local["localStorage (wkly_demo_tasks)"]
  Hooks -->|Online Supabase| RPC["Supabase RPCs (create_task, update_task, delete_task, toggle_task_complete, reorder_tasks_occ)"]
  Hooks -->|Offline Supabase| Queue["useOfflineQueue (wkly_offline_queue_userId)"]
  Queue -->|Reconnect| Exec["createSupabaseOfflineExecutor"]
  Exec --> RPC
  RPC --> DB["PostgreSQL + RLS"]
  DB -->|postgres_changes| RT["Realtime Subscription (useTasks)"]
  RT --> UI
```

## Key Layers

- **Routing & Auth (`src/App.tsx`, `src/contexts/AuthContext.tsx`):**
  - Public routes (`/`, `/login`, `/register`, `/forgot-password`) and protected routes (`/planner`, `/settings`, `/update-password`) guarded by `ProtectedRoute`.
  - Route-level code splitting via `React.lazy` and `Suspense`.
- **Task State & Mutations (`src/hooks/useTasks.ts`):**
  - Fetches tasks for the active `DateRange` (`DayView`, `WeekView`, `MonthView`) or search query.
  - Uses optimistic UI updates with rollback on error and `viewScopeGeneration` fencing.
- **Offline Queue & Replay (`src/hooks/useOfflineQueue.ts`, `src/lib/offlineExecutor.ts`):**
  - Scopes queued mutations per authenticated user (`wkly_offline_queue_${userId}`) and fails closed when logged out.
  - Classifies errors into `'transient'` (retried up to 3 times before marking `'failed'`) and `'permanent'` (`PT409`, `PT404`, `23505`, `23503`, `42501`, `PGRST*`, `4xx`).
  - `Planner.tsx` triggers `refetch({ background: true })` when `isSyncing` transitions `true -> false`.
- **Realtime (`src/hooks/useTasks.ts`, `src/lib/realtimeTasks.ts`):**
  - Subscribes to `postgres_changes` on `tasks` and `subtasks` scoped by `user_id`, with idempotent `INSERT` handling and `removeChannel` cleanup on unmount.

## Known Limitations

- Live hosted Supabase Realtime, remote RLS, and live RPC replay are not verified in local-only environments.
- React hook-mounting integration tests require `@testing-library/react` / `jsdom` (not installed in `package.json`).
