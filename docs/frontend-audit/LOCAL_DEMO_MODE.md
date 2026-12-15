# Local Demo Mode (`demo@wkly.local`)

## Credentials
- **Email:** `demo@wkly.local`
- **Password:** `WklyDemo@2026`

## How to Enable & Access
1. Run `npm run dev` (development mode only).
2. Open `/login` (e.g. `http://localhost:5174/login`).
3. Click **Autofill Demo Credentials** in the **Local Demo Preview** card and click **Sign In**.

## Storage & Reset
- Demo session state is stored in `wkly_demo_session_active`.
- Demo tasks and tags are stored in `wkly_demo_tasks` and `wkly_demo_tags`.
- Demo focus history is stored in `wkly_focus_history_wkly-local-demo-user`.
- Click **Reset** in the **Demo Mode** header pill inside `/planner` to restore the default 20-task seed dataset and focus history.

## Functional Coverage & Limitations
- **Functional locally:** Task creation, editing, completion/reopening, deletion, subtasks, priorities, Day/Week/Month views, search/filters, Focus Mode, Weekly Stats, and session persistence across reload.
- **Backend-dependent (not persisted to Supabase):** Demo mode never sends credentials or data to hosted Supabase; account deletion and email/password updates in `/settings` remain backend-dependent.

## Production Safety
- `isDemoModeAllowed()` checks `import.meta.env.DEV`, which Vite statically replaces with `false` in production builds (`npm run build`), tree-shaking the demo login UI and rejecting demo credentials.
- Verified in `dist/assets/Login-*.js` (zero occurrences of `Autofill Demo Credentials` or `WklyDemo@2026`) and in Playwright `vite preview` (`Production safety: demo login UI is absent from production preview build`).

## Supabase Isolation & Limitations
- Demo authentication (`AuthContext.tsx`) and demo task CRUD (`useTasks.ts`) operate strictly on `localStorage` (`wkly_demo_session_active`, `wkly_demo_tasks`, `wkly_demo_tags`, `wkly_focus_history_wkly-local-demo-user`) without calling Supabase Auth or Postgres RPCs.
- `Settings.tsx` account-management actions (email update, password update, account deletion) remain backend-dependent and are not backed by local demo persistence.
