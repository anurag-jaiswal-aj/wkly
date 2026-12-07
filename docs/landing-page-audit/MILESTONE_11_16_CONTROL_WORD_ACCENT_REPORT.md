# Milestone 11.16: Highlight "control" in Red

## Files Changed

- `src/components/landing/LandingHero.tsx`: Wrapped `control` in `<span className="text-red-600 dark:text-red-500">control</span>` inside `"Take control of your week."`.

## Verification

- `node` / `npm` commands on this host currently fail with `dyld: Library not loaded: /opt/homebrew/opt/simdjson/lib/libsimdjson.27.dylib` (Homebrew `simdjson` 5.4.1 / `node` 24.10.0 mismatch).
- Verified visually via Antigravity browser subagent at `http://localhost:5174/`.
