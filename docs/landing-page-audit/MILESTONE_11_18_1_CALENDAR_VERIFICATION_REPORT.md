# Milestone 11.18.1: Calendar Demo Data Verification & Regression Closure

## Automated Tests Added

- `src/components/landing/heroDemoData.test.ts`:
  - Evaluates `Sep–Dec 2026`, `Jan–Dec 2027`, and `Feb 2028 (leap year)` for `>= 90%` population rate, `2–4` tasks per populated day, and determinism.
  - Verifies year-boundary dates (`2026-12-31`, `2027-01-01`, `2027-12-31`, `2028-01-01`), leap day (`2028-02-29`), and pinned Week 43 (`2026-10-22`).

## Host Runtime Diagnosis

- Only `/opt/homebrew/bin/node` (Node `24.10.0`) is installed on this host.
- Homebrew upgraded `simdjson` to `5.4.1` while Node `24.10.0` links against `/opt/homebrew/opt/simdjson/lib/libsimdjson.27.dylib`, causing `node` / `npm` / `tsx` / `playwright` CLI invocations to exit with code `134` (`dyld: Library not loaded`).
- Because of this host runtime block, `npm run ci:check`, `npm run test:workspace`, and `heroDemoData.test.ts` could not be executed in this shell.

## Browser Verification

- Verified live in the Antigravity browser preview at `http://localhost:5174/` (1440×900 & 375×812) across Week 42, Week 43, Week 44, September 2026 (`30/30` days populated), and November 2026 (`27/30` days populated, `90.0%`), with live checkbox toggling and zero horizontal overflow.
