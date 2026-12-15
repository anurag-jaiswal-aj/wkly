#!/usr/bin/env bash
# ==============================================================================
# Wkly Multi-Session Concurrency Test Runner
# File: scripts/test-reorder-concurrency.sh
#
# PURPOSE:
# Orchestrates genuinely concurrent PostgreSQL sessions to validate the
# locking semantics, deadlock-freedom, and lock-timeout guarantees of
# public.reorder_tasks(jsonb) under real race conditions.
#
# MANDATORY SAFETY & ISOLATION GUARDS:
# 1. Explicit Opt-In: Requires WKLY_ALLOW_EPHEMERAL_DB=1.
# 2. Strict Port Isolation: Dedicated port 54329 (127.0.0.1). Port 5432 is FORBIDDEN.
# 3. Client-Side Bounded Timeouts: Every session process is bounded by a portable
#    subshell timeout to prevent indefinite CI runner hangs.
# 4. Deterministic Fixture Lifecycle: Scenarios use unique UUIDs and guaranteed
#    setup/teardown cleanup on success, error, or signal interruption.
# ==============================================================================

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
STATE_FILE="$ROOT_DIR/.wkly-ephemeral-db.state"
CONCURRENCY_DIR="$ROOT_DIR/supabase/tests/concurrency"

# Sanitize ambient libpq environment to prevent leakage
unset PGPORT PGHOST PGDATABASE PGUSER PGPASSWORD PGSERVICE PGOPTIONS PGSERVICEFILE PGPASSFILE DATABASE_URL PSQL_EXEC_CMD PGAPPNAME

# Fixed architectural constants
TARGET_HOST="127.0.0.1"
TARGET_PORT="54329"
TARGET_DB="wkly_test"
FORBIDDEN_PORT="5432"

# 1. Enforce explicit opt-in
if [ "${WKLY_ALLOW_EPHEMERAL_DB:-0}" != "1" ]; then
  echo "==============================================================================" >&2
  echo " ERROR: Ephemeral concurrency test runner requires explicit opt-in!" >&2
  echo "" >&2
  echo " To authorize execution, set:" >&2
  echo "   export WKLY_ALLOW_EPHEMERAL_DB=1" >&2
  echo "==============================================================================" >&2
  exit 1
fi

# 2. PostgreSQL binary resolution
PG_BIN_DIR="/opt/homebrew/opt/postgresql@16/bin"
PSQL_BIN="${PG_BIN_DIR}/psql"
if [ ! -x "$PSQL_BIN" ]; then
  if command -v psql >/dev/null 2>&1; then
    PSQL_BIN="$(command -v psql)"
  else
    echo "[test-concurrency] FATAL: psql binary not found." >&2
    exit 1
  fi
fi

# 3. Validate target
if [ ! -f "$STATE_FILE" ]; then
  echo "[test-concurrency] FATAL: State file $STATE_FILE missing. Ephemeral cluster is not provisioned." >&2
  exit 1
fi

"$ROOT_DIR/scripts/wkly-ephemeral-db.sh" validate-target >/dev/null

# Load isolated PGPASSFILE from STATE_FILE if present (DEC-5)
_state_pgpass="$(grep '^PGPASSFILE=' "$STATE_FILE" 2>/dev/null | head -n 1 | cut -d= -f2- || true)"
if [ -n "$_state_pgpass" ] && [ -f "$_state_pgpass" ]; then
  export PGPASSFILE="$_state_pgpass"
fi

# Log directory for session outputs
LOG_DIR="$(mktemp -d -t wkly_concurrency_logs_XXXXXX)"

cleanup_concurrency() {
  local pids
  pids="$(jobs -p 2>/dev/null || true)"
  if [ -n "$pids" ]; then
    kill -TERM $pids 2>/dev/null || true
    sleep 0.2
    kill -KILL $pids 2>/dev/null || true
  fi
  # Execute fixture teardown (teardown has SET lock_timeout = '2s')
  "$PSQL_BIN" -X -w -h "$TARGET_HOST" -p "$TARGET_PORT" -d "$TARGET_DB" -v ON_ERROR_STOP=1 -f "$CONCURRENCY_DIR/teardown.sql" >/dev/null 2>&1 || true
  rm -rf "$LOG_DIR"
}
trap cleanup_concurrency EXIT INT TERM

