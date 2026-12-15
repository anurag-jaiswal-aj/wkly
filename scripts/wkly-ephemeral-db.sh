#!/usr/bin/env bash
# ==============================================================================
# Wkly Ephemeral PostgreSQL Validation Harness
# File: scripts/wkly-ephemeral-db.sh
#
# PURPOSE:
# Manages an isolated, disposable PostgreSQL 16 cluster for hermetic migration
# and SQL regression testing. Ensures complete physical and logical isolation
# from the host PostgreSQL instance running on port 5432.
#
# MANDATORY SECURITY CONSTRAINTS:
# 1. Explicit Opt-In: Provisioning requires WKLY_ALLOW_EPHEMERAL_DB=1.
# 2. Dedicated Port: High port 54329 strictly bound to 127.0.0.1. Port 5432 is FORBIDDEN.
# 3. Dedicated Storage: Ephemeral mktemp data and socket directories in /tmp.
# 4. Target Validation: Multi-factor validation (TCP port, host, PGDATA, canary,
#    cluster token, db name) before any operation.
# 5. Zero Environmental Leakage: Never reads or inherits DATABASE_URL from
#    .env, .env.local, or remote shell environments.
# ==============================================================================

set -euo pipefail

# ------------------------------------------------------------------------------
# Clean External env -i Launcher
# Re-executes the script in a sanitized environment before any ambient libpq,
# Python, dynamic-linker, or Bash startup hooks (BASH_ENV) can take effect.
# ------------------------------------------------------------------------------
if [ "${WKLY_CLEAN_ENV:-0}" != "1" ]; then
  _clean_env=(
    "PATH=/opt/homebrew/opt/postgresql@16/bin:/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin"
    "LC_ALL=C"
    "LANG=C"
    "TZ=UTC"
    "HOME=/var/empty"
    "WKLY_CLEAN_ENV=1"
  )
  if [ -n "${TMPDIR:-}" ]; then
    case "$TMPDIR" in
      /tmp/*|/var/folders/*|/private/tmp/*|/private/var/folders/*)
        _clean_env+=("TMPDIR=$TMPDIR")
        ;;
    esac
  fi
  if [ -n "${WKLY_ALLOW_EPHEMERAL_DB:-}" ]; then
    _clean_env+=("WKLY_ALLOW_EPHEMERAL_DB=$WKLY_ALLOW_EPHEMERAL_DB")
  fi
  if [ -n "${PSQL_EXEC_CMD:-}" ]; then
    _clean_env+=("PSQL_EXEC_CMD=$PSQL_EXEC_CMD")
  fi
  if [ -n "${MOCK_PSQL_OUTPUT:-}" ]; then
    _clean_env+=("MOCK_PSQL_OUTPUT=$MOCK_PSQL_OUTPUT")
  fi
  if [ -n "${MOCK_PSQL_EXIT:-}" ]; then
    _clean_env+=("MOCK_PSQL_EXIT=$MOCK_PSQL_EXIT")
  fi
  exec /usr/bin/env -i "${_clean_env[@]}" /bin/bash "$0" "$@"
fi

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
STATE_FILE="$ROOT_DIR/.wkly-ephemeral-db.state"
MIGRATIONS_DIR="$ROOT_DIR/supabase/migrations"
BOOTSTRAP_FILE="$ROOT_DIR/supabase/tests/bootstrap_compatibility.sql"

# Fixed architectural constants
TARGET_HOST="127.0.0.1"
TARGET_PORT="54329"
TARGET_DB="wkly_test"
FORBIDDEN_PORT="5432"
FORBIDDEN_DATADIR_PREFIX="/opt/homebrew"

# Defensive unset of all libpq, Python, dynamic linker, and shell startup vars
unset PGPORT PGHOST PGHOSTADDR PGDATABASE PGUSER PGPASSWORD PGPASSFILE PGSERVICE PGSERVICEFILE PGREALM PGOPTIONS PGAPPNAME PGSSLMODE PGREQUIRESSL PGSSLCOMPRESSION PGSSLCERT PGSSLKEY PGSSLROOTCERT PGSSLCRL PGREQUIREPEER PGKRBSRVNAME PGGSSLIB PGCONNECT_TIMEOUT PGCLIENTENCODING PGDATESTYLE PGTZ PGGEQO PGSYSCONFDIR PGLOCALEDIR PGDATA PG_COLOR DATABASE_URL PSQLRC PSQL_HISTORY PSQL_PAGER PAGER BASH_ENV ENV CDPATH GLOBIGNORE PYTHONPATH PYTHONHOME PYTHONSTARTUP PYTHONUSERBASE PYTHONNOUSERSITE DYLD_LIBRARY_PATH DYLD_FALLBACK_LIBRARY_PATH DYLD_INSERT_LIBRARIES DYLD_FRAMEWORK_PATH DYLD_FALLBACK_FRAMEWORK_PATH

# Cooperative lock directory (macOS lacks flock(1) by default; mkdir is atomic)
LOCK_DIR="/tmp/wkly_ephemeral_db_54329.lock"
LOCK_HELD=0
LOCK_OWNER_PID=""
LOCK_OWNER_SUBSHELL=""

acquire_cooperative_lock() {
  if [ "${LOCK_HELD:-0}" -eq 1 ] && [ "${LOCK_OWNER_PID:-}" = "$$" ] && [ "${LOCK_OWNER_SUBSHELL:-}" = "${BASH_SUBSHELL:-0}" ]; then
    return 0
  fi
  local attempts=0
  while ! mkdir "$LOCK_DIR" 2>/dev/null; do
    attempts=$((attempts + 1))
    if [ "$attempts" -ge 50 ]; then
      echo "[wkly-db] FATAL: Could not acquire cooperative lock $LOCK_DIR." >&2
      exit 1
    fi
    sleep 0.1
  done
  printf '%s\n' "$$" > "$LOCK_DIR/pid" 2>/dev/null || true
  LOCK_HELD=1
  LOCK_OWNER_PID="$$"
  LOCK_OWNER_SUBSHELL="${BASH_SUBSHELL:-0}"
}

release_cooperative_lock() {
  if [ "${LOCK_HELD:-0}" -eq 1 ] && [ "${LOCK_OWNER_PID:-}" = "$$" ] && [ "${LOCK_OWNER_SUBSHELL:-}" = "${BASH_SUBSHELL:-0}" ]; then
    rm -f "$LOCK_DIR/pid" 2>/dev/null || true
    rmdir "$LOCK_DIR" 2>/dev/null || true
    LOCK_HELD=0
    LOCK_OWNER_PID=""
    LOCK_OWNER_SUBSHELL=""
  fi
}

install_lock_traps() {
  trap release_cooperative_lock EXIT
  trap 'exit 130' INT
  trap 'exit 143' TERM
}

# Pinned Python 3 isolated invocation (fail closed if missing)
PYTHON_BIN="/opt/homebrew/bin/python3"
if [ ! -x "$PYTHON_BIN" ]; then
  PYTHON_BIN="$(command -v python3 || true)"
fi
if [ -z "$PYTHON_BIN" ] || [ ! -x "$PYTHON_BIN" ]; then
  echo "[wkly-db] FATAL: python3 binary not found." >&2
  exit 1
fi

# Multi-layered architectural assertions
if [ "$TARGET_PORT" == "$FORBIDDEN_PORT" ] || [ "$TARGET_PORT" != "54329" ]; then
  echo "[wkly-db] FATAL: Invalid TARGET_PORT configuration ($TARGET_PORT)." >&2
  exit 1
fi

# Path canonicalization helper (resolves symlinks)
canonical_path() {
  local p="$1"
  "$PYTHON_BIN" -I -c "import os,sys; print(os.path.realpath(sys.argv[1]))" "$p" 2>/dev/null || echo "$p"
}

# FD-pinned, O_NOFOLLOW, PG16-allowlist-enforced directory removal
safe_remove_ephemeral_dir() {
  local target_dir="$1"
  local expected_prefix="$2"
  "$PYTHON_BIN" -I - "$target_dir" "$expected_prefix" <<'PYEOF'
import os, re, stat, sys

target = os.path.normpath(sys.argv[1])
prefix = sys.argv[2]
parent = os.path.dirname(target)
base = os.path.basename(target)

if not base.startswith(prefix):
    sys.stderr.write(f"[wkly-db] FATAL: Refusing cleanup of unexpected basename: {base}\n")
    sys.exit(1)

if os.path.islink(target):
    sys.stderr.write(f"[wkly-db] FATAL: Refusing cleanup of symlink: {target}\n")
    sys.exit(1)

PG16_TOP_DIRS = {
    "base", "global", "pg_commit_ts", "pg_dynshmem", "pg_logical",
    "pg_multixact", "pg_notify", "pg_replslot", "pg_serial", "pg_snapshots",
    "pg_stat", "pg_stat_tmp", "pg_subtrans", "pg_tblspc", "pg_twophase",
    "pg_wal", "pg_xact", "pgsql_tmp"
}
PG16_TOP_FILES = {
    "PG_VERSION", "postgresql.conf", "postgresql.auto.conf", "pg_hba.conf",
    "pg_ident.conf", "postmaster.opts", "postmaster.pid", "postgres.log",
    "backup_label", "tablespace_map"
}
REL_FILE_RE = re.compile(r"^(t[0-9]+_)?[0-9]+(_(fsm|vm|init))?(\.[0-9]+)?$")

def _validate_pgdata_entry(rel_parts, is_dir, st_mode):
    depth = len(rel_parts)
    name = rel_parts[-1]
    if depth == 1:
        if is_dir:
            return name in PG16_TOP_DIRS
        return stat.S_ISREG(st_mode) and name in PG16_TOP_FILES
    top = rel_parts[0]
    if top == "pg_tblspc":
        return False
    if top == "pg_wal" and depth == 2 and name == "summaries":
        return False
    if top == "pgsql_tmp":
        return (not is_dir) and stat.S_ISREG(st_mode) and name.endswith(".fileset")
    if top == "base":
        if depth == 2:
            return is_dir and (name.isdigit() or name == "pgsql_tmp")
        if rel_parts[1] == "pgsql_tmp":
            return (not is_dir) and stat.S_ISREG(st_mode) and name.endswith(".fileset")
        if depth == 3 and not is_dir and stat.S_ISREG(st_mode):
            return (name in {"PG_VERSION", "pg_filenode.map", "pg_filenode.map.tmp"}
                    or name.startswith("pg_internal.init")
                    or bool(REL_FILE_RE.match(name)))
        return False
    if is_dir:
        return top in PG16_TOP_DIRS
    return stat.S_ISREG(st_mode)

def _validate_pgsock_entry(rel_parts, is_dir, st_mode):
    if len(rel_parts) != 1 or is_dir:
        return False
    name = rel_parts[0]
    if stat.S_ISSOCK(st_mode) and name.startswith(".s.PGSQL."):
        return True
    if stat.S_ISREG(st_mode) and name.startswith(".s.PGSQL.") and name.endswith(".lock"):
        return True
    return False

flags = os.O_RDONLY | os.O_DIRECTORY | getattr(os, "O_NOFOLLOW", 0)
try:
    parent_fd = os.open(parent, flags)
except OSError as e:
    sys.stderr.write(f"[wkly-db] FATAL: Cannot open parent {parent} with O_NOFOLLOW: {e}\n")
    sys.exit(1)

try:
    root_fd = os.open(base, flags, dir_fd=parent_fd)
except OSError as e:
    os.close(parent_fd)
    sys.stderr.write(f"[wkly-db] FATAL: Cannot open {target} with O_NOFOLLOW: {e}\n")
    sys.exit(1)

try:
    st = os.fstat(root_fd)
    if st.st_uid != os.geteuid():
        sys.stderr.write(f"[wkly-db] FATAL: Ownership mismatch on {target}\n")
        sys.exit(1)

    def _walk_and_unlink(dir_fd, rel_parts):
        with os.scandir(dir_fd) as it:
            for entry in it:
                if entry.is_symlink():
                    raise RuntimeError(f"Unexpected symlink in ephemeral dir: {entry.name}")
                est = entry.stat(follow_symlinks=False)
                is_dir = stat.S_ISDIR(est.st_mode)
                parts = rel_parts + [entry.name]
                if prefix == "wkly_pgdata_":
                    ok = _validate_pgdata_entry(parts, is_dir, est.st_mode)
                else:
                    ok = _validate_pgsock_entry(parts, is_dir, est.st_mode)
                if not ok:
                    raise RuntimeError(f"Unexpected entry rejected by PG16 allowlist: {'/'.join(parts)}")
                if is_dir:
                    sub_fd = os.open(entry.name, flags, dir_fd=dir_fd)
                    try:
                        _walk_and_unlink(sub_fd, parts)
                    finally:
                        os.close(sub_fd)
                    os.rmdir(entry.name, dir_fd=dir_fd)
                else:
                    os.unlink(entry.name, dir_fd=dir_fd)

    _walk_and_unlink(root_fd, [])
finally:
    os.close(root_fd)

os.rmdir(base, dir_fd=parent_fd)
os.close(parent_fd)
PYEOF
}

# Load and validate isolated PGPASSFILE from STATE_FILE
load_pgpassfile_from_state() {
  if [ ! -f "$STATE_FILE" ]; then
    return 0
  fi
  local pgpass
  pgpass="$(grep '^PGPASSFILE=' "$STATE_FILE" 2>/dev/null | head -n 1 | cut -d= -f2- || true)"
  if [ -z "$pgpass" ]; then
    return 0
  fi
  if [ -L "$pgpass" ] || [ ! -f "$pgpass" ]; then
    fatal "Invalid PGPASSFILE in state file (missing or symlink): $pgpass"
  fi
  if ! "$PYTHON_BIN" -I -c "import os,stat,sys; st=os.stat(sys.argv[1]); sys.exit(0 if st.st_uid==os.geteuid() and stat.S_IMODE(st.st_mode)==0o600 else 1)" "$pgpass" 2>/dev/null; then
    fatal "PGPASSFILE has unsafe ownership or permissions (expected 0600 owned by current user): $pgpass"
  fi
  export PGPASSFILE="$pgpass"
}

# Approved temporary directory checker (supports macOS /private/ prefix)
is_approved_temp_dir() {
  local p="$1"
  [[ "$p" == "/tmp/"* || "$p" == "/var/folders/"* || "$p" == "/private/tmp/"* || "$p" == "/private/var/folders/"* ]]
}

# Explicit opt-in authorization check
require_opt_in() {
  local action="${1:-operation}"
  if [ "${WKLY_ALLOW_EPHEMERAL_DB:-0}" != "1" ]; then
    echo "==============================================================================" >&2
    echo " ERROR: Ephemeral database $action requires explicit opt-in!" >&2
    echo "" >&2
    echo " To authorize ephemeral PostgreSQL operations, set:" >&2
    echo "   export WKLY_ALLOW_EPHEMERAL_DB=1" >&2
    echo "==============================================================================" >&2
    exit 1
  fi
}

# PostgreSQL 16 binary resolution
PG_BIN_DIR="/opt/homebrew/opt/postgresql@16/bin"
INITDB_BIN="${PG_BIN_DIR}/initdb"
PG_CTL_BIN="${PG_BIN_DIR}/pg_ctl"
PSQL_BIN="${PG_BIN_DIR}/psql"
CREATEDB_BIN="${PG_BIN_DIR}/createdb"
POSTGRES_BIN="${PG_BIN_DIR}/postgres"

# Fallback resolution if standard Homebrew path is absent
if [ ! -x "$PSQL_BIN" ]; then
  if command -v psql >/dev/null 2>&1; then
    PSQL_BIN="$(command -v psql)"
    PG_CTL_BIN="$(command -v pg_ctl || true)"
    INITDB_BIN="$(command -v initdb || true)"
    CREATEDB_BIN="$(command -v createdb || true)"
    POSTGRES_BIN="$(command -v postgres || true)"
  fi
fi

# ------------------------------------------------------------------------------
# Logging & Error Helpers
# ------------------------------------------------------------------------------
log_info() {
  echo "[wkly-db] INFO: $*"
}

log_warn() {
  echo "[wkly-db] WARN: $*" >&2
}

log_error() {
  echo "[wkly-db] ERROR: $*" >&2
}

fatal() {
  echo "[wkly-db] FATAL: $*" >&2
  exit 1
}

# ------------------------------------------------------------------------------
# Preflight Check
# ------------------------------------------------------------------------------
cmd_preflight() {
  echo "=================================================="
  echo " Wkly Ephemeral Database Preflight Check"
  echo "=================================================="

  local err=0

  # 1. Check binaries
  for bin_name in INITDB_BIN PG_CTL_BIN PSQL_BIN CREATEDB_BIN POSTGRES_BIN; do
    local bin_path="${!bin_name}"
    if [ -z "$bin_path" ] || [ ! -x "$bin_path" ]; then
      log_error "Missing required PostgreSQL binary: $bin_name ($bin_path)"
      err=1
    else
      log_info "Binary verified: $bin_name -> $bin_path"
    fi
  done

  # 2. Check port 54329 availability
  if lsof -i :"$TARGET_PORT" -sTCP:LISTEN >/dev/null 2>&1; then
    log_error "Target port $TARGET_PORT is already in use by another process!"
    lsof -i :"$TARGET_PORT" -sTCP:LISTEN >&2 || true
    err=1
  else
    log_info "Target port $TARGET_PORT is free."
  fi

  # 3. Verify state file status
  if [ -f "$STATE_FILE" ]; then
    log_warn "Existing state file detected at $STATE_FILE."
    log_warn "An ephemeral cluster may already be provisioned or left over."
  else
    log_info "No prior ephemeral cluster state file detected."
  fi

  # 4. Verify required bootstrap and migration files
  if [ ! -f "$BOOTSTRAP_FILE" ]; then
    log_error "Bootstrap compatibility file missing: $BOOTSTRAP_FILE"
    err=1
  else
    log_info "Bootstrap compatibility file present: $BOOTSTRAP_FILE"
  fi

  if [ ! -d "$MIGRATIONS_DIR" ]; then
    log_error "Migrations directory missing: $MIGRATIONS_DIR"
    err=1
  else
    log_info "Migrations directory present: $MIGRATIONS_DIR"
  fi

  if [ $err -ne 0 ]; then
    fatal "Preflight verification failed. Resolve the errors above before continuing."
  fi

  log_info "Preflight verification PASSED."
}

# ------------------------------------------------------------------------------
# Provisioning
# ------------------------------------------------------------------------------
cmd_provision() {
  # 1. Enforce explicit opt-in
  require_opt_in "provisioning"

  # 2. Check existing state
  if [ -f "$STATE_FILE" ]; then
    fatal "A cluster is already provisioned according to $STATE_FILE. Run 'stop' or 'cleanup' first."
  fi

  # 3. Check port 54329 is not occupied
  if lsof -i :"$TARGET_PORT" -sTCP:LISTEN >/dev/null 2>&1; then
    fatal "Cannot provision: target port $TARGET_PORT is already in use!"
  fi

  log_info "Starting ephemeral PostgreSQL cluster provisioning..."

  # 4. Allocate isolated temp directories using mktemp
  local pgdata pgsock
  pgdata="$(mktemp -d -t wkly_pgdata_XXXXXX)"
  pgsock="$(mktemp -d -t wkly_pgsock_XXXXXX)"

  # Ensure strict 0700 permissions
  chmod 0700 "$pgdata" "$pgsock"

  # Trap cleanup on initialization failure
  local init_success=0
  local pwfile=""
  local pgpassfile=""
  cleanup_on_failure() {
    local rc=$?
    if [ "$init_success" -eq 0 ]; then
      log_warn "Provisioning failed before completion. Cleaning up allocated directories..."
      [ -n "${pwfile:-}" ] && rm -f "$pwfile"
      [ -n "${pgpassfile:-}" ] && rm -f "$pgpassfile"
      if [ -n "${pgdata:-}" ] && [ -d "$pgdata" ]; then
        if [[ "$pgdata" != "$FORBIDDEN_DATADIR_PREFIX"* ]] && is_approved_temp_dir "$pgdata"; then
          "$PG_CTL_BIN" -D "$pgdata" -w stop -m immediate >/dev/null 2>&1 || true
          safe_remove_ephemeral_dir "$pgdata" "wkly_pgdata_" || true
        fi
      fi
      if [ -n "${pgsock:-}" ] && [ -d "$pgsock" ]; then
        if [[ "$pgsock" != "$FORBIDDEN_DATADIR_PREFIX"* ]] && is_approved_temp_dir "$pgsock"; then
          safe_remove_ephemeral_dir "$pgsock" "wkly_pgsock_" || true
        fi
      fi
      rm -f "$STATE_FILE"
    fi
    release_cooperative_lock
    return "$rc"
  }
  acquire_cooperative_lock
  trap cleanup_on_failure EXIT
  trap 'exit 130' INT
  trap 'exit 143' TERM

  # 5. Initialize cluster with initdb using DEC-5 (peer local, scram-sha-256 TCP, --pwfile)
  log_info "Initializing database cluster in $pgdata..."
  local init_pw
  init_pw="$("$PYTHON_BIN" -I -c "import secrets; print(secrets.token_urlsafe(24))")"
  pwfile="$(mktemp -t wkly_pwfile_XXXXXX)"
  chmod 0600 "$pwfile"
  printf '%s\n' "$init_pw" > "$pwfile"
  "$INITDB_BIN" -D "$pgdata" --no-locale --encoding=UTF8 --auth-local=peer --auth-host=scram-sha-256 --pwfile="$pwfile" >/dev/null
  rm -f "$pwfile"
  pwfile=""

  # Provision isolated 0600 PGPASSFILE outside PGDATA and PGSOCK
  pgpassfile="$(mktemp -t wkly_pgpass_XXXXXX)"
  chmod 0600 "$pgpassfile"
  printf '%s:%s:*:%s:%s\n' "$TARGET_HOST" "$TARGET_PORT" "${USER:-$(id -un)}" "$init_pw" > "$pgpassfile"
  export PGPASSFILE="$pgpassfile"
  unset init_pw

  # 6. Generate unique cluster identity token
  local cluster_token
  cluster_token="wkly-ephemeral-$(date +%s)-${RANDOM}"

  # 7. Write strictly isolated postgresql.conf overrides
  cat >> "$pgdata/postgresql.conf" <<EOF
# Wkly Ephemeral Cluster Isolation Configuration
port = $TARGET_PORT
listen_addresses = '$TARGET_HOST'
unix_socket_directories = '$pgsock'
max_connections = 50
shared_buffers = 32MB
fsync = off
synchronous_commit = off
wkly.ephemeral_cluster = 'true'
wkly.cluster_token = '$cluster_token'
EOF

  # 8. Start cluster with pg_ctl
  log_info "Starting isolated PostgreSQL on port $TARGET_PORT..."
  local logfile="$pgdata/postgres.log"
  "$PG_CTL_BIN" -D "$pgdata" -l "$logfile" -w start

  # 9. Verify process PID
  local pg_pid
  pg_pid="$(head -n 1 "$pgdata/postmaster.pid" 2>/dev/null || true)"
  if [ -z "$pg_pid" ] || ! kill -0 "$pg_pid" 2>/dev/null; then
    fatal "PostgreSQL process failed to start or write PID."
  fi

  # 10. Create test database
  log_info "Creating target database: $TARGET_DB..."
  "$CREATEDB_BIN" -w -h "$TARGET_HOST" -p "$TARGET_PORT" "$TARGET_DB"

  # 11. Record state file atomically
  local tmp_state="${STATE_FILE}.tmp.$$"
  cat > "$tmp_state" <<EOF
PGDATA=$pgdata
PGSOCK=$pgsock
PGPASSFILE=$pgpassfile
PGPORT=$TARGET_PORT
PGHOST=$TARGET_HOST
PGDATABASE=$TARGET_DB
PGPID=$pg_pid
CLUSTER_TOKEN=$cluster_token
CREATED_AT=$(date -u +"%Y-%m-%dT%H:%M:%SZ")
EOF
  mv "$tmp_state" "$STATE_FILE"

  init_success=1
  trap - EXIT INT TERM
  release_cooperative_lock

  log_info "Ephemeral cluster provisioned successfully."
  log_info "  PID:           $pg_pid"
  log_info "  Port:          $TARGET_PORT"
  log_info "  Host:          $TARGET_HOST"
  log_info "  Database:      $TARGET_DB"
  log_info "  Data Dir:      $pgdata"
  log_info "  Socket Dir:    $pgsock"
  log_info "  Cluster Token: $cluster_token"
}

# ------------------------------------------------------------------------------
# Start Retained Ephemeral Cluster
# ------------------------------------------------------------------------------
cmd_start() {
  # 1. Enforce explicit opt-in
  require_opt_in "startup"
  acquire_cooperative_lock
  install_lock_traps
  load_pgpassfile_from_state

  log_info "Preparing to start retained ephemeral PostgreSQL cluster..."

  # 2. Verify state file exists
  if [ ! -f "$STATE_FILE" ]; then
    fatal "No state file found at $STATE_FILE. Run 'provision' first."
  fi

  # 3. Read cluster metadata from state file
  local pgdata pgsock pgport pghost pgdb cluster_token pgpid
  pgdata="$(grep -E '^PGDATA=' "$STATE_FILE" | head -n 1 | cut -d= -f2- || true)"
  pgsock="$(grep -E '^PGSOCK=' "$STATE_FILE" | head -n 1 | cut -d= -f2- || true)"
  pgport="$(grep -E '^PGPORT=' "$STATE_FILE" | head -n 1 | cut -d= -f2- || true)"
  pghost="$(grep -E '^PGHOST=' "$STATE_FILE" | head -n 1 | cut -d= -f2- || true)"
  pgdb="$(grep -E '^PGDATABASE=' "$STATE_FILE" | head -n 1 | cut -d= -f2- || true)"
  cluster_token="$(grep -E '^CLUSTER_TOKEN=' "$STATE_FILE" | head -n 1 | cut -d= -f2- || true)"
  pgpid="$(grep -E '^PGPID=' "$STATE_FILE" | head -n 1 | cut -d= -f2- || true)"

  if [ -z "$pgdata" ] || [ -z "$cluster_token" ]; then
    fatal "State file $STATE_FILE is corrupted or incomplete."
  fi

  # 4. Canonicalize paths and verify safety
  local canonical_pgdata canonical_pgsock
  canonical_pgdata="$(canonical_path "$pgdata")"
  canonical_pgsock="$(canonical_path "$pgsock")"

  # Reject symlinks if raw != canonical
  if [ -L "$pgdata" ] || [ -L "$pgsock" ]; then
    fatal "SAFETY GUARD TRIGGERED: Symlinked PGDATA or PGSOCK paths are strictly forbidden!"
  fi

  # Reject forbidden host directories
  if [[ "$canonical_pgdata" == "$FORBIDDEN_DATADIR_PREFIX"* || "$pgdata" == "$FORBIDDEN_DATADIR_PREFIX"* ]]; then
    fatal "SAFETY GUARD TRIGGERED: State file references forbidden host directory ($canonical_pgdata)! Refusing to start!"
  fi

  # Must be strictly within approved temporary storage
  if ! is_approved_temp_dir "$canonical_pgdata" || ! is_approved_temp_dir "$pgdata"; then
    fatal "SAFETY GUARD TRIGGERED: Ephemeral PGDATA is not in approved temporary storage ($canonical_pgdata)! Refusing to start!"
  fi

  if [ ! -d "$canonical_pgdata" ]; then
    fatal "Ephemeral PGDATA directory does not exist: $canonical_pgdata. The OS may have purged temp files. Clean up and re-provision."
  fi

  # 5. Check if cluster is already running
  local pid_file="$canonical_pgdata/postmaster.pid"
  if [ -f "$pid_file" ]; then
    local live_pid
    live_pid="$(head -n 1 "$pid_file" 2>/dev/null || true)"
    if [ -n "$live_pid" ] && kill -0 "$live_pid" 2>/dev/null; then
      if "$PG_CTL_BIN" -D "$canonical_pgdata" status >/dev/null 2>&1; then
        log_info "Cluster is already running (PID: $live_pid). Validating target..."
        validate_target
        return 0
      fi
    fi
  fi

  # 6. Verify port is not occupied
  if lsof -i :"$TARGET_PORT" -sTCP:LISTEN >/dev/null 2>&1; then
    fatal "Cannot start cluster: Target port $TARGET_PORT is already in use by another process!"
  fi

  # Ensure socket dir exists with safe 0700 permissions
  if [ ! -d "$canonical_pgsock" ]; then
    mkdir -p "$canonical_pgsock"
  fi
  chmod 0700 "$canonical_pgsock"

  # 7. Start cluster using pg_ctl
  log_info "Starting retained ephemeral PostgreSQL cluster on port $TARGET_PORT..."
  local logfile="$canonical_pgdata/postgres.log"
  if ! "$PG_CTL_BIN" -D "$canonical_pgdata" -l "$logfile" -w start; then
    log_error "PostgreSQL cluster failed to start. Showing last 25 lines of $logfile:"
    tail -n 25 "$logfile" >&2 || true
    fatal "Failed to start ephemeral cluster."
  fi

  # 8. Extract new PID
  local new_pid
  new_pid="$(head -n 1 "$pid_file" 2>/dev/null || true)"
  if [ -z "$new_pid" ] || ! kill -0 "$new_pid" 2>/dev/null; then
    fatal "PostgreSQL process failed to write PID file or process is dead."
  fi

  # 9. Atomically update PGPID in state file
  local tmp_state="${STATE_FILE}.tmp.$$"
  sed "s/^PGPID=.*/PGPID=$new_pid/" "$STATE_FILE" > "$tmp_state"
  mv "$tmp_state" "$STATE_FILE"

  log_info "Cluster started successfully with PID: $new_pid."

  # 10. Multi-factor target validation with emergency shutdown trap
  log_info "Validating cluster identity and isolation post-startup..."
  local cluster_validated=0
  cleanup_unvalidated_start() {
    local rc=$?
    if [ "$cluster_validated" -eq 0 ]; then
      log_warn "Cluster startup did not pass target validation. Shutting down postmaster immediately..."
      "$PG_CTL_BIN" -D "$canonical_pgdata" -w stop -m immediate >/dev/null 2>&1 || true
    fi
    release_cooperative_lock
    return "$rc"
  }
  trap cleanup_unvalidated_start EXIT

  validate_target

  cluster_validated=1
  install_lock_traps

  log_info "Cluster is healthy, validated, and ready for Stage B execution."
}

