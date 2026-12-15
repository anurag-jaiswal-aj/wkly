#!/usr/bin/env bash
set -euo pipefail

# QA runner: runs lint/build and API end-to-end tests using the project's Supabase
# Uses VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY from .env, .env.local, or environment

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"

# Safely load environment files if present without breaking on spaces/quotes
load_env_file() {
  local env_file="$1"
  if [ -f "$env_file" ]; then
    while IFS= read -r line || [ -n "$line" ]; do
      local trimmed="${line#"${line%%[![:space:]]*}"}"
      if [ -z "$trimmed" ] || [ "${trimmed#\#}" != "$trimmed" ]; then
        continue
      fi
      local key="${trimmed%%=*}"
      local val="${trimmed#*=}"
      val="${val#\"}"
      val="${val%\"}"
      val="${val#\'}"
      val="${val%\'}"
      if [ -n "$key" ] && [ -z "${!key:-}" ]; then
        export "$key"="$val"
      fi
    done < "$env_file"
  fi
}

load_env_file "$ROOT_DIR/.env.local"
load_env_file "$ROOT_DIR/.env"

: ${VITE_SUPABASE_URL:?Need VITE_SUPABASE_URL in .env or environment}
: ${VITE_SUPABASE_ANON_KEY:?Need VITE_SUPABASE_ANON_KEY in .env or environment}

API_URL="$VITE_SUPABASE_URL"
API_KEY="$VITE_SUPABASE_ANON_KEY"

echo "[QA] Starting automated QA run"
echo "[QA] Running lint"
npm run lint || {
  echo "[QA] ERROR: Lint failed (see above)" >&2
  exit 1
}

echo "[QA] Running build (tsc + vite build)"
npm run build || {
  echo "[QA] ERROR: Build failed (see above)" >&2
  exit 1
}

echo "[QA] Running unit tests"
npm run test:unit || {
  echo "[QA] ERROR: Unit tests failed (see above)" >&2
  exit 1
}

TMP_USERS=()
TMP_TAGS=()
TMP_TASKS=()
TOKEN=""