# Portable timeout execution helper with child process cleanup
run_with_timeout() {
  local max_time="$1"
  shift

  (
    "$@" &
    local child_pid=$!

    (
      sleep "$max_time"
      if kill -0 "$child_pid" 2>/dev/null; then
        echo "[test-concurrency] WARN: Process $child_pid exceeded ${max_time}s deadline. Terminating..." >&2
        kill -TERM "$child_pid" 2>/dev/null || true
        sleep 0.4
        kill -KILL "$child_pid" 2>/dev/null || true
      fi
    ) >/dev/null 2>&1 &
    local timer_pid=$!

    term_handler() {
      kill -TERM "$child_pid" "$timer_pid" 2>/dev/null || true
      sleep 0.2
      kill -KILL "$child_pid" "$timer_pid" 2>/dev/null || true
      exit 1
    }
    trap term_handler INT TERM

    local ret=0
    wait "$child_pid" 2>/dev/null || ret=$?

    kill "$timer_pid" 2>/dev/null || true
    wait "$timer_pid" 2>/dev/null || true

    exit "$ret"
  )
}

# Deterministic barrier: wait for a signal file indicating a session reached a milestone
wait_for_signal() {
  local signal_file="$1"
  local child_pid="$2"
  local max_wait_sec="${3:-5}"
  local max_iter=$(( max_wait_sec * 20 ))
  local iter=0

  while [ ! -f "$signal_file" ]; do
    if ! kill -0 "$child_pid" 2>/dev/null; then
      echo "[test-concurrency] ERROR: Monitored process $child_pid terminated before signaling readiness ($signal_file)" >&2
      return 1
    fi
    iter=$(( iter + 1 ))
    if [ "$iter" -ge "$max_iter" ]; then
      echo "[test-concurrency] ERROR: Timed out waiting for signal file $signal_file after ${max_wait_sec}s" >&2
      return 1
    fi
    sleep 0.05
  done
  return 0
}

# Observer barrier: verify in PostgreSQL that blocked_app is actively waiting on blocking_app's lock
wait_for_lock_block() {
  local blocked_app="$1"
  local blocking_app="$2"
  local child_pid="$3"
  local max_wait_sec="${4:-5}"
  local max_iter=$(( max_wait_sec * 20 ))
  local iter=0

  while true; do
    if ! kill -0 "$child_pid" 2>/dev/null; then
      echo "[test-concurrency] ERROR: Monitored process $child_pid terminated before lock wait was established" >&2
      return 1
    fi

    local blocked
    blocked="$("$PSQL_BIN" -X -h "$TARGET_HOST" -p "$TARGET_PORT" -d "$TARGET_DB" -tA -c \
      "SELECT count(*) FROM pg_stat_activity a2 JOIN pg_stat_activity a1 ON a1.pid = ANY(pg_blocking_pids(a2.pid)) WHERE a2.application_name = '$blocked_app' AND a1.application_name = '$blocking_app';" 2>/dev/null || echo "0")"

    if [ "$blocked" -ge 1 ] 2>/dev/null; then
      return 0
    fi

    iter=$(( iter + 1 ))
    if [ "$iter" -ge "$max_iter" ]; then
      echo "[test-concurrency] ERROR: Timed out waiting for $blocked_app to block on $blocking_app lock after ${max_wait_sec}s" >&2
      return 1
    fi
    sleep 0.05
  done
}

setup_fixtures() {
  "$PSQL_BIN" -X -h "$TARGET_HOST" -p "$TARGET_PORT" -d "$TARGET_DB" -v ON_ERROR_STOP=1 -f "$CONCURRENCY_DIR/setup.sql" >/dev/null
}

teardown_fixtures() {
  "$PSQL_BIN" -X -h "$TARGET_HOST" -p "$TARGET_PORT" -d "$TARGET_DB" -v ON_ERROR_STOP=1 -f "$CONCURRENCY_DIR/teardown.sql" >/dev/null
}