# ------------------------------------------------------------------------------
# Target Validation
# ------------------------------------------------------------------------------
# Validates that a connection targets ONLY the authentic ephemeral cluster.
# Fails closed on any unexpected, missing, or mismatched parameter.
# Supports testing via optional override parameters:
#   validate_target_params [host] [port] [db] [expected_datadir] [expected_token]
validate_target() {
  local check_host="${1:-$TARGET_HOST}"
  local check_port="${2:-$TARGET_PORT}"
  local check_db="${3:-$TARGET_DB}"
  local expected_datadir="${4:-}"
  local expected_token="${5:-}"

  # 1. Reject forbidden port 5432 unconditionally
  if [ "$check_port" == "$FORBIDDEN_PORT" ]; then
    fatal "TARGET VALIDATION REJECTED: Refusing forbidden port $FORBIDDEN_PORT (host cluster is protected)!"
  fi

  # 2. Reject non-matching port
  if [ "$check_port" != "$TARGET_PORT" ]; then
    fatal "TARGET VALIDATION REJECTED: Port mismatch (expected $TARGET_PORT, got $check_port)!"
  fi

  # 3. Reject non-loopback host
  if [ "$check_host" != "$TARGET_HOST" ]; then
    fatal "TARGET VALIDATION REJECTED: Host mismatch (expected $TARGET_HOST, got $check_host)!"
  fi

  # 4. Reject unexpected database name
  if [ "$check_db" != "$TARGET_DB" ]; then
    fatal "TARGET VALIDATION REJECTED: Database mismatch (expected $TARGET_DB, got $check_db)!"
  fi

  # 5. Resolve expected data directory and token from state file if not passed
  if [ -z "$expected_datadir" ] || [ -z "$expected_token" ]; then
    if [ ! -f "$STATE_FILE" ]; then
      fatal "TARGET VALIDATION REJECTED: State file $STATE_FILE does not exist. Cannot verify cluster identity."
    fi
    # Safely source state file
    local state_pgdata state_token
    state_pgdata="$(grep -E '^PGDATA=' "$STATE_FILE" | head -n 1 | cut -d= -f2- || true)"
    state_token="$(grep -E '^CLUSTER_TOKEN=' "$STATE_FILE" | head -n 1 | cut -d= -f2- || true)"

    if [ -z "$expected_datadir" ]; then
      expected_datadir="$state_pgdata"
    fi
    if [ -z "$expected_token" ]; then
      expected_token="$state_token"
    fi
  fi

  if [ -z "$expected_datadir" ] || [ -z "$expected_token" ]; then
    fatal "TARGET VALIDATION REJECTED: Missing expected data directory or cluster token."
  fi

  # 6. Reject forbidden Homebrew or host data directory
  local canonical_expected
  canonical_expected="$(canonical_path "$expected_datadir")"
  if [ -L "$expected_datadir" ]; then
    fatal "TARGET VALIDATION REJECTED: Symlinked data directory is strictly forbidden: $expected_datadir"
  fi
  if [[ "$canonical_expected" == "$FORBIDDEN_DATADIR_PREFIX"* || "$expected_datadir" == "$FORBIDDEN_DATADIR_PREFIX"* ]]; then
    fatal "TARGET VALIDATION REJECTED: Expected data directory matches forbidden host path: $expected_datadir"
  fi
  if ! is_approved_temp_dir "$canonical_expected" || ! is_approved_temp_dir "$expected_datadir"; then
    fatal "TARGET VALIDATION REJECTED: Expected data directory is not in approved temporary storage: $expected_datadir"
  fi

  # 7. Query live server metadata over explicit TCP
  # Using custom PSQL_EXEC_CMD if defined (allows mock injection during automated testing)
  local psql_cmd="${PSQL_EXEC_CMD:-$PSQL_BIN}"
  if [ ! -x "$psql_cmd" ] && [ -z "${PSQL_EXEC_CMD:-}" ]; then
    fatal "TARGET VALIDATION REJECTED: psql binary is not executable ($psql_cmd)."
  fi

  load_pgpassfile_from_state
  local query="SELECT inet_server_addr(), inet_server_port(), current_database(), current_setting('data_directory', true), current_setting('wkly.ephemeral_cluster', true), current_setting('wkly.cluster_token', true);"
  local response
  response="$("$psql_cmd" -X -w -h "$check_host" -p "$check_port" -d "$check_db" -v ON_ERROR_STOP=1 -tA -F'|' -c "$query" 2>/dev/null || true)"

  if [ -z "$response" ]; then
    fatal "TARGET VALIDATION REJECTED: No response or connection failed to $check_host:$check_port/$check_db"
  fi

  # Parse pipe-separated response
  IFS='|' read -r actual_addr actual_port actual_db actual_datadir actual_canary actual_token <<< "$response"

  # 8. Assertions
  # a. Server Address
  if [ "$actual_addr" != "$TARGET_HOST" ]; then
    fatal "TARGET VALIDATION FAILED: inet_server_addr() expected '$TARGET_HOST', got '$actual_addr'"
  fi

  # b. Server Port
  if [ -z "$actual_port" ] || [ "$actual_port" == "null" ] || [ "$actual_port" != "$TARGET_PORT" ]; then
    fatal "TARGET VALIDATION FAILED: inet_server_port() expected '$TARGET_PORT', got '$actual_port'"
  fi

  # c. Database Name
  if [ "$actual_db" != "$TARGET_DB" ]; then
    fatal "TARGET VALIDATION FAILED: current_database() expected '$TARGET_DB', got '$actual_db'"
  fi

  # d. Data Directory Mismatch (compare canonical paths for symlink resolution parity)
  if [ "$(canonical_path "$actual_datadir")" != "$(canonical_path "$expected_datadir")" ]; then
    fatal "TARGET VALIDATION FAILED: data_directory mismatch (expected '$expected_datadir', got '$actual_datadir')"
  fi

  # e. Forbidden Data Directory Prefix
  local canonical_actual
  canonical_actual="$(canonical_path "$actual_datadir")"
  if [[ "$canonical_actual" == "$FORBIDDEN_DATADIR_PREFIX"* || "$actual_datadir" == "$FORBIDDEN_DATADIR_PREFIX"* ]]; then
    fatal "TARGET VALIDATION FAILED: data_directory matches forbidden host prefix ($actual_datadir)!"
  fi
  if ! is_approved_temp_dir "$canonical_actual" || ! is_approved_temp_dir "$actual_datadir"; then
    fatal "TARGET VALIDATION FAILED: data_directory is not in approved temporary storage ($actual_datadir)!"
  fi

  # f. Ephemeral Cluster Canary
  if [ "$actual_canary" != "true" ]; then
    fatal "TARGET VALIDATION FAILED: Canary 'wkly.ephemeral_cluster' expected 'true', got '$actual_canary'"
  fi

  # g. Cluster Identity Token
  if [ "$actual_token" != "$expected_token" ]; then
    fatal "TARGET VALIDATION FAILED: Cluster token mismatch (expected '$expected_token', got '$actual_token')"
  fi

  log_info "Target validation PASSED: Verified authentic disposable cluster on $check_host:$check_port/$check_db."
  return 0
}

