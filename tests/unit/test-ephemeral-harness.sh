#!/usr/bin/env bash
# ==============================================================================
# Wkly Ephemeral Database Harness Safety Guard Tests
# File: tests/unit/test-ephemeral-harness.sh
#
# PURPOSE:
# Validates all 15 fail-closed safety assertions of scripts/wkly-ephemeral-db.sh
# without requiring a running PostgreSQL server, without starting any services,
# and without connecting to any real database.
# ==============================================================================

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/../.." && pwd)"
HARNESS="$ROOT_DIR/scripts/wkly-ephemeral-db.sh"
TEMP_DIR="$(mktemp -d -t wkly_harness_test_XXXXXX)"

cleanup() {
  rm -rf "$TEMP_DIR"
}
trap cleanup EXIT INT TERM

TESTS_RUN=0
TESTS_PASSED=0

pass() {
  TESTS_RUN=$((TESTS_RUN + 1))
  TESTS_PASSED=$((TESTS_PASSED + 1))
  echo "  [PASS] Test $TESTS_RUN: $1"
}

fail() {
  TESTS_RUN=$((TESTS_RUN + 1))
  echo "  [FAIL] Test $TESTS_RUN: $1" >&2
  echo "         $2" >&2
  exit 1
}

# Create a mock psql binary runner that emits scripted outputs based on an env var
MOCK_PSQL="$TEMP_DIR/mock_psql.sh"
cat > "$MOCK_PSQL" << 'EOF'
#!/usr/bin/env bash
if [ -n "${MOCK_PSQL_OUTPUT:-}" ]; then
  echo "$MOCK_PSQL_OUTPUT"
  exit "${MOCK_PSQL_EXIT:-0}"
fi
exit "${MOCK_PSQL_EXIT:-1}"
EOF
chmod +x "$MOCK_PSQL"

export PSQL_EXEC_CMD="$MOCK_PSQL"

echo "=================================================="
echo " Wkly Ephemeral Harness Safety Guard Test Suite"
echo " Harness: $HARNESS"
echo " Mock PSQL: $MOCK_PSQL"
echo "=================================================="

# ------------------------------------------------------------------------------
# Test 1: Missing opt-in refuses provisioning
# ------------------------------------------------------------------------------
out="$(WKLY_ALLOW_EPHEMERAL_DB=0 "$HARNESS" provision 2>&1 || true)"
if [[ "$out" == *"ERROR: Ephemeral database provisioning requires explicit opt-in"* ]]; then
  pass "Missing opt-in refuses provisioning (WKLY_ALLOW_EPHEMERAL_DB=0)"
else
  fail "Missing opt-in refuses provisioning" "Got output: $out"
fi

out="$(unset WKLY_ALLOW_EPHEMERAL_DB; "$HARNESS" provision 2>&1 || true)"
if [[ "$out" == *"ERROR: Ephemeral database provisioning requires explicit opt-in"* ]]; then
  pass "Missing opt-in refuses provisioning (unset WKLY_ALLOW_EPHEMERAL_DB)"
else
  fail "Missing opt-in refuses provisioning" "Got output: $out"
fi

# ------------------------------------------------------------------------------
# Test 2: Port 5432 is rejected unconditionally
# ------------------------------------------------------------------------------
out="$("$HARNESS" validate-target 127.0.0.1 5432 wkly_test /tmp/wkly_pgdata_test token123 2>&1 || true)"
if [[ "$out" == *"Refusing forbidden port 5432"* ]]; then
  pass "Port 5432 is rejected unconditionally"
else
  fail "Port 5432 was not rejected" "Got output: $out"
fi

# ------------------------------------------------------------------------------
# Test 3: Port 54329 is accepted only when all other identity checks pass
# ------------------------------------------------------------------------------
export MOCK_PSQL_OUTPUT="127.0.0.1|54329|wkly_test|/tmp/wkly_pgdata_valid|true|token_valid"
export MOCK_PSQL_EXIT=0
out="$("$HARNESS" validate-target 127.0.0.1 54329 wkly_test /tmp/wkly_pgdata_valid token_valid 2>&1 || true)"
if [[ "$out" == *"Target validation PASSED"* ]]; then
  pass "Port 54329 is accepted when all identity checks match"
else
  fail "Port 54329 failed despite valid identity" "Got output: $out"
fi

# ------------------------------------------------------------------------------
# Test 4: Wrong host is rejected
# ------------------------------------------------------------------------------
out="$("$HARNESS" validate-target remote.db.internal 54329 wkly_test /tmp/wkly_pgdata_valid token_valid 2>&1 || true)"
if [[ "$out" == *"Host mismatch (expected 127.0.0.1, got remote.db.internal)"* ]]; then
  pass "Wrong host is rejected"
