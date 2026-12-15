#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# Wkly Database Migration Runner
#
# Sequentially applies all SQL migrations in supabase/migrations/ against
# a target PostgreSQL database using $DATABASE_URL.
# Tracks applied migrations in supabase_migrations.schema_migrations (shared with
# Supabase CLI) to guarantee idempotency and avoid duplicate runs.
#
# Usage:
#   npm run migrate
#   or
#   DATABASE_URL="postgres://..." ./scripts/run-migrations.sh
# ==============================================================================

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
MIGRATIONS_DIR="$ROOT_DIR/supabase/migrations"

# 1. Verify psql client binary is installed
if ! command -v psql >/dev/null 2>&1; then
  echo "ERROR: 'psql' client is not installed or not in PATH."
  echo "Please install PostgreSQL client tools (e.g., 'brew install libpq' or 'apt-get install postgresql-client')."
  echo "Alternatively, execute the migration files in supabase/migrations/ directly in the Supabase Dashboard SQL Editor."
  exit 1
fi

# 2. Resolve DATABASE_URL safely from environment or .env files without shell splitting bugs
if [ -z "${DATABASE_URL:-}" ]; then
  for env_file in "$ROOT_DIR/.env.local" "$ROOT_DIR/.env"; do
    if [ -f "$env_file" ]; then
      raw_val="$(grep -E '^[[:space:]]*DATABASE_URL=' "$env_file" 2>/dev/null | head -n 1 || true)"
      if [ -n "$raw_val" ]; then
        val="${raw_val#*=}"
        # Strip surrounding double or single quotes if present
        val="${val#\"}"
        val="${val%\"}"
        val="${val#\'}"
        val="${val%\'}"
        DATABASE_URL="$val"
        break
      fi
    fi
  done
fi

if [ -z "${DATABASE_URL:-}" ]; then
  echo "ERROR: DATABASE_URL environment variable is not set."
  echo "Set DATABASE_URL in your environment or in .env / .env.local and re-run."
  echo "Example: DATABASE_URL=\"postgres://postgres:[PASSWORD]@db.[REF].supabase.co:5432/postgres\" npm run migrate"
  exit 1
fi

# 3. Credential sanitization to prevent leaking password via ps aux or exported env
# Libpq reads PGPASSFILE natively. By extracting the password into a 0600 temp
# PGPASSFILE and stripping it from the connection URI, credentials are never
# exposed in process tables or exported environment variables.
CLEAN_DATABASE_URL="$DATABASE_URL"
TEMP_PGPASSFILE=""
cleanup_pgpassfile() {
  if [ -n "${TEMP_PGPASSFILE:-}" ] && [ -f "$TEMP_PGPASSFILE" ]; then
    rm -f "$TEMP_PGPASSFILE"
  fi
}
trap cleanup_pgpassfile EXIT INT TERM

EXTRACTED_PASSWORD=""
if command -v node >/dev/null 2>&1; then
  PARSED_CREDENTIALS=$(DATABASE_URL="$DATABASE_URL" node -e '
    try {
      const u = new URL(process.env.DATABASE_URL);
      const password = u.password ? decodeURIComponent(u.password) : "";
      u.password = "";
      console.log(password);
      console.log(u.toString());
    } catch (e) {
      process.exit(1);
    }
  ' 2>/dev/null || true)

  if [ -n "$PARSED_CREDENTIALS" ]; then
    EXTRACTED_PASSWORD="$(echo "$PARSED_CREDENTIALS" | head -n 1)"
    CLEAN_DATABASE_URL="$(echo "$PARSED_CREDENTIALS" | sed -n '2p')"
  fi
else
  URL_REGEX="^(postgres(ql)?://[^:]+):([^@]+)@(.*)$"
  if [[ "$DATABASE_URL" =~ $URL_REGEX ]]; then
    EXTRACTED_PASSWORD="${BASH_REMATCH[3]}"
    CLEAN_DATABASE_URL="${BASH_REMATCH[1]}@${BASH_REMATCH[4]}"
  fi
fi

if [ -n "$EXTRACTED_PASSWORD" ]; then
  TEMP_PGPASSFILE="$(mktemp -t wkly_mig_pgpass_XXXXXX)"
  chmod 0600 "$TEMP_PGPASSFILE"
  printf '*:*:*:*:%s\n' "$EXTRACTED_PASSWORD" > "$TEMP_PGPASSFILE"
  export PGPASSFILE="$TEMP_PGPASSFILE"
  unset EXTRACTED_PASSWORD
fi

echo "=============================================================================="
echo " Wkly Database Migration Runner"
echo " Target directory: $MIGRATIONS_DIR"
echo "=============================================================================="

# 4. Ensure the schema_migrations tracking table exists (Supabase CLI compatible)
psql -X -w "$CLEAN_DATABASE_URL" -v ON_ERROR_STOP=1 -q -c "
  CREATE SCHEMA IF NOT EXISTS supabase_migrations;
  CREATE TABLE IF NOT EXISTS supabase_migrations.schema_migrations (
    version TEXT PRIMARY KEY,
    statements TEXT[],
    name TEXT
  );
"

# 5. Discover migration files in strict alphanumeric sequence
shopt -s nullglob
LC_COLLATE=C
MIGRATION_FILES=("$MIGRATIONS_DIR"/*.sql)
shopt -u nullglob

if [ ${#MIGRATION_FILES[@]} -eq 0 ]; then
  echo "ERROR: No migration files found in $MIGRATIONS_DIR"
  exit 1
fi

APPLIED_COUNT=0
SKIPPED_COUNT=0

for migration_file in "${MIGRATION_FILES[@]}"; do
  filename="$(basename "$migration_file")"
  # Extract version identifier (numeric prefix) and descriptive name matching Supabase CLI convention
  version="${filename%%_*}"
  name="${filename#${version}_}"
  name="${name%.sql}"

  # Sanitize SQL strings against single quotes
  safe_version="${version//\'/\'\'}"
  safe_name="${name//\'/\'\'}"
  safe_legacy="${filename%.sql}"
  safe_legacy="${safe_legacy//\'/\'\'}"

  # Check if migration has already been applied (checks prefix and full legacy name for CLI compatibility)
  ALREADY_APPLIED=$(psql -X -w "$CLEAN_DATABASE_URL" -v ON_ERROR_STOP=1 -t -A -c \
    "SELECT count(*) FROM supabase_migrations.schema_migrations WHERE version = '$safe_version' OR version = '$safe_legacy';")

  if [ "$ALREADY_APPLIED" -gt 0 ] 2>/dev/null; then
    echo "[SKIP] Migration already applied: $filename"
    SKIPPED_COUNT=$((SKIPPED_COUNT + 1))
    continue
  fi

  echo "==> Applying migration: $filename"

  # Execute migration AND record in schema_migrations inside a single atomic transaction.
  # If any command fails, the entire transaction rolls back and execution halts immediately.
  {
    cat "$migration_file"
    printf "\nINSERT INTO supabase_migrations.schema_migrations (version, name) VALUES ('%s', '%s');\n" "$safe_version" "$safe_name"
  } | psql -X -w "$CLEAN_DATABASE_URL" -v ON_ERROR_STOP=1 --single-transaction -f -

  APPLIED_COUNT=$((APPLIED_COUNT + 1))
  echo "    Successfully applied: $filename"
done

echo "=============================================================================="
echo " Migration summary: $APPLIED_COUNT applied, $SKIPPED_COUNT skipped (already up-to-date)."
echo " Database schema is fully synchronized."
echo "=============================================================================="