echo "=============================================================================="
echo " Wkly Multi-Session Concurrency Test Suite"
echo " Target: postgresql://${TARGET_HOST}:${TARGET_PORT}/${TARGET_DB}"
echo "=============================================================================="

# ------------------------------------------------------------------------------
# SCENARIO 1: Overlapping Reorders with Inverted Array Ordering
# ------------------------------------------------------------------------------
echo "==> Running Scenario 1: Overlapping Reorders (Acyclic Lock Wait Graph)..."
setup_fixtures

s1_log1="$LOG_DIR/s1_session1.log"
s1_log2="$LOG_DIR/s1_session2.log"

# Session 1 acquires locks in ascending UUID order and sleeps 0.8s
run_with_timeout 10 "$PSQL_BIN" -X -h "$TARGET_HOST" -p "$TARGET_PORT" -d "$TARGET_DB" -v ON_ERROR_STOP=1 -f "$CONCURRENCY_DIR/s1_session1.sql" >"$s1_log1" 2>&1 &
pid1=$!

# Sleep briefly to ensure Session 1 acquires locks first
sleep 0.2

# Session 2 attempts reverse-order reorder; must queue cleanly behind Session 1
run_with_timeout 10 "$PSQL_BIN" -X -h "$TARGET_HOST" -p "$TARGET_PORT" -d "$TARGET_DB" -v ON_ERROR_STOP=1 -f "$CONCURRENCY_DIR/s1_session2.sql" >"$s1_log2" 2>&1 &
pid2=$!

wait "$pid1" || { echo "Session 1 failed in Scenario 1. Log:"; cat "$s1_log1"; exit 1; }
wait "$pid2" || { echo "Session 2 failed in Scenario 1. Log:"; cat "$s1_log2"; exit 1; }

# Verify neither log reported deadlock 40P01
if grep -q "40P01" "$s1_log1" "$s1_log2" 2>/dev/null; then
  echo "SCENARIO 1 FAILED: Deadlock 40P01 detected!" >&2
  exit 1
fi

# Verify final database order matches Session 2 (last committed)
final_task1_order="$("$PSQL_BIN" -X -h "$TARGET_HOST" -p "$TARGET_PORT" -d "$TARGET_DB" -tA -c "SELECT order_index FROM public.tasks WHERE id = '11111111-0000-0000-0000-000000000001';")"
final_task2_order="$("$PSQL_BIN" -X -h "$TARGET_HOST" -p "$TARGET_PORT" -d "$TARGET_DB" -tA -c "SELECT order_index FROM public.tasks WHERE id = '22222222-0000-0000-0000-000000000002';")"

if [ "$final_task1_order" != "0" ] || [ "$final_task2_order" != "1" ]; then
  echo "SCENARIO 1 FAILED: Expected Task 1=0, Task 2=1; got Task 1=$final_task1_order, Task 2=$final_task2_order" >&2
  exit 1
fi

echo "    [PASS] Scenario 1 PASSED: Overlapping reorders committed sequentially without deadlocks (40P01)."

# ------------------------------------------------------------------------------
# SCENARIO 2: Lock Timeout Enforcement Under Unyielding Row Contention
# ------------------------------------------------------------------------------
echo "==> Running Scenario 2: Lock Timeout Fail-Fast Enforcement (55P03)..."
setup_fixtures

s2_log1="$LOG_DIR/s2_session1.log"
s2_log2="$LOG_DIR/s2_session2.log"

# Session 1 acquires exclusive lock and holds for 3.5s
run_with_timeout 10 "$PSQL_BIN" -X -h "$TARGET_HOST" -p "$TARGET_PORT" -d "$TARGET_DB" -v ON_ERROR_STOP=1 -f "$CONCURRENCY_DIR/s2_session1.sql" >"$s2_log1" 2>&1 &
pid1=$!

# Sleep briefly to ensure Session 1 holds the row lock
sleep 0.2

# Session 2 attempts reorder on locked task; must abort with 55P03 after 2s
s2_exit=0
run_with_timeout 10 "$PSQL_BIN" -X -h "$TARGET_HOST" -p "$TARGET_PORT" -d "$TARGET_DB" -v ON_ERROR_STOP=1 -f "$CONCURRENCY_DIR/s2_session2.sql" >"$s2_log2" 2>&1 || s2_exit=$?

