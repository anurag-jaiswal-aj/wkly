# Check A — PostgREST `PT409` → HTTP `409` Conflict Test

## Purpose
Verify that `public.update_task` raises `PT409` on a stale `p_expected_version` and that hosted PostgREST maps it to HTTP `409 Conflict`.

## Setup (Isolated Test Account Only)
1. Sign in with an **isolated test account** (never use a real user's account or task).
2. Create a dedicated test task via the Wkly UI (it starts at `version = 1`).
3. Update the task once via the Wkly UI so its server `version` becomes `2`.
4. Copy the test task UUID (`TEST_TASK_ID`) and the test user's JWT (`TEST_ACCESS_TOKEN`).

## Safe `curl` Request (Stale `p_expected_version: 1`)
```bash
export SUPABASE_URL="https://<YOUR_PROJECT_REF>.supabase.co"
export SUPABASE_ANON_KEY="<YOUR_PUBLISHABLE_ANON_KEY>"
export TEST_ACCESS_TOKEN="<ISOLATED_TEST_USER_JWT>"
export TEST_TASK_ID="<TEST_TASK_UUID>"

curl -i -X POST "${SUPABASE_URL}/rest/v1/rpc/update_task" \
  -H "apikey: ${SUPABASE_ANON_KEY}" \
  -H "Authorization: Bearer ${TEST_ACCESS_TOKEN}" \
  -H "Content-Type: application/json" \
  -d '{
    "p_id": "'"${TEST_TASK_ID}"'",
    "p_expected_version": 1,
    "p_patch": { "title": "Stale Conflict Probe" }
  }'
```

## Expected Result
- **HTTP Status:** `409 Conflict`
- **Response Body:** `code: "PT409"`, `message: "Version conflict: expected 1, actual 2"`
- **Frontend Behavior:** `TaskModal` stays open, preserves user edits, and displays the conflict notice.
- **Cleanup:** Delete the dedicated test task via the Wkly UI.
