# Milestone 11.18: Dense, Realistic Calendar Demo Data

## Data-Generation Approach

Created `src/components/landing/heroDemoData.ts` (`getDemoTasksForDate(dateStr)`):
- **Pinned Week 43 (`2026-10-19` to `2026-10-25`):** Preserves the exact initial Week 43 / Oct 22 tasks.
- **Deterministic Date-Based Generator:** For any other `YYYY-MM-DD` date, hashes the date string deterministically:
  - `hash % 13 !== 0` → `12/13 ≈ 92.3%` of days populated (`>= 90%` required, `<= 10%` empty).
  - Every populated day has `2 + (hash % 3)` tasks (`2`, `3`, or `4` tasks; min `2`, max `4`).
  - Realistic task pool of 18 varied productivity/engineering/design/research/planning titles with ~67% deterministic completion.
- Updated `src/components/landing/HeroPlannerPreview.tsx` to read from `getDemoTasksForDate(dateStr)` with a single shared `doneOverrides` map so task toggling stays consistent across Day, Week, and Month views.

## Runtime & Test Status

- `node` / `npm` commands on this host currently fail with `dyld: Library not loaded: /opt/homebrew/opt/simdjson/lib/libsimdjson.27.dylib` (Homebrew `simdjson` 5.4.1 / `node` 24.10.0 mismatch), so `npm run ci:check` and `npm run test:workspace` could not be executed in this shell.
- Verified visually and interactively via Antigravity browser preview at `http://localhost:5174/`.
