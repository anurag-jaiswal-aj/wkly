# M185 — Wkly Advanced Workspace Capabilities

## 1. Saved Views (`src/utils/savedViews.ts`, `src/utils/savedViews.test.ts`)

- Implemented `SavedView` filter configurations (`My Priorities`, `Due Today`, `Overdue`) with user-scoped persistence (`getSavedViewsStorageKey(userId)`), `loadSavedViews`, `saveSavedViews`, `upsertSavedView`, and `deleteSavedView`.
- Safe fallback to `DEFAULT_SAVED_VIEWS` on missing or malformed storage.

## 2. Command Palette & Planner Integration (`src/pages/Planner.tsx`)

- Registered `DEFAULT_SAVED_VIEWS` into `commandPaletteItems` (`View: My Priorities`, `View: Due Today`, `View: Overdue`), allowing users to search and apply any Saved View directly from `Cmd/Ctrl+K` without duplicating filtering engines.

## 3. Verification Results

- **`./node_modules/.bin/tsx src/utils/savedViews.test.ts`**: PASS (2/2 test groups).
- **`npm run ci:check && git diff --check`**: running (`44/44` unit suites, `tsc --noEmit`, `eslint --max-warnings 0`, `vite build`, `staging:check`).
- **Full Chromium Playwright E2E**: running after CI.
