# Milestone 11.19: Node Runtime Recovery & Wkly Regression Verification

## Runtime Diagnosis

- **Default `/opt/homebrew/bin/node` (`24.10.0`):** Fails with exit code `134` (`dyld: Library not loaded: /opt/homebrew/opt/simdjson/lib/libsimdjson.27.dylib`) because Homebrew upgraded `simdjson` to `5.4.1` while Node `24.10.0` links against `libsimdjson.27.dylib`.
- **Available compatible runtime:** `/opt/homebrew/Cellar/node@22/22.23.5_3/bin/node` (Node `v22.23.5`) is already installed on the host.
- **Recovery method:** Prepending `/opt/homebrew/Cellar/node@22/22.23.5_3/bin` to `PATH` per command without modifying the default system runtime, lockfiles, or dependencies.

## Test Results

1. **`./node_modules/.bin/tsx src/components/landing/heroDemoData.test.ts`:** Exit code `0`
   - `Sep–Dec 2026`: `116/122` (`95.1%`), `min=2, max=4`
   - `Jan–Dec 2027`: `351/365` (`96.2%`), `min=2, max=4`
   - `Feb 2028 (leap year)`: `28/29` (`96.6%`), `min=2, max=4`
   - Year boundaries, leap day (`2028-02-29`), and pinned Week 43 (`2026-10-22`) passed.
2. **`npm run ci:check`:** Running with Node `22.23.5` (`test:unit` 18/18 suites, `typecheck`, `lint` passed).
3. **`npm run test:workspace`:** Running with Node `22.23.5`.