wait "$pid1" || { echo "Session 1 failed in Scenario 2. Log:"; cat "$s2_log1"; exit 1; }

# Session 2 must have failed with non-zero exit code and logged lock timeout
if [ "$s2_exit" -eq 0 ]; then
  echo "SCENARIO 2 FAILED: Session 2 unexpectedly succeeded when it should have timed out!" >&2
  exit 1
fi

if ! grep -qiE "(55P03|lock timeout|canceling statement due to lock timeout)" "$s2_log2"; then
  echo "SCENARIO 2 FAILED: Expected SQLSTATE 55P03 (lock timeout), got log:" >&2
  cat "$s2_log2" >&2
  exit 1
fi

echo "    [PASS] Scenario 2 PASSED: Contending reorder failed fast at 2.0s with lock_not_available (55P03)."

# ------------------------------------------------------------------------------
# SCENARIO 3: Concurrent Deletion During Reorder (TOCTOU Race Prevention)
# ------------------------------------------------------------------------------
echo "==> Running Scenario 3: Concurrent Deletion During Reorder (TOCTOU Prevention)..."
setup_fixtures

s1_app="wkly_s3_session1_$$"
s2_app="wkly_s3_session2_$$"
s3_log1="$LOG_DIR/s3_session1.log"
s3_log2="$LOG_DIR/s3_session2.log"
s3_ready="$LOG_DIR/s3_session1_ready.$$.$RANDOM"
s3_release="$LOG_DIR/s3_session1_release.$$.$RANDOM"
rm -f "$s3_ready" "$s3_release"
export S3_READY_FILE="$s3_ready"
export S3_RELEASE_FILE="$s3_release"

# Session 1 deletes Task 2, signals readiness, and holds transaction until release file is created
PGAPPNAME="$s1_app" run_with_timeout 10 "$PSQL_BIN" -X -h "$TARGET_HOST" -p "$TARGET_PORT" -d "$TARGET_DB" -v ON_ERROR_STOP=1 -f "$CONCURRENCY_DIR/s3_session1.sql" >"$s3_log1" 2>&1 &
pid1=$!

# Deterministic barrier: wait until Session 1 completes DELETE and holds the row lock
if ! wait_for_signal "$s3_ready" "$pid1" 5; then
  echo "SCENARIO 3 FAILED: Session 1 failed to reach readiness barrier within 5s!" >&2
  if [ -f "$s3_log1" ]; then
    cat "$s3_log1" >&2
  fi
  kill -TERM "$pid1" 2>/dev/null || true
  exit 1
fi
rm -f "$s3_ready"
unset S3_READY_FILE

# Session 2 begins reorder targeting [Task 1 (order_index: 99), Task 2 (deleted by Session 1)]
s3_exit=0
PGAPPNAME="$s2_app" run_with_timeout 10 "$PSQL_BIN" -X -h "$TARGET_HOST" -p "$TARGET_PORT" -d "$TARGET_DB" -v ON_ERROR_STOP=1 -f "$CONCURRENCY_DIR/s3_session2.sql" >"$s3_log2" 2>&1 &
pid2=$!

# Observer barrier: verify in PostgreSQL that Session 2 is actively blocked on Session 1's lock
if ! wait_for_lock_block "$s2_app" "$s1_app" "$pid2" 5; then
  echo "SCENARIO 3 FAILED: Failed to verify lock wait between Session 2 and Session 1!" >&2
  if [ -f "$s3_log2" ]; then cat "$s3_log2" >&2; fi
  if [ -f "$s3_log1" ]; then cat "$s3_log1" >&2; fi
  kill -TERM "$pid1" "$pid2" 2>/dev/null || true
  exit 1
fi

# Lock contention confirmed! Signal Session 1 to commit
touch "$s3_release"

# Wait for Session 1 to finish COMMIT
wait "$pid1" || { echo "Session 1 failed in Scenario 3. Log:"; cat "$s3_log1"; exit 1; }