cmd_validate_target() {
  validate_target "$@"
}

# ------------------------------------------------------------------------------
# Dedicated Migration Runner (Bypasses run-migrations.sh and ambient .env)
# ------------------------------------------------------------------------------
# NOTE: This function exists for future authorized execution.
# It is NOT invoked during Phase 4.5.2.1.
cmd_run_migrations() {
  # 1. Enforce explicit opt-in
  require_opt_in "migration execution"
  acquire_cooperative_lock
  install_lock_traps

  log_info "Preparing isolated migration execution..."

  # 2. Validate target cluster before doing anything
  validate_target

  # 3. Verify state file
  if [ ! -f "$STATE_FILE" ]; then
    fatal "State file $STATE_FILE missing."
  fi

  local verified_url="postgresql://${TARGET_HOST}:${TARGET_PORT}/${TARGET_DB}"

  # 4. Ensure schema_migrations table exists for migration tracking
  log_info "Ensuring schema_migrations tracking table exists..."
  "$PSQL_BIN" -X -w -h "$TARGET_HOST" -p "$TARGET_PORT" -d "$TARGET_DB" -v ON_ERROR_STOP=1 <<'EOF'
CREATE SCHEMA IF NOT EXISTS supabase_migrations;
CREATE TABLE IF NOT EXISTS supabase_migrations.schema_migrations (
  version TEXT PRIMARY KEY,
  statements TEXT[],
  name TEXT
);
EOF

  # 5. Apply bootstrap compatibility if not already applied (in single transaction)
  log_info "Applying Supabase compatibility bootstrap..."
  "$PSQL_BIN" -X -w -h "$TARGET_HOST" -p "$TARGET_PORT" -d "$TARGET_DB" -v ON_ERROR_STOP=1 --single-transaction -f "$BOOTSTRAP_FILE"

  # 6. Inventory migration files in strict alphanumeric order
  local migration_files=()
  while IFS= read -r f; do
    migration_files+=("$f")
  done < <(find "$MIGRATIONS_DIR" -maxdepth 1 -name "*.sql" | sort)

  if [ ${#migration_files[@]} -eq 0 ]; then
    fatal "No SQL migrations found in $MIGRATIONS_DIR"
  fi

  log_info "Discovered ${#migration_files[@]} migration file(s)."

  # 7. Apply migrations sequentially with pre-validation before EACH migration
  local applied_count=0
  local skipped_count=0

  for mig in "${migration_files[@]}"; do
    local filename
    filename="$(basename "$mig")"
    local version="${filename%%_*}"
    local name="${filename#${version}_}"
    name="${name%.sql}"

    # Re-validate target cluster immediately before applying migration
    validate_target >/dev/null

    # Check if already applied
    local is_applied
    is_applied="$("$PSQL_BIN" -X -w -h "$TARGET_HOST" -p "$TARGET_PORT" -d "$TARGET_DB" -v ON_ERROR_STOP=1 -tA -c \
      "SELECT count(*) FROM supabase_migrations.schema_migrations WHERE version = '$version';")"

    if [ "$is_applied" -gt 0 ] 2>/dev/null; then
      log_info "[SKIP] Migration already applied: $filename"
      skipped_count=$((skipped_count + 1))
      continue
    fi

    log_info "==> Applying migration: $filename"

    # Execute inside single transaction
    {
      cat "$mig"
      printf "\nINSERT INTO supabase_migrations.schema_migrations (version, name) VALUES ('%s', '%s');\n" "$version" "$name"
    } | "$PSQL_BIN" -X -w -h "$TARGET_HOST" -p "$TARGET_PORT" -d "$TARGET_DB" -v ON_ERROR_STOP=1 --single-transaction -f -

    applied_count=$((applied_count + 1))
    log_info "    Successfully applied: $filename"
  done

  echo "=============================================================================="
  log_info "Migration summary: $applied_count applied, $skipped_count skipped."
  log_info "Database schema is fully synchronized on $verified_url."
  echo "=============================================================================="
}

# ------------------------------------------------------------------------------
# Regression Test Runner
# ------------------------------------------------------------------------------
cmd_run_tests() {
  # 1. Enforce explicit opt-in
  require_opt_in "test execution"
  acquire_cooperative_lock
  install_lock_traps

  # 2. Validate target cluster
  validate_target

  local tests_dir="$ROOT_DIR/supabase/tests"
  local test_files=(
    "$tests_dir/recurrence_tenant_isolation_test.sql"
    "$tests_dir/atomic_reorder_rpc_test.sql"
    "$tests_dir/recurrence_root_parent_idempotency_test.sql"
    "$tests_dir/priority_persistence_test.sql"
  )

  log_info "Executing SQL regression test suites against verified ephemeral target..."
  for test_file in "${test_files[@]}"; do
    if [ ! -f "$test_file" ]; then
      fatal "Test file missing: $test_file"
    fi
    local filename
    filename="$(basename "$test_file")"
    log_info "==> Executing test suite: $filename"
    validate_target >/dev/null
    "$PSQL_BIN" -X -w -h "$TARGET_HOST" -p "$TARGET_PORT" -d "$TARGET_DB" -v ON_ERROR_STOP=1 -f "$test_file"
    log_info "    Test suite PASSED: $filename"
  done

  log_info "All SQL regression test suites completed successfully."
}

# ------------------------------------------------------------------------------
# Stale PID File Validation Helper
# ------------------------------------------------------------------------------
# Positively verifies that a postmaster.pid file belongs to the expected PGDATA
# on the expected port and is conclusively an orphaned artifact of an already-stopped
# ephemeral instance.
# Returns 0 ONLY when all identity, port, process, and status checks pass.
# Fails closed (returns 1) on any ambiguity, mismatch, or unexpected condition.
is_stale_pid_file() {
  local datadir="$1"
  local pidfile="$2"

  # 1. pid_file must be a regular non-symlinked file
  if [ ! -f "$pidfile" ] || [ -L "$pidfile" ]; then
    return 1
  fi

  # 2. Must be non-empty and readable
  if [ ! -s "$pidfile" ] || [ ! -r "$pidfile" ]; then
    return 1
  fi

  # 3. Read postmaster.pid fields safely
  # PostgreSQL postmaster.pid layout:
  #   Line 1: PID
  #   Line 2: PGDATA
  #   Line 3: Start timestamp
  #   Line 4: Port
  #   Line 5: Socket dir
  #   Line 6: Listen address
  local file_pid file_datadir file_port
  file_pid="$(sed -n '1p' "$pidfile" 2>/dev/null || true)"
  file_datadir="$(sed -n '2p' "$pidfile" 2>/dev/null || true)"
  file_port="$(sed -n '4p' "$pidfile" 2>/dev/null || true)"

  # 4. Reject malformed or missing PID (must be a positive integer)
  if [[ ! "$file_pid" =~ ^[0-9]+$ ]] || [ "$file_pid" -le 0 ]; then
    log_warn "postmaster.pid contains invalid PID format: '$file_pid'"
    return 1
  fi

  # 5. Reject ambiguous or mismatched PGDATA
  if [ -z "$file_datadir" ] || [ "$(canonical_path "$file_datadir")" != "$datadir" ]; then
    log_warn "postmaster.pid data directory mismatch: expected '$datadir', got '$file_datadir'"
    return 1
  fi

  # 6. Reject mismatched port: must match TARGET_PORT exactly (54329)
  if [ "$file_port" != "$TARGET_PORT" ]; then
    log_warn "postmaster.pid port mismatch: expected '$TARGET_PORT', got '$file_port'"
    return 1
  fi

  # 7. Positively establish that the recorded PID is dead
  if kill -0 "$file_pid" 2>/dev/null; then
    # Process is still running; not stale
    return 1
  fi

  # 8. Positively establish that target port is completely free
  if lsof -i :"$TARGET_PORT" -sTCP:LISTEN >/dev/null 2>&1; then
    log_warn "Target port $TARGET_PORT is in use; postmaster.pid cannot be certified stale"
    return 1
  fi

  # 9. Verify with pg_ctl status that no server is running in this PGDATA
  if "$PG_CTL_BIN" -D "$datadir" status >/dev/null 2>&1; then
    log_warn "pg_ctl status indicates server is running; postmaster.pid is not stale"
    return 1
  fi

  # All 9 conditions met: postmaster.pid is positively confirmed stale
  return 0
}

# ------------------------------------------------------------------------------
# Stop Cluster
# ------------------------------------------------------------------------------
cmd_stop() {
  # 1. Enforce explicit opt-in
  require_opt_in "shutdown"
  acquire_cooperative_lock
  install_lock_traps

  if [ ! -f "$STATE_FILE" ]; then
    log_warn "No state file found at $STATE_FILE. Nothing to stop."
    return 0
  fi

  local pgdata pgpid
  pgdata="$(grep -E '^PGDATA=' "$STATE_FILE" | head -n 1 | cut -d= -f2- || true)"
  pgpid="$(grep -E '^PGPID=' "$STATE_FILE" | head -n 1 | cut -d= -f2- || true)"

  if [ -z "$pgdata" ]; then
    log_warn "PGDATA ($pgdata) not defined in state file."
    rm -f "$STATE_FILE"
    return 0
  fi

  local canonical_pgdata
  canonical_pgdata="$(canonical_path "$pgdata")"

  # Guard against stopping forbidden host cluster or non-temporary directory
  if [ -L "$pgdata" ]; then
    fatal "SAFETY GUARD TRIGGERED: Symlinked PGDATA path is strictly forbidden!"
  fi
  if [[ "$canonical_pgdata" == "$FORBIDDEN_DATADIR_PREFIX"* || "$pgdata" == "$FORBIDDEN_DATADIR_PREFIX"* ]]; then
    fatal "SAFETY GUARD TRIGGERED: State file references forbidden host directory ($canonical_pgdata)! Refusing to stop!"
  fi
  if ! is_approved_temp_dir "$canonical_pgdata" || ! is_approved_temp_dir "$pgdata"; then
    fatal "SAFETY GUARD TRIGGERED: State file references non-temporary directory ($canonical_pgdata)! Refusing to stop!"
  fi

  if [ ! -d "$canonical_pgdata" ]; then
    log_warn "PGDATA directory does not exist ($canonical_pgdata). Cluster is stopped."
    return 0
  fi

  # Check if postmaster is actually running
  local pid_file="$canonical_pgdata/postmaster.pid"
  if [ ! -f "$pid_file" ]; then
    if ! lsof -i :"$TARGET_PORT" -sTCP:LISTEN >/dev/null 2>&1; then
      log_info "PostgreSQL postmaster.pid not found and port $TARGET_PORT is free; cluster is already stopped."
      return 0
    else
      log_warn "PostgreSQL postmaster.pid not found but port $TARGET_PORT is in use. Investigating..."
    fi
  elif is_stale_pid_file "$canonical_pgdata" "$pid_file"; then
    log_info "PostgreSQL cluster is stopped; certified stale postmaster.pid found (PID dead, port $TARGET_PORT free, pg_ctl confirms stopped)."
    rm -f "$pid_file"
    log_info "Removed stale postmaster.pid."
    return 0
  fi

  log_info "Stopping ephemeral PostgreSQL cluster (PID: $pgpid, PGDATA: $canonical_pgdata)..."

  # Fast shutdown first
  if ! "$PG_CTL_BIN" -D "$canonical_pgdata" -w stop -m fast 2>/dev/null; then
    log_warn "Fast shutdown failed or timed out. Revalidating cluster before immediate shutdown..."
    if [ -f "$pid_file" ]; then
      local current_pid
      current_pid="$(head -n 1 "$pid_file" 2>/dev/null || true)"
      if [ -n "$current_pid" ] && kill -0 "$current_pid" 2>/dev/null; then
        log_info "Attempting immediate shutdown of postmaster PID $current_pid..."
        "$PG_CTL_BIN" -D "$canonical_pgdata" -w stop -m immediate 2>/dev/null || true
      fi
    fi
  fi

  # Confirm shutdown
  if [ -f "$pid_file" ]; then
    local lingering_pid
    lingering_pid="$(head -n 1 "$pid_file" 2>/dev/null || true)"
    if [ -n "$lingering_pid" ] && kill -0 "$lingering_pid" 2>/dev/null; then
      fatal "PostgreSQL process (PID: $lingering_pid) is still running after stop attempts. Shutdown FAILED."
    fi
  fi

  if lsof -i :"$TARGET_PORT" -sTCP:LISTEN >/dev/null 2>&1; then
    fatal "Port $TARGET_PORT is still occupied after stop attempt. Shutdown FAILED."
  fi

  log_info "Ephemeral PostgreSQL cluster stopped successfully."
}

# ------------------------------------------------------------------------------
# Cleanup
# ------------------------------------------------------------------------------
cmd_cleanup() {
  # 1. Enforce explicit opt-in
  require_opt_in "cleanup"
  acquire_cooperative_lock
  install_lock_traps
  load_pgpassfile_from_state

  if [ ! -f "$STATE_FILE" ]; then
    log_warn "No state file found at $STATE_FILE. Nothing to clean up."
    return 0
  fi

  local pgdata pgsock
  pgdata="$(grep -E '^PGDATA=' "$STATE_FILE" | head -n 1 | cut -d= -f2- || true)"
  pgsock="$(grep -E '^PGSOCK=' "$STATE_FILE" | head -n 1 | cut -d= -f2- || true)"

  if [ -z "$pgdata" ]; then
    rm -f "$STATE_FILE"
    log_info "Removed empty state file: $STATE_FILE"
    return 0
  fi

  local canonical_pgdata canonical_pgsock
  canonical_pgdata="$(canonical_path "$pgdata")"
  canonical_pgsock="$(canonical_path "$pgsock")"

  # Safety check 1: Never delete forbidden host paths or root
  if [ -z "$canonical_pgdata" ] || [ "$canonical_pgdata" == "/" ] || [[ "$canonical_pgdata" == "$FORBIDDEN_DATADIR_PREFIX"* || "$pgdata" == "$FORBIDDEN_DATADIR_PREFIX"* ]]; then
    fatal "SAFETY GUARD TRIGGERED: Refusing to clean up dangerous path: '$canonical_pgdata'"
  fi
  if [ -n "$canonical_pgsock" ] && [ "$canonical_pgsock" == "/" ]; then
    fatal "SAFETY GUARD TRIGGERED: Refusing to clean up root socket path: '$canonical_pgsock'"
  fi

  # Safety check 2: Data directory must be inside approved temporary storage
  if ! is_approved_temp_dir "$canonical_pgdata" || ! is_approved_temp_dir "$pgdata"; then
    fatal "SAFETY GUARD TRIGGERED: Ephemeral PGDATA is not in approved temporary storage: '$canonical_pgdata'"
  fi

  # Safety check 3: PGSOCK must be in approved temporary storage if present
  if [ -n "$pgsock" ]; then
    if ! is_approved_temp_dir "$canonical_pgsock" || ! is_approved_temp_dir "$pgsock"; then
      fatal "SAFETY GUARD TRIGGERED: Ephemeral PGSOCK is not in approved temporary storage: '$canonical_pgsock'"
    fi
  fi

  # Stop cluster first (cmd_stop handles already-stopped clusters and stale PID files safely)
  cmd_stop

  # Verify cluster is completely down before unlinking directories
  if [ -f "$canonical_pgdata/postmaster.pid" ]; then
    if is_stale_pid_file "$canonical_pgdata" "$canonical_pgdata/postmaster.pid"; then
      log_warn "Verified stale postmaster.pid in $canonical_pgdata. Removing stale PID file prior to cleanup..."
      rm -f "$canonical_pgdata/postmaster.pid"
    else
      fatal "SAFETY GUARD TRIGGERED: postmaster.pid still exists in $canonical_pgdata! Refusing to delete active cluster data."
    fi
  fi
  if lsof -i :"$TARGET_PORT" -sTCP:LISTEN >/dev/null 2>&1; then
    fatal "SAFETY GUARD TRIGGERED: Port $TARGET_PORT is still in use! Refusing to delete data while a service is running."
  fi

  # Unlink temp directories via FD-pinned, O_NOFOLLOW removal
  log_info "Removing ephemeral directories..."
  if [ -d "$canonical_pgdata" ]; then
    safe_remove_ephemeral_dir "$canonical_pgdata" "wkly_pgdata_"
    log_info "Removed PGDATA: $canonical_pgdata"
  fi

  if [ -n "$canonical_pgsock" ] && [ -d "$canonical_pgsock" ]; then
    safe_remove_ephemeral_dir "$canonical_pgsock" "wkly_pgsock_"
    log_info "Removed PGSOCK: $canonical_pgsock"
  fi

  if [ -n "${PGPASSFILE:-}" ] && [ -f "${PGPASSFILE}" ]; then
    rm -f "${PGPASSFILE}"
  fi

  rm -f "$STATE_FILE"
  log_info "Removed state file: $STATE_FILE"
  log_info "Ephemeral cluster cleanup COMPLETE."
}

# ------------------------------------------------------------------------------
# Status
# ------------------------------------------------------------------------------
cmd_status() {
  if [ ! -f "$STATE_FILE" ]; then
    echo "Status: No ephemeral cluster state file found (OFFLINE)."
    return 0
  fi

  echo "=================================================="
  echo " Wkly Ephemeral Database Status"
  echo "=================================================="
  cat "$STATE_FILE"
  echo "=================================================="

  local pgdata pgpid
  pgdata="$(grep -E '^PGDATA=' "$STATE_FILE" | head -n 1 | cut -d= -f2- || true)"
  pgpid="$(grep -E '^PGPID=' "$STATE_FILE" | head -n 1 | cut -d= -f2- || true)"

  local canonical_pgdata
  canonical_pgdata="$(canonical_path "$pgdata")"

  if [ -n "$canonical_pgdata" ] && [ -d "$canonical_pgdata" ] && [ -f "$canonical_pgdata/postmaster.pid" ]; then
    local live_pid
    live_pid="$(head -n 1 "$canonical_pgdata/postmaster.pid" 2>/dev/null || true)"
    if [ -n "$live_pid" ] && kill -0 "$live_pid" 2>/dev/null; then
      if "$PG_CTL_BIN" -D "$canonical_pgdata" status >/dev/null 2>&1; then
        echo "Process: RUNNING (PID: $live_pid, Verified via pg_ctl)"
        return 0
      fi
    fi
  fi

  echo "Process: STOPPED or PID inactive"
}

# ------------------------------------------------------------------------------
# CLI Dispatcher
# ------------------------------------------------------------------------------
case "${1:-}" in
  preflight)
    cmd_preflight
    ;;
  provision)
    cmd_provision
    ;;
  start)
    cmd_start
    ;;
  validate-target)
    shift
    cmd_validate_target "$@"
    ;;
  run-migrations)
    cmd_run_migrations
    ;;
  run-tests)
    cmd_run_tests
    ;;
  run-concurrency-tests)
    require_opt_in "concurrency test execution"
    validate_target
    exec "$ROOT_DIR/scripts/test-reorder-concurrency.sh"
    ;;
  stop)
    cmd_stop
    ;;
  cleanup)
    cmd_cleanup
    ;;
  status)
    cmd_status
    ;;
  *)
    echo "Usage: $0 {preflight|provision|start|validate-target|run-migrations|run-tests|run-concurrency-tests|stop|cleanup|status}" >&2
    echo "" >&2
    echo "Commands:" >&2
    echo "  preflight              Verify PostgreSQL 16 binaries and port availability" >&2
    echo "  provision              Create and start ephemeral PostgreSQL cluster (requires WKLY_ALLOW_EPHEMERAL_DB=1)" >&2
    echo "  start                  Start existing retained ephemeral PostgreSQL cluster (requires WKLY_ALLOW_EPHEMERAL_DB=1)" >&2
    echo "  validate-target        Verify that target database matches authentic ephemeral cluster" >&2
    echo "  run-migrations         Execute migrations 001-007 against verified target (requires WKLY_ALLOW_EPHEMERAL_DB=1)" >&2
    echo "  run-tests              Execute SQL regression tests against verified target (requires WKLY_ALLOW_EPHEMERAL_DB=1)" >&2
    echo "  run-concurrency-tests  Execute multi-session concurrency test suite (requires WKLY_ALLOW_EPHEMERAL_DB=1)" >&2
    echo "  stop                   Stop ephemeral PostgreSQL cluster (requires WKLY_ALLOW_EPHEMERAL_DB=1)" >&2
    echo "  cleanup                Stop cluster and remove all temporary directories (requires WKLY_ALLOW_EPHEMERAL_DB=1)" >&2
    echo "  status                 Display status of ephemeral cluster" >&2
    exit 1
    ;;
esac
