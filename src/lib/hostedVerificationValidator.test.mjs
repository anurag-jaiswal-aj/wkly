import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { validateHostedVerification } from '../../scripts/validate-hosted-verification.mjs';

const tempDirs = [];

function createFixtureRepo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wkly-hv-test-'));
  tempDirs.push(dir);
  const srcRoot = process.cwd();
  const files = [
    'docs/RELEASE_READINESS.md',
    'docs/STAGING_SETUP_GUIDE.md',
    'docs/STAGING_CONFIGURATION_CHECKLIST.md',
    'docs/hosted-verification/01-database-verification.sql',
    'docs/hosted-verification/02-postgrest-conflict-test.md',
    'docs/hosted-verification/03-realtime-isolation-test.md',
    'docs/hosted-verification/04-permissions-and-auth-checklist.md',
    'docs/hosted-verification/05-evidence-and-signoff.md',
    'docs/hosted-verification/check-d-permissions-auth.sql',
    'supabase/migrations/001_initial_schema.sql',
    'supabase/migrations/002_add_task_columns.sql',
    'supabase/migrations/003_tags.sql',
    'supabase/migrations/004_realtime_publication.sql',
    'supabase/migrations/005_subtasks_realtime_and_compatibility.sql',
    'supabase/migrations/006_recurrence_tenant_isolation_and_realtime_subtasks.sql',
    'supabase/migrations/007_atomic_reorder_rpc.sql',
    'supabase/migrations/008_subtask_ownership_and_versioning.sql',
    'supabase/migrations/009_user_events_outbox.sql',
    'supabase/migrations/010_mutation_rpcs.sql',
    'supabase/migrations/011_revoke_direct_dml.sql',
    'supabase/migrations/012_revoke_user_event_counters_select.sql',
    'supabase/migrations/013_fix_recurrence_root_parent_and_idempotency.sql',
    'supabase/migrations/014_fix_priority_persistence.sql',
    'supabase/migrations/015_fix_account_delete_outbox_fk.sql',
    'supabase/migrations/016_enforce_tag_ownership_in_task_rpcs.sql',
    'supabase/migrations/017_outbox_sync_state_rpc.sql',
    'supabase/migrations/018_recurrence_preservation_and_rls_fix.sql',
    'supabase/migrations/019_reminder_persistence_and_tag_trigger_hardening.sql',
    'supabase/migrations/020_outbox_sync_state_fix.sql',
    'supabase/migrations/021_tags_realtime_and_task_version_sync.sql',
    'supabase/migrations/022_subtree_recurrence_detachment.sql',
    'supabase/migrations/023_recurrence_lifecycle_and_concurrency_hardening.sql',
    'supabase/migrations/024_tag_name_validation.sql',
    'supabase/migrations/025_mutation_idempotency.sql',
    'supabase/migrations/026_user_workspace_state.sql',
    'supabase/migrations/027_workspace_state_read_and_tombstone_guard.sql',
    'supabase/migrations/028_workspace_knowledge_hub_category.sql',
    'supabase/migrations/029_harden_workspace_state_rpcs.sql',
  ];
  for (const rel of files) {
    const dest = path.join(dir, rel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(path.join(srcRoot, rel), dest);
  }
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('validateHostedVerification', () => {
  it('passes on the current repository hosted verification artifacts', () => {
    const result = validateHostedVerification(process.cwd());
    assert.deepEqual(result.errors, []);
    assert.equal(result.ok, true);
  });

  it('fails when a required operator-kit file is missing', () => {
    const dir = createFixtureRepo();
    fs.unlinkSync(path.join(dir, 'docs/hosted-verification/check-d-permissions-auth.sql'));
    const result = validateHostedVerification(dir);
    assert.equal(result.ok, false);
    assert.equal(result.errors.some((e) => e.includes('check-d-permissions-auth.sql')), true);
  });

  it('fails when mutating SQL is introduced into Check D', () => {
    const dir = createFixtureRepo();
    const sqlPath = path.join(dir, 'docs/hosted-verification/check-d-permissions-auth.sql');
    fs.appendFileSync(sqlPath, '\nDROP TABLE public.tasks;\n');
    const result = validateHostedVerification(dir);
    assert.equal(result.ok, false);
    assert.equal(result.errors.some((e) => e.includes('mutating SQL')), true);
  });

  it('fails when CONDITIONAL RELEASE is removed from RELEASE_READINESS.md', () => {
    const dir = createFixtureRepo();
    const mdPath = path.join(dir, 'docs/RELEASE_READINESS.md');
    const content = fs.readFileSync(mdPath, 'utf8').replaceAll('CONDITIONAL RELEASE', 'APPROVED');
    fs.writeFileSync(mdPath, content);
    const result = validateHostedVerification(dir);
    assert.equal(result.ok, false);
    assert.equal(result.errors.some((e) => e.includes('CONDITIONAL RELEASE')), true);
  });

  it('fails when a required migration is missing', () => {
    const dir = createFixtureRepo();
    fs.unlinkSync(path.join(dir, 'supabase/migrations/012_revoke_user_event_counters_select.sql'));
    const result = validateHostedVerification(dir);
    assert.equal(result.ok, false);
    assert.equal(result.errors.some((e) => e.includes('012_revoke_user_event_counters_select.sql')), true);
  });

  it('blocks CTE, DO, CALL, COPY, SELECT INTO, and SET ROLE mutating SQL bypasses', () => {
    const bypasses = [
      'WITH d AS (DELETE FROM public.tasks RETURNING *) SELECT * FROM d;',
      'DO $$ BEGIN PERFORM 1; END $$;',
      'CALL public.some_proc();',
      'SELECT * INTO public.tmp_tasks FROM public.tasks;',
      "COPY public.tasks TO '/tmp/out.csv';",
      'SET ROLE postgres;',
      "SELECT 'safe;--notcomment'; DROP TABLE public.tasks;",
    ];
    for (const snippet of bypasses) {
      const dir = createFixtureRepo();
      const sqlPath = path.join(dir, 'docs/hosted-verification/check-d-permissions-auth.sql');
      fs.appendFileSync(sqlPath, `\n${snippet}\n`);
      const result = validateHostedVerification(dir);
      assert.equal(result.ok, false, `Expected validator to reject: ${snippet}`);
      assert.equal(result.errors.some((e) => e.includes('mutating SQL')), true);
    }
  });

  it('ignores mutating keywords inside SQL string literals and comments', () => {
    const dir = createFixtureRepo();
    const sqlPath = path.join(dir, 'docs/hosted-verification/check-d-permissions-auth.sql');
    fs.appendFileSync(sqlPath, "\n-- DELETE FROM tasks;\nSELECT 'DROP TABLE tasks; UPDATE foo SET x=1';\n");
    const result = validateHostedVerification(dir);
    assert.equal(result.ok, true, `Expected safe literal/comment to pass, got: ${result.errors.join(', ')}`);
  });
});