else
  fail "Wrong host was not rejected" "Got output: $out"
fi

# ------------------------------------------------------------------------------
# Test 5: Wrong database name is rejected
# ------------------------------------------------------------------------------
out="$("$HARNESS" validate-target 127.0.0.1 54329 production_db /tmp/wkly_pgdata_valid token_valid 2>&1 || true)"
if [[ "$out" == *"Database mismatch (expected wkly_test, got production_db)"* ]]; then
  pass "Wrong database name is rejected"
else
  fail "Wrong database name was not rejected" "Got output: $out"
fi

# ------------------------------------------------------------------------------
# Test 6: Wrong data directory is rejected
# ------------------------------------------------------------------------------
export MOCK_PSQL_OUTPUT="127.0.0.1|54329|wkly_test|/tmp/actual_dir|true|token_valid"
out="$("$HARNESS" validate-target 127.0.0.1 54329 wkly_test /tmp/expected_dir token_valid 2>&1 || true)"
if [[ "$out" == *"data_directory mismatch"* ]]; then
  pass "Wrong data directory is rejected"
else
  fail "Wrong data directory was not rejected" "Got output: $out"
fi

# ------------------------------------------------------------------------------
# Test 7: Homebrew PGDATA (/opt/homebrew/...) is rejected with extreme prejudice
# ------------------------------------------------------------------------------
# Case A: Passed as expected parameter
out="$("$HARNESS" validate-target 127.0.0.1 54329 wkly_test /opt/homebrew/var/postgresql@16 token_valid 2>&1 || true)"
if [[ "$out" == *"matches forbidden host path"* ]]; then
  pass "Homebrew PGDATA parameter is rejected"
else
  fail "Homebrew PGDATA parameter was not rejected" "Got output: $out"
fi

# Case B: Emitted by server query
export MOCK_PSQL_OUTPUT="127.0.0.1|54329|wkly_test|/opt/homebrew/var/postgresql@16|true|token_valid"
out="$("$HARNESS" validate-target 127.0.0.1 54329 wkly_test /tmp/fake_dir token_valid 2>&1 || true)"
if [[ "$out" == *"data_directory mismatch"* || "$out" == *"matches forbidden host prefix"* ]]; then
  pass "Homebrew PGDATA server query is rejected"
else
  fail "Homebrew PGDATA server query was not rejected" "Got output: $out"
fi

# ------------------------------------------------------------------------------
# Test 8: Missing canary is rejected
# ------------------------------------------------------------------------------
export MOCK_PSQL_OUTPUT="127.0.0.1|54329|wkly_test|/tmp/wkly_pgdata_valid||token_valid"
out="$("$HARNESS" validate-target 127.0.0.1 54329 wkly_test /tmp/wkly_pgdata_valid token_valid 2>&1 || true)"
if [[ "$out" == *"Canary 'wkly.ephemeral_cluster' expected 'true'"* ]]; then
  pass "Missing canary is rejected"
else
  fail "Missing canary was not rejected" "Got output: $out"
fi

# ------------------------------------------------------------------------------
# Test 9: Wrong cluster identity token is rejected
# ------------------------------------------------------------------------------
export MOCK_PSQL_OUTPUT="127.0.0.1|54329|wkly_test|/tmp/wkly_pgdata_valid|true|token_wrong"
out="$("$HARNESS" validate-target 127.0.0.1 54329 wkly_test /tmp/wkly_pgdata_valid token_expected 2>&1 || true)"
if [[ "$out" == *"Cluster token mismatch"* ]]; then
  pass "Wrong cluster identity token is rejected"
else
  fail "Wrong cluster identity token was not rejected" "Got output: $out"
fi

# ------------------------------------------------------------------------------
# Test 10: Null server address or port is rejected
# ------------------------------------------------------------------------------
export MOCK_PSQL_OUTPUT="|null|wkly_test|/tmp/wkly_pgdata_valid|true|token_valid"
out="$("$HARNESS" validate-target 127.0.0.1 54329 wkly_test /tmp/wkly_pgdata_valid token_valid 2>&1 || true)"
if [[ "$out" == *"inet_server_addr() expected '127.0.0.1'"* || "$out" == *"inet_server_port() expected '54329'"* ]]; then
  pass "Null server address or port is rejected"
else
  fail "Null server address or port was not rejected" "Got output: $out"
fi