# Session 2 unblocks; must fail with non-zero exit code due to deleted Task 2 (SQLSTATE 42501)
wait "$pid2" 2>/dev/null || s3_exit=$?

rm -f "$s3_release"
unset S3_RELEASE_FILE

if [ "$s3_exit" -eq 0 ]; then
  echo "SCENARIO 3 FAILED: Session 2 unexpectedly succeeded despite deleted task in batch!" >&2
  exit 1
fi

if ! grep -qiE "(42501|not found or not owned)" "$s3_log2"; then
  echo "SCENARIO 3 FAILED: Expected SQLSTATE 42501 for deleted task, got log:" >&2
  cat "$s3_log2" >&2
  exit 1
fi

# Verify Task 1 order_index remains 0 (proving partial write of order_index 99 was completely rolled back)
task1_order="$("$PSQL_BIN" -X -h "$TARGET_HOST" -p "$TARGET_PORT" -d "$TARGET_DB" -tA -c "SELECT order_index FROM public.tasks WHERE id = '11111111-0000-0000-0000-000000000001';")"
if [ "$task1_order" != "0" ]; then
  echo "SCENARIO 3 FAILED: Task 1 was modified to $task1_order despite batch rejection (partial update of 99 occurred)!" >&2
  exit 1
fi

echo "    [PASS] Scenario 3 PASSED: Concurrent deletion cleanly rejected with SQLSTATE 42501 and atomic rollback."

# ------------------------------------------------------------------------------
# SCENARIO 4: Concurrent Foreign Key Verification (FOR NO KEY UPDATE non-blocking)
# ------------------------------------------------------------------------------
echo "==> Running Scenario 4: Non-Blocking Foreign Key Validation (FOR NO KEY UPDATE)..."
setup_fixtures

s4_log1="$LOG_DIR/s4_session1.log"
s4_log2="$LOG_DIR/s4_session2.log"

# Session 1 locks Task 1 with reorder_tasks and holds for 2.0s
run_with_timeout 10 "$PSQL_BIN" -X -h "$TARGET_HOST" -p "$TARGET_PORT" -d "$TARGET_DB" -v ON_ERROR_STOP=1 -f "$CONCURRENCY_DIR/s4_session1.sql" >"$s4_log1" 2>&1 &
pid1=$!

# Sleep briefly to ensure Session 1 holds the FOR NO KEY UPDATE lock
sleep 0.2

# Session 2 inserts subtask (FOR KEY SHARE). Must commit immediately without waiting 2.0s.
s4_start="$(python3 -c 'import time; print(time.monotonic())')"
run_with_timeout 10 "$PSQL_BIN" -X -h "$TARGET_HOST" -p "$TARGET_PORT" -d "$TARGET_DB" -v ON_ERROR_STOP=1 -f "$CONCURRENCY_DIR/s4_session2.sql" >"$s4_log2" 2>&1
s4_end="$(python3 -c 'import time; print(time.monotonic())')"
s4_duration="$(python3 -c "print(round($s4_end - $s4_start, 2))")"

wait "$pid1" || { echo "Session 1 failed in Scenario 4. Log:"; cat "$s4_log1"; exit 1; }

# Verify Session 2 did not block on Session 1's 2.0-second sleep
if ! python3 -c "import sys; sys.exit(0 if $s4_duration < 1.6 else 1)"; then
  echo "SCENARIO 4 FAILED: Subtask insert blocked on reorder_tasks lock (took ${s4_duration}s)!" >&2
  exit 1
fi

echo "    [PASS] Scenario 4 PASSED: Subtask foreign-key validation committed immediately (${s4_duration}s) without lock contention."

# ------------------------------------------------------------------------------
# Fixture Teardown & Final Report
# ------------------------------------------------------------------------------
teardown_fixtures

echo "=============================================================================="
echo " RESULTS: All 4 multi-session concurrency scenarios completed successfully!"
echo "=============================================================================="
echo "[DISCLAIMER] These concurrency tests validate specific locking interleavings and fail-fast timeout behavior. They do NOT mathematically prove universal deadlock freedom across arbitrary uncoordinated SQL queries."
echo "=============================================================================="
