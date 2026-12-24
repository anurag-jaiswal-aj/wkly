import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REQUIRED_FILES = [
  'docs/RELEASE_READINESS.md',
  'docs/STAGING_SETUP_GUIDE.md',
  'docs/STAGING_CONFIGURATION_CHECKLIST.md',
  'docs/hosted-verification/01-database-verification.sql',
  'docs/hosted-verification/02-postgrest-conflict-test.md',
  'docs/hosted-verification/03-realtime-isolation-test.md',
  'docs/hosted-verification/04-permissions-and-auth-checklist.md',
  'docs/hosted-verification/05-evidence-and-signoff.md',
  'docs/hosted-verification/check-d-permissions-auth.sql',
];

const EXPECTED_MIGRATIONS = [
  '001_initial_schema.sql',
  '002_add_task_columns.sql',
  '003_tags.sql',
  '004_realtime_publication.sql',
  '005_subtasks_realtime_and_compatibility.sql',
  '006_recurrence_tenant_isolation_and_realtime_subtasks.sql',
  '007_atomic_reorder_rpc.sql',
  '008_subtask_ownership_and_versioning.sql',
  '009_user_events_outbox.sql',
  '010_mutation_rpcs.sql',
  '011_revoke_direct_dml.sql',
  '012_revoke_user_event_counters_select.sql',
  '013_fix_recurrence_root_parent_and_idempotency.sql',
  '014_fix_priority_persistence.sql',
  '015_fix_account_delete_outbox_fk.sql',
  '016_enforce_tag_ownership_in_task_rpcs.sql',
  '017_outbox_sync_state_rpc.sql',
  '018_recurrence_preservation_and_rls_fix.sql',
  '019_reminder_persistence_and_tag_trigger_hardening.sql',
  '020_outbox_sync_state_fix.sql',
  '021_tags_realtime_and_task_version_sync.sql',
  '022_subtree_recurrence_detachment.sql',
  '023_recurrence_lifecycle_and_concurrency_hardening.sql',
  '024_tag_name_validation.sql',
  '025_mutation_idempotency.sql',
  '026_user_workspace_state.sql',
  '027_workspace_state_read_and_tombstone_guard.sql',
  '028_workspace_knowledge_hub_category.sql',
  '029_harden_workspace_state_rpcs.sql',
];

const EXPECTED_RPCS = [
  'create_task',
  'update_task',
  'delete_task',
  'toggle_task_complete',
  'add_tag_to_task',
  'remove_tag_from_task',
  'reorder_tasks_occ',
  'create_tag',
  'update_tag',
  'delete_tag',
  'get_outbox_sync_state',
  'reorder_tasks',
];

const EXPECTED_TABLES = [
  'tasks',
  'subtasks',
  'tags',
  'task_tags',
  'user_events',
  'user_event_counters',
];

const EXPECTED_POLICIES = [
  'Users can view their own tasks',
  'Users can create their own tasks',
  'Users can update their own tasks',
  'Users can delete their own tasks',
  'Users can view subtasks of their tasks',
  'Users can create subtasks for their tasks',
  'Users can update subtasks of their tasks',
  'Users can delete subtasks of their tasks',
  'Users can view their own tags',
  'Users can create their own tags',
  'Users can update their own tags',
  'Users can delete their own tags',
  'Users can view their own task_tags',
  'Users can create their own task_tags',
  'Users can delete their own task_tags',
  'Users can view their own events',
];

/**
 * Strip SQL comments (--, /* *\/), single-quoted strings (with '' escapes),
 * and dollar-quoted literals ($tag$...$tag$) in a single lexical pass.
 * Lightweight static guard, not a full PostgreSQL parser.
 */
function stripSqlCommentsAndStrings(sql) {
  let out = '';
  let i = 0;
  const len = sql.length;

  while (i < len) {
    const ch = sql[i];
    const next = sql[i + 1];

    // Single-line comment
    if (ch === '-' && next === '-') {
      i += 2;
      while (i < len && sql[i] !== '\n') i++;
      out += ' ';
      continue;
    }

    // Block comment
    if (ch === '/' && next === '*') {
      i += 2;
      while (i + 1 < len && !(sql[i] === '*' && sql[i + 1] === '/')) i++;
      i += 2;
      out += ' ';
      continue;
    }

    // Single-quoted string literal (handle '' escape)
    if (ch === "'") {
      i++;
      while (i < len) {
        if (sql[i] === "'" && sql[i + 1] === "'") {
          i += 2;
        } else if (sql[i] === "'") {
          i++;
          break;
        } else {
          i++;
        }
      }
      out += "''";
      continue;
    }

    // Dollar-quoted string literal ($tag$...$tag$)
    if (ch === '$') {
      const match = sql.slice(i).match(/^\$[A-Za-z_][A-Za-z0-9_]*\$|^\$\$/);
      if (match) {
        const tag = match[0];
        const end = sql.indexOf(tag, i + tag.length);
        i = end === -1 ? len : end + tag.length;
        out += "''";
        continue;
      }
    }

    out += ch;
    i++;
  }

  return out;
}