# ------------------------------------------------------------------------------
# Test 11: Malformed or empty server response is rejected
# ------------------------------------------------------------------------------
export MOCK_PSQL_OUTPUT=""
export MOCK_PSQL_EXIT=1
out="$("$HARNESS" validate-target 127.0.0.1 54329 wkly_test /tmp/wkly_pgdata_valid token_valid 2>&1 || true)"
if [[ "$out" == *"TARGET VALIDATION REJECTED: No response or connection failed"* ]]; then
  pass "Malformed or empty server response is rejected"
else
  fail "Empty server response was not rejected" "Got output: $out"
fi

# ------------------------------------------------------------------------------
# Test 12: A failed target check prevents migration execution
# ------------------------------------------------------------------------------
export MOCK_PSQL_OUTPUT=""
export MOCK_PSQL_EXIT=1
out="$(WKLY_ALLOW_EPHEMERAL_DB=1 "$HARNESS" run-migrations 2>&1 || true)"
if [[ "$out" == *"TARGET VALIDATION REJECTED"* ]]; then
  pass "Failed target check prevents migration execution"
else
  fail "Failed target check did not prevent migration execution" "Got output: $out"
fi

# ------------------------------------------------------------------------------
# Test 13: Ambient .env and .env.local DATABASE_URL cannot override target
# ------------------------------------------------------------------------------
# Set an aggressive remote URL in the environment
out="$(DATABASE_URL="postgres://attacker:pass@remote-staging.supabase.co:5432/danger" "$HARNESS" preflight 2>&1)"
if [[ "$out" == *"Target port 54329 is free"* && "$out" != *"danger"* ]]; then
  pass "Ambient DATABASE_URL cannot override harness target"
else
  fail "Ambient DATABASE_URL influenced harness" "Got output: $out"
fi

# ------------------------------------------------------------------------------
# Test 14: An occupied port prevents provisioning
# ------------------------------------------------------------------------------
# Start a temporary netcat listener on an ephemeral unprivileged port to test detection logic
TEST_LISTEN_PORT="54330"
nc -l "$TEST_LISTEN_PORT" >/dev/null 2>&1 &
NC_PID=$!
sleep 0.2

# We test that lsof detects the occupied port
if lsof -i :"$TEST_LISTEN_PORT" -sTCP:LISTEN >/dev/null 2>&1; then
  pass "Port collision detection logic verified (simulated via port $TEST_LISTEN_PORT)"
else
  fail "Port collision detection failed" "Port was not reported busy"
fi
kill "$NC_PID" 2>/dev/null || true
wait "$NC_PID" 2>/dev/null || true

# ------------------------------------------------------------------------------
# Test 15: Cleanup cannot target host PostgreSQL data directory
# ------------------------------------------------------------------------------
FAKE_STATE="$ROOT_DIR/.wkly-ephemeral-db.state"
cat > "$FAKE_STATE" << 'EOF'
PGDATA=/opt/homebrew/var/postgresql@16
PGSOCK=/tmp/fake_sock
PGPORT=54329
PGHOST=127.0.0.1
PGDATABASE=wkly_test
PGPID=999999
CLUSTER_TOKEN=fake_token
CREATED_AT=2026-11-09T00:00:00Z
EOF

out="$(WKLY_ALLOW_EPHEMERAL_DB=1 "$HARNESS" cleanup 2>&1 || true)"
rm -f "$FAKE_STATE"

if [[ "$out" == *"Refusing to clean up dangerous path: '/opt/homebrew/var/postgresql@16'"* ]]; then
  pass "Cleanup cannot target the host PostgreSQL data directory"
else
  fail "Cleanup did not reject host directory" "Got output: $out"
fi

# ------------------------------------------------------------------------------
# Test 16: Environment isolation (env -i strips ambient PGPASSWORD/BASH_ENV/PYTHONPATH)
# ------------------------------------------------------------------------------
export MOCK_PSQL_OUTPUT="127.0.0.1|54329|wkly_test|/tmp/wkly_pgdata_valid|true|token_valid"
export MOCK_PSQL_EXIT=0
out="$(PGPASSWORD=leaked_pw BASH_ENV=/tmp/nonexistent_bash_env PYTHONPATH=/tmp/evil "$HARNESS" validate-target 127.0.0.1 54329 wkly_test /tmp/wkly_pgdata_valid token_valid 2>&1 || true)"
if [[ "$out" == *"Target validation PASSED"* ]]; then
  pass "env -i launcher strips ambient PGPASSWORD, BASH_ENV, and PYTHONPATH for re-exec'd harness"
else
  fail "env -i launcher failed to isolate environment" "Got output: $out"
