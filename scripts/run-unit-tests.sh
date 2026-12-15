#!/usr/bin/env bash
set -euo pipefail

# Fail-fast unit test runner for wkly
ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT_DIR"

TSX_BIN="./node_modules/.bin/tsx"
if [ ! -x "$TSX_BIN" ]; then
  echo "Error: $TSX_BIN not found or not executable. Run 'npm ci' or 'npm install'." >&2
  exit 1
fi

pattern="${1:-}"

if [ -n "$pattern" ]; then
  # Match specific test suite across utils, lib, hooks, and components
  TEST_FILES=( $(find src/utils src/lib src/hooks src/components -type f \( -name "*${pattern}*.test.ts" -o -name "*${pattern}*.test.mjs" \) | sort) )
  if [ ${#TEST_FILES[@]} -eq 0 ]; then
    echo "Error: No unit test files found matching pattern '$pattern'" >&2
    exit 1
  fi
else
  # Default full inventory in deterministic order
  TEST_FILES=(
    src/utils/calendarGrid.test.ts
    src/utils/dndUtils.test.ts
    src/utils/focusTimer.test.ts
    src/utils/naturalLanguageParser.test.ts
    src/utils/priorityUtils.test.ts
    src/utils/recurrence.test.ts
    src/utils/recurrenceDataIntegrity.test.ts
    src/utils/reminderUtils.test.ts
    src/utils/statsUtils.test.ts
    src/utils/subtaskUtils.test.ts
    src/utils/tagUtils.test.ts
    src/utils/taskRollback.test.ts
    src/utils/taskSlices.test.ts
    src/lib/realtimeTasks.test.ts
    src/lib/tagStore.test.ts
    src/lib/outboxSync.test.ts
    src/lib/outboxRecovery.test.ts
    src/lib/supabaseIndependence.test.ts
    src/lib/ephemeralHarnessGuards.test.ts
    src/lib/taskModalAndMutation.test.ts
    src/utils/offlineQueue.test.ts
    src/lib/offlineExecutor.test.ts
    src/lib/demoMode.test.ts
    src/hooks/useNotifications.test.ts
    src/components/landing/heroDemoData.test.ts
  )
fi

echo "=================================================="
echo " WKLY UNIT TEST RUNNER (${#TEST_FILES[@]} suites)"
echo " Fail-fast mode: ACTIVE"
echo " Binary: $TSX_BIN"
echo "=================================================="

TOTAL_SUITES=${#TEST_FILES[@]}
PASSED_SUITES=0

for f in "${TEST_FILES[@]}"; do
  if [ ! -f "$f" ]; then
    echo "Error: Test file '$f' does not exist!" >&2
    exit 1
  fi
  echo ""
  echo ">>> [SUITE $((PASSED_SUITES + 1))/$TOTAL_SUITES] Running $f"
  if [[ "$f" == *.mjs ]]; then
    node --test "$f" || {
      echo "" >&2
      echo "==================================================" >&2
      echo " [FAIL-FAST ABORT] Suite failed: $f" >&2
      echo " Aborting test run with exit code 1" >&2
      echo "==================================================" >&2
      exit 1
    }
  else
    "$TSX_BIN" "$f" || {
      echo "" >&2
      echo "==================================================" >&2
      echo " [FAIL-FAST ABORT] Suite failed: $f" >&2
      echo " Aborting test run with exit code 1" >&2
      echo "==================================================" >&2
      exit 1
    }
  fi
  PASSED_SUITES=$((PASSED_SUITES + 1))
done

echo ""
echo "=================================================="
echo " SUCCESS: All $PASSED_SUITES / $TOTAL_SUITES unit test suites passed!"
echo "=================================================="
exit 0