cleanup() {
  local exit_code=$?
  if [ ${#TMP_TASKS[@]} -gt 0 ] || [ ${#TMP_TAGS[@]} -gt 0 ]; then
    echo "[QA] Cleaning up: deleting tasks and tags (users remain)"
    for task_id in "${TMP_TASKS[@]}"; do
      if [ -n "$task_id" ] && [ -n "$TOKEN" ]; then
        delete_task "$TOKEN" "$task_id" >/dev/null 2>&1 || echo "[QA] Warning: Failed to delete task $task_id during cleanup" >&2
      fi
    done
    for tag_id in "${TMP_TAGS[@]}"; do
      if [ -n "$tag_id" ] && [ -n "$TOKEN" ]; then
        delete_tag "$TOKEN" "$tag_id" >/dev/null 2>&1 || echo "[QA] Warning: Failed to delete tag $tag_id during cleanup" >&2
      fi
    done
  fi
  exit "$exit_code"
}
trap cleanup EXIT INT TERM

signup_user(){
  local email="$1"; local password="$2"
  curl -sS -X POST "$API_URL/auth/v1/signup" \
    -H "apikey: $API_KEY" \
    -H "Content-Type: application/json" \
    --data "{\"email\":\"$email\",\"password\":\"$password\"}"
}

token_for(){
  local email="$1"; local password="$2"
  curl -sS -X POST "$API_URL/auth/v1/token?grant_type=password" \
    -H "apikey: $API_KEY" \
    -H "Content-Type: application/json" \
    --data "{\"email\":\"$email\",\"password\":\"$password\"}" | python3 -c 'import sys,json;print(json.load(sys.stdin).get("access_token",""))'
}

create_tag(){
  local token="$1"; local user_id="$2"; local name="$3"; local color="$4"
  curl -sS -X POST "$API_URL/rest/v1/tags" \
    -H "apikey: $API_KEY" \
    -H "Authorization: Bearer $token" \
    -H "Content-Type: application/json" \
    -H "Prefer: return=representation" \
    --data "{\"user_id\":\"$user_id\",\"name\":\"$name\",\"color\":\"$color\"}"
}

create_task(){
  local token="$1"; local user_id="$2"; shift 2; local payload="$*"
  curl -sS -X POST "$API_URL/rest/v1/tasks" \
    -H "apikey: $API_KEY" \
    -H "Authorization: Bearer $token" \
    -H "Content-Type: application/json" \
    -H "Prefer: return=representation" \
    --data "$payload"
}

delete_task(){
  local token="$1"; local id="$2"
  curl -sS -X DELETE "$API_URL/rest/v1/tasks?id=eq.$id" \
    -H "apikey: $API_KEY" \
    -H "Authorization: Bearer $token" \
    -H "Prefer: return=representation"
}

delete_tag(){
  local token="$1"; local id="$2"
  curl -sS -X DELETE "$API_URL/rest/v1/tags?id=eq.$id" \
    -H "apikey: $API_KEY" \
    -H "Authorization: Bearer $token" \
    -H "Prefer: return=representation"
}

echo "[QA] Creating test user"
EMAIL="qa+$(date +%s)@example.com"
PASS="Password123!"
RESP=$(signup_user "$EMAIL" "$PASS")
TOKEN=$(echo "$RESP" | python3 -c 'import sys,json; data=json.load(sys.stdin) if sys.stdin else {}; print(data.get("access_token","") if isinstance(data, dict) else "")')
USER_ID=$(echo "$RESP" | python3 -c 'import sys,json; data=json.load(sys.stdin) if sys.stdin else {}; print(data.get("user",{}).get("id","") if isinstance(data, dict) else "")')
if [ -z "$TOKEN" ] || [ -z "$USER_ID" ]; then
  echo "[QA] ERROR: Failed to create test user; response: $RESP" >&2
  exit 1
fi
TMP_USERS+=("$USER_ID")
echo "[QA] Created user $EMAIL -> $USER_ID"

echo "[QA] Creating tags"
T1=$(create_tag "$TOKEN" "$USER_ID" "qa-tag-1-$(date +%s)" "#ff0000")
T1_ID=$(echo "$T1" | python3 -c 'import sys,json; data=json.load(sys.stdin); print(data[0].get("id","") if isinstance(data, list) and data else "")')
if [ -z "$T1_ID" ]; then
  echo "[QA] ERROR: Failed to create tag 1; response: $T1" >&2
  exit 1
fi
TMP_TAGS+=("$T1_ID")

T2=$(create_tag "$TOKEN" "$USER_ID" "qa-tag-2-$(date +%s)" "#00ff00")
T2_ID=$(echo "$T2" | python3 -c 'import sys,json; data=json.load(sys.stdin); print(data[0].get("id","") if isinstance(data, list) and data else "")')
if [ -z "$T2_ID" ]; then
  echo "[QA] ERROR: Failed to create tag 2; response: $T2" >&2
  exit 1
fi
TMP_TAGS+=("$T2_ID")
echo "[QA] Tags created: $T1_ID, $T2_ID"

echo "[QA] Creating tasks with varying fields"
P1=$(create_task "$TOKEN" "$USER_ID" "{\"user_id\":\"$USER_ID\",\"title\":\"qa task 1\",\"date\":\"2026-08-01\",\"priority\":\"low\",\"reminder_time\":\"2026-08-01T09:00:00Z\"}")
P1_ID=$(echo "$P1" | python3 -c 'import sys,json; data=json.load(sys.stdin); print(data[0].get("id","") if isinstance(data, list) and data else "")')
if [ -z "$P1_ID" ]; then
  echo "[QA] ERROR: Failed to create task 1; response: $P1" >&2
  exit 1
fi
TMP_TASKS+=("$P1_ID")

P2=$(create_task "$TOKEN" "$USER_ID" "{\"user_id\":\"$USER_ID\",\"title\":\"qa task 2\",\"date\":\"2026-08-02\",\"recurrence\":\"weekly\"}")
P2_ID=$(echo "$P2" | python3 -c 'import sys,json; data=json.load(sys.stdin); print(data[0].get("id","") if isinstance(data, list) and data else "")')
if [ -z "$P2_ID" ]; then
  echo "[QA] ERROR: Failed to create task 2; response: $P2" >&2
  exit 1
fi
TMP_TASKS+=("$P2_ID")
echo "[QA] Tasks created: $P1_ID, $P2_ID"

echo "[QA] Assigning tag to task via task_tags"
ASSIGN_RESP=$(curl -sS -w "\n%{http_code}" -X POST "$API_URL/rest/v1/task_tags" \
  -H "apikey: $API_KEY" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -H "Prefer: return=representation" \
  --data "{\"task_id\":\"$P1_ID\",\"tag_id\":\"$T1_ID\"}")
ASSIGN_CODE=$(echo "$ASSIGN_RESP" | tail -n 1)
ASSIGN_BODY=$(echo "$ASSIGN_RESP" | sed '$d')

if [ "$ASSIGN_CODE" -ne 201 ] && [ "$ASSIGN_CODE" -ne 200 ]; then
  echo "[QA] ERROR: Failed to assign tag to task; HTTP $ASSIGN_CODE: $ASSIGN_BODY" >&2
  exit 1
fi
echo "[QA] Assignment result: $ASSIGN_BODY"

echo "[QA] Listing tags via API"
TAGS_RESP=$(curl -sS -w "\n%{http_code}" -H "apikey: $API_KEY" -H "Authorization: Bearer $TOKEN" "$API_URL/rest/v1/tags?select=*")
TAGS_CODE=$(echo "$TAGS_RESP" | tail -n 1)
TAGS_BODY=$(echo "$TAGS_RESP" | sed '$d')

if [ "$TAGS_CODE" -ne 200 ]; then
  echo "[QA] ERROR: Listing tags failed with HTTP $TAGS_CODE: $TAGS_BODY" >&2
  exit 1
fi
TAGS_VERIFY=$(echo "$TAGS_BODY" | python3 -c '
import sys, json
try:
    data = json.load(sys.stdin)
    ids = {item.get("id") for item in data}
    if "'"$T1_ID"'" in ids and "'"$T2_ID"'" in ids:
        print("ok")
    else:
        print("")
except Exception:
    print("")
')
if [ "$TAGS_VERIFY" != "ok" ]; then
  echo "[QA] ERROR: Listing tags did not return created tags ($T1_ID, $T2_ID); response: $TAGS_BODY" >&2
  exit 1
fi
echo "$TAGS_BODY"

echo "[QA] Listing tasks via API"
TASKS_RESP=$(curl -sS -w "\n%{http_code}" -H "apikey: $API_KEY" -H "Authorization: Bearer $TOKEN" "$API_URL/rest/v1/tasks?select=*,task_tags(tag_id)&user_id=eq.$USER_ID")
TASKS_CODE=$(echo "$TASKS_RESP" | tail -n 1)
TASKS_BODY=$(echo "$TASKS_RESP" | sed '$d')

if [ "$TASKS_CODE" -ne 200 ]; then
  echo "[QA] ERROR: Listing tasks failed with HTTP $TASKS_CODE: $TASKS_BODY" >&2
  exit 1
fi
TASKS_VERIFY=$(echo "$TASKS_BODY" | python3 -c '
import sys, json
try:
    data = json.load(sys.stdin)
    task_map = {item.get("id"): item for item in data}
    p1 = task_map.get("'"$P1_ID"'")
    if p1 and any(tt.get("tag_id") == "'"$T1_ID"'" for tt in p1.get("task_tags", [])):
        print("ok")
    else:
        print("")
except Exception:
    print("")
')
if [ "$TASKS_VERIFY" != "ok" ]; then
  echo "[QA] ERROR: Listing tasks did not return expected task with joined task_tags; response: $TASKS_BODY" >&2
  exit 1
fi
echo "$TASKS_BODY"

echo "[QA] Updating a task (mark complete)"
PATCH_RESP=$(curl -sS -w "\n%{http_code}" -X PATCH "$API_URL/rest/v1/tasks?id=eq.$P1_ID" \
  -H "apikey: $API_KEY" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -H "Prefer: return=representation" \
  --data '{\"completed\":true}')
PATCH_CODE=$(echo "$PATCH_RESP" | tail -n 1)
PATCH_BODY=$(echo "$PATCH_RESP" | sed '$d')

if [ "$PATCH_CODE" -ne 200 ]; then
  echo "[QA] ERROR: Task update failed with HTTP $PATCH_CODE: $PATCH_BODY" >&2
  exit 1
fi
PATCH_OK=$(echo "$PATCH_BODY" | python3 -c '
import sys, json
try:
    data = json.load(sys.stdin)
    if isinstance(data, list) and len(data) > 0 and data[0].get("completed") is True:
        print("ok")
    else:
        print("")
except Exception:
    print("")
')
if [ "$PATCH_OK" != "ok" ]; then
  echo "[QA] ERROR: Task update did not return completed=true; response: $PATCH_BODY" >&2
  exit 1
fi
echo "$PATCH_BODY"

echo "[QA] QA run completed successfully"
exit 0