export function validateHostedVerification(rootDir) {
  const errors = [];

  for (const rel of REQUIRED_FILES) {
    const full = path.join(rootDir, rel);
    if (!fs.existsSync(full)) {
      errors.push(`Missing required file: ${rel}`);
    }
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  const read = (rel) => fs.readFileSync(path.join(rootDir, rel), 'utf8');
  const checkDSql = read('docs/hosted-verification/check-d-permissions-auth.sql');
  const dbVerSql = read('docs/hosted-verification/01-database-verification.sql');
  const evidenceMd = read('docs/hosted-verification/05-evidence-and-signoff.md');
  const releaseMd = read('docs/RELEASE_READINESS.md');

  // 1. Check D RPCs, tables, policies, and PUBLIC ACL handling
  for (const rpc of EXPECTED_RPCS) {
    if (!checkDSql.includes(`'${rpc}'`)) {
      errors.push(`check-d-permissions-auth.sql missing RPC: ${rpc}`);
    }
  }
  for (const tbl of EXPECTED_TABLES) {
    if (!checkDSql.includes(`'${tbl}'`)) {
      errors.push(`check-d-permissions-auth.sql missing table: ${tbl}`);
    }
  }
  for (const pol of EXPECTED_POLICIES) {
    if (!checkDSql.includes(`'${pol}'`)) {
      errors.push(`check-d-permissions-auth.sql missing RLS policy: ${pol}`);
    }
  }
  if (!checkDSql.includes('grantee = 0')) {
    errors.push('check-d-permissions-auth.sql must check PUBLIC ACL via grantee = 0');
  }
  if (/has_(function|table)_privilege\s*\(\s*'public'/i.test(checkDSql)) {
    errors.push("check-d-permissions-auth.sql must not pass 'public' to has_*_privilege()");
  }

  // 2. Read-only SQL static check (outside comments & string literals)
  const mutatingRe =
    /\b(INSERT|UPDATE|DELETE|TRUNCATE|GRANT|REVOKE|ALTER|CREATE|DROP|DO|CALL|COPY|MERGE)\b|\bSELECT\b[\s\S]*\bINTO\b|\bSET\s+(?:LOCAL\s+)?(?:ROLE|SESSION\s+AUTHORIZATION)\b/i;
  for (const [name, sql] of [
    ['check-d-permissions-auth.sql', checkDSql],
    ['01-database-verification.sql', dbVerSql],
  ]) {
    const stripped = stripSqlCommentsAndStrings(sql);
    const statements = stripped.split(';');
    for (const stmt of statements) {
      const trimmed = stmt.trim();
      if (!trimmed) continue;
      if (mutatingRe.test(trimmed)) {
        errors.push(`${name} contains potential mutating SQL statement: ${trimmed.slice(0, 60)}`);
      }
    }
  }

  // 3. No .env or service_role secret references in hosted-verification docs
  for (const rel of REQUIRED_FILES.filter((f) => f.startsWith('docs/hosted-verification/'))) {
    const content = read(rel);
    if (/\.env\b|SUPABASE_SERVICE_ROLE_KEY/i.test(content)) {
      errors.push(`${rel} must not reference .env or SUPABASE_SERVICE_ROLE_KEY`);
    }
  }

  // 4. Evidence template & Release Readiness consistency
  for (const checkId of ['A.', 'B.', 'C.', 'D.']) {
    if (!evidenceMd.includes(checkId)) {
      errors.push(`05-evidence-and-signoff.md missing check ${checkId}`);
    }
    if (!releaseMd.includes(checkId)) {
      errors.push(`docs/RELEASE_READINESS.md missing check ${checkId}`);
    }
  }
  for (const field of ['PASS', 'FAIL', 'NOT VERIFIED', 'NOT APPLICABLE', 'Reviewer Sign-off']) {
    if (!evidenceMd.includes(field)) {
      errors.push(`05-evidence-and-signoff.md missing required field: ${field}`);
    }
  }
  if (!releaseMd.includes('CONDITIONAL RELEASE')) {
    errors.push('docs/RELEASE_READINESS.md must state CONDITIONAL RELEASE while hosted checks are NOT VERIFIED');
  }

  // 5. Staging documentation & migration sequence checks
  const stagingGuide = read('docs/STAGING_SETUP_GUIDE.md');
  for (const envVar of ['VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY']) {
    if (!stagingGuide.includes(envVar)) {
      errors.push(`docs/STAGING_SETUP_GUIDE.md missing env var documentation: ${envVar}`);
    }
  }
  for (const mig of EXPECTED_MIGRATIONS) {
    if (!fs.existsSync(path.join(rootDir, 'supabase/migrations', mig))) {
      errors.push(`Missing expected migration: supabase/migrations/${mig}`);
    }
  }

  return { ok: errors.length === 0, errors };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const result = validateHostedVerification(process.cwd());
  if (!result.ok) {
    console.error('Hosted verification artifact validation FAILED:');
    for (const err of result.errors) {
      console.error(`  - ${err}`);
    }
    process.exit(1);
  }
  console.log(`Hosted verification artifact validation PASSED (all ${REQUIRED_FILES.length} artifacts verified).`);
}
