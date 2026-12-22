# M183 — Wkly Weekly Review, Personalization & Recovery Completion

## 1. Selective Schedule Recovery Confirmation (`src/components/CommandCenterModal.tsx`)

- Upgraded the **Schedule Recovery** card to support per-task checkbox selection (`selectedRecoveryIds`) and a **Recover Selected (N)** confirmation button, ensuring users can review and selectively accept replacement slots without modifying unselected tasks.

## 2. Customizable Home Workspace (`src/components/CommandCenterModal.tsx`)

- Added a **Customize** toggle in the Daily Workspace header with checkboxes for **Schedule Recovery**, **Unscheduled Priorities**, **Habits & Routines**, and **Daily Capacity**, plus a **Reset** action.
- Persisted in `localStorage` (`wkly_home_sections_v1`) with safe fallback on storage errors.

## 3. Verification Results

- **`npm run ci:check && git diff --check`**: running (`44/44` unit suites, `tsc --noEmit`, `eslint --max-warnings 0`, `vite build`, `staging:check`).
- **Full Chromium Playwright E2E**: running after CI.
