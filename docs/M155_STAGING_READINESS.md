# M155 — Hosted Supabase Staging Readiness & Verification Checklist

## Status

**BLOCKED — HOSTED CONFIGURATION REQUIRED**

- No `.env.staging` or `.env.local` exists in `/path/to/wkly-preview`.
- The configured `VITE_SUPABASE_URL` hostname in `.env` fails DNS resolution (`ENOTFOUND`).
- No hosted migrations, hosted user creation, deployments, or secret modifications were performed.

## Read-Only Security & Architecture Audit

| Area | Status | Notes |
| --- | --- | --- |
| Supabase client initialization | Verified locally | `src/lib/supabase.ts` validates HTTP/HTTPS URLs and non-placeholder anon keys, uses safe fallback credentials if unconfigured, and wraps `fetch` with a 15s `AbortController` timeout. |
| Session persistence & cleanup | Verified locally | `clearLocalSupabaseSession()` removes only the derived `sb-<ref>-auth-token` and PKCE verifier keys. `AuthContext` clears user-scoped caches on sign-out/switch. |
| Demo Mode production guard | Verified locally | `isDemoModeAllowed()` defaults strictly to `import.meta.env.DEV`; blocked in production builds. |
| Client-side secret exposure | Verified locally | Only `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are referenced in frontend code. Zero sourcemaps emitted in `dist/assets/`. |
| Migrations sequence | Verified locally | Forward-only chain `001_initial_schema.sql` through `024_tag_name_validation.sql` validated by `npm run staging:check` (7/7 checks). |
| Deployment SPA routing | Verified locally | Both `vercel.json` and `netlify.toml` rewrite `/*` → `/index.html` (`200`) so direct loads of `/home`, `/inbox`, `/planner`, `/projects`, `/goals`, `/focus`, `/insights`, `/templates`, `/settings` resolve properly. |
| User-scoped local storage | Verified locally | All `wkly_*` keys include `userId` with `hydratedKeyRef` account-switch fencing. |
| Project & Goal deletion safety | Verified locally | `deleteProjectSafe` unlinks `taskProjectMap` entries without deleting tasks; `deleteGoalSafe` clears `goalId` without deleting projects or tasks. |
| Project-wide task progress | Fixed in M155 | `useProjectTasks` fetches all `taskProjectMap` IDs in bounded chunks of 50 (cap 500), scoped by `.eq('user_id', userId)`, merged with live Planner slices so future-dated template tasks count immediately. |

## 12-Item Hosted Staging Verification Checklist

Run against a dedicated hosted staging Supabase project once `.env.staging` is provisioned and explicitly authorized:

1. **Sign-up** — Register a fresh staging user; verify email confirmation flow or auto-confirm policy.
2. **Sign-in** — Sign in via `/login`; verify redirect to `/planner`.
3. **Sign-out** — Sign out; verify local Supabase session and user-scoped caches clear and protected routes redirect to `/login`.
4. **Session persistence after refresh** — Reload on `/planner`, `/projects`, and `/goals`; verify session stays active without flickering to `/login`.
5. **Password recovery** — Request reset at `/forgot-password`, follow email link to `/update-password`, update password, and sign in with the new password. Verify staging redirect URL is allowlisted in Supabase Auth settings.
6. **User A / User B data isolation (RLS)** — Create tasks, tags, and subtasks as User A; verify User B cannot read, mutate, or delete User A records via UI or direct API calls.
7. **Task CRUD** — Create, edit, reschedule, add subtasks/tags, complete, reopen, and delete tasks across Day, Week, and Month views.
8. **Project & Goal persistence** — Create a Goal and linked Project (including from a template with future-dated tasks), verify counts across reloads, and verify safe deletion preserves tasks.
9. **Realtime synchronization** — Open two authenticated sessions for the same user; verify task/tag mutations propagate cleanly between tabs without reload.
10. **Offline queue & reconnect** — Toggle offline, create/edit/complete tasks, reconnect, and verify deterministic replay without duplicates.
11. **PT409 conflict recovery** — Trigger a concurrent edit on the same task from two sessions; verify conflict messaging and clean refresh recovery.
12. **Migration compatibility** — Confirm migrations `001`–`024` are applied cleanly on staging with no drift against `supabase/migrations/`.