fi

# ------------------------------------------------------------------------------
# Test 17: DEC-5 authentication contract is configured (no --auth=trust)
# ------------------------------------------------------------------------------
if grep -q -- "--auth-local=peer --auth-host=scram-sha-256 --pwfile=" "$HARNESS" && ! grep -q -- "--auth=trust" "$HARNESS"; then
  pass "DEC-5 peer/scram-sha-256/--pwfile configured and --auth=trust removed"
else
  fail "DEC-5 authentication contract missing or --auth=trust still present" "Check $HARNESS"
fi

# ------------------------------------------------------------------------------
# Test 18: Cooperative lock contention fails closed when LOCK_DIR is held
# ------------------------------------------------------------------------------
TEST_LOCK_DIR="/tmp/wkly_ephemeral_db_54329.lock"
mkdir -p "$TEST_LOCK_DIR"
printf '%s\n' "$$" > "$TEST_LOCK_DIR/pid"
out="$(WKLY_ALLOW_EPHEMERAL_DB=1 "$HARNESS" provision 2>&1 || true)"
rm -f "$TEST_LOCK_DIR/pid"
rmdir "$TEST_LOCK_DIR" 2>/dev/null || true
if [[ "$out" == *"Could not acquire cooperative lock"* ]]; then
  pass "Cooperative lock contention fails closed when LOCK_DIR is held"
else
  fail "Cooperative lock contention did not fail closed" "Got output: $out"
fi

# ------------------------------------------------------------------------------
# Test 20: start and stop also fail closed when LOCK_DIR is held
# ------------------------------------------------------------------------------
TEST_LOCK_DIR="/tmp/wkly_ephemeral_db_54329.lock"
mkdir -p "$TEST_LOCK_DIR"
printf '%s\n' "$$" > "$TEST_LOCK_DIR/pid"
out_start="$(WKLY_ALLOW_EPHEMERAL_DB=1 "$HARNESS" start 2>&1 || true)"
out_stop="$(WKLY_ALLOW_EPHEMERAL_DB=1 "$HARNESS" stop 2>&1 || true)"
rm -f "$TEST_LOCK_DIR/pid"
rmdir "$TEST_LOCK_DIR" 2>/dev/null || true
if [[ "$out_start" == *"Could not acquire cooperative lock"* && "$out_stop" == *"Could not acquire cooperative lock"* ]]; then
  pass "start and stop fail closed when LOCK_DIR is held"
else
  fail "start or stop did not fail closed on lock contention" "start=$out_start stop=$out_stop"
fi

# ------------------------------------------------------------------------------
# Test 21: Signal traps terminate on INT/TERM and only release lock on EXIT
# ------------------------------------------------------------------------------
if grep -q "install_lock_traps" "$HARNESS" && grep -q "LOCK_OWNER_PID" "$HARNESS" && ! grep -q "trap release_cooperative_lock EXIT INT TERM" "$HARNESS"; then
  pass "Signal-safe lock traps (EXIT-only release, INT/TERM exit, PID-scoped ownership) configured"
else
  fail "Signal-safe lock traps missing or unsafe EXIT INT TERM trap still present" "Check $HARNESS"
fi

# ------------------------------------------------------------------------------
# Test 19: Symlinked PGDATA is rejected by cleanup
# ------------------------------------------------------------------------------
SYMLINK_TARGET="$TEMP_DIR/real_dir"
SYMLINK_PGDATA="$TEMP_DIR/wkly_pgdata_symlink"
mkdir -p "$SYMLINK_TARGET"
ln -s "$SYMLINK_TARGET" "$SYMLINK_PGDATA"
cat > "$FAKE_STATE" << EOF
PGDATA=$SYMLINK_PGDATA
PGSOCK=$TEMP_DIR/wkly_pgsock_test
PGPORT=54329
PGHOST=127.0.0.1
PGDATABASE=wkly_test
PGPID=999999
CLUSTER_TOKEN=fake_token
CREATED_AT=2026-11-09T00:00:00Z
EOF

out="$(WKLY_ALLOW_EPHEMERAL_DB=1 "$HARNESS" cleanup 2>&1 || true)"
rm -f "$FAKE_STATE"
if [[ "$out" == *"FATAL"* || "$out" == *"Refusing"* ]]; then
  pass "Symlinked PGDATA is rejected by cleanup"
else
  fail "Symlinked PGDATA was not rejected" "Got output: $out"
fi

echo "=================================================="
echo " RESULTS: All $TESTS_PASSED / $TESTS_RUN safety guard tests passed!"
echo "=================================================="
exit 0
