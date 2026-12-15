#!/usr/bin/env bash
set -euo pipefail

SERVER_MODE="preview"
INSTALL_BROWSERS="0"
PASSTHROUGH_ARGS=()

for arg in "$@"; do
  case "$arg" in
    --dev)
      SERVER_MODE="dev"
      ;;
    --preview)
      SERVER_MODE="preview"
      ;;
    --install)
      INSTALL_BROWSERS="1"
      ;;
    *)
      PASSTHROUGH_ARGS+=("$arg")
      ;;
  esac
done

if [ "$INSTALL_BROWSERS" = "1" ]; then
  echo "Installing Chromium browser for Playwright..."
  npx playwright install chromium
fi

export RUN_E2E=1
export E2E_SERVER_MODE="$SERVER_MODE"
export PLAYWRIGHT_PORT="${PLAYWRIGHT_PORT:-5175}"
export PLAYWRIGHT_BASE_URL="${PLAYWRIGHT_BASE_URL:-http://localhost:${PLAYWRIGHT_PORT}}"

if [ "$SERVER_MODE" = "preview" ]; then
  echo "Building application for preview E2E..."
  export VITE_SUPABASE_URL="https://hermetic-e2e.supabase.co"
  export VITE_SUPABASE_ANON_KEY="hermetic-e2e-anon-key"
  npm run build
fi

echo "Running hermetic Playwright E2E suite ($SERVER_MODE mode on $PLAYWRIGHT_BASE_URL)..."
npx playwright test "${PASSTHROUGH_ARGS[@]}"

echo "Done"
