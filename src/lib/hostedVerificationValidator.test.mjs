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
});
