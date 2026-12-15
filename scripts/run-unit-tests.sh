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

TEST_FILES=()
if [ -n "$pattern" ]; then
  # Match specific test suite under src
  while IFS= read -r f; do
    TEST_FILES+=("$f")
  done < <(find src -type f \( -name "*${pattern}*.test.ts" -o -name "*${pattern}*.test.mjs" \) -not -path '*/node_modules/*' -not -name '*.e2e.test.*' | LC_ALL=C sort)
  if [ ${#TEST_FILES[@]} -eq 0 ]; then
    echo "Error: No unit test files found matching pattern '$pattern'" >&2
    exit 1
  fi
else
  # Auto-discover all unit test suites under src in deterministic order
  while IFS= read -r f; do
    TEST_FILES+=("$f")
  done < <(find src -type f \( -name "*.test.ts" -o -name "*.test.mjs" \) -not -path '*/node_modules/*' -not -name '*.e2e.test.*' | LC_ALL=C sort)
  if [ ${#TEST_FILES[@]} -eq 0 ]; then
    echo "Error: No unit test files found under src/" >&2
    exit 1
  fi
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
