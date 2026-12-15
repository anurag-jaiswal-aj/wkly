/**
 * Unit tests for Wkly Ephemeral Database Target and Guard Validation Logic
 * File: src/lib/ephemeralHarnessGuards.test.ts
 *
 * Verifies that target classification, port whitelisting, host restriction,
 * and data directory safety checks fail closed on any untrusted or ambiguous input.
 */

interface EphemeralTargetParams {
  host: string;
  port: number | string;
  database: string;
  dataDirectory: string;
  canary: string;
  clusterToken: string;
}

interface ValidationResult {
  valid: boolean;
  error?: string;
}

const FORBIDDEN_PORT = 5432;
const EXPECTED_PORT = 54329;
const EXPECTED_HOST = '127.0.0.1';
const EXPECTED_DB = 'wkly_test';
const FORBIDDEN_DATADIR_PREFIX = '/opt/homebrew';

export function validateEphemeralTarget(
  params: EphemeralTargetParams,
  expectedDataDir: string,
  expectedClusterToken: string
): ValidationResult {
  const portNum = typeof params.port === 'string' ? parseInt(params.port, 10) : params.port;

  // 1. Port 5432 is strictly forbidden
  if (portNum === FORBIDDEN_PORT) {
    return { valid: false, error: 'Refusing forbidden port 5432 (host cluster is protected)' };
  }

  // 2. Port must match exactly 54329
  if (portNum !== EXPECTED_PORT) {
    return { valid: false, error: `Port mismatch: expected ${EXPECTED_PORT}, got ${portNum}` };
  }

  // 3. Host must be strictly 127.0.0.1
  if (params.host !== EXPECTED_HOST) {
    return { valid: false, error: `Host mismatch: expected ${EXPECTED_HOST}, got ${params.host}` };
  }

  // 4. Database must be exactly wkly_test
  if (params.database !== EXPECTED_DB) {
    return { valid: false, error: `Database mismatch: expected ${EXPECTED_DB}, got ${params.database}` };
  }

  // 5. Data directory cannot be in /opt/homebrew
  if (params.dataDirectory.startsWith(FORBIDDEN_DATADIR_PREFIX)) {
    return { valid: false, error: `Data directory matches forbidden host path: ${params.dataDirectory}` };
  }

  // 6. Data directory must match expected temporary path
  if (params.dataDirectory !== expectedDataDir) {
    return { valid: false, error: `Data directory mismatch: expected ${expectedDataDir}, got ${params.dataDirectory}` };
  }

  // 7. Data directory must reside in approved temporary storage (/tmp/, /var/folders/, /private/tmp/, /private/var/folders/)
  const isApprovedTemp =
    params.dataDirectory.startsWith('/tmp/') ||
    params.dataDirectory.startsWith('/var/folders/') ||
    params.dataDirectory.startsWith('/private/tmp/') ||
    params.dataDirectory.startsWith('/private/var/folders/');
  if (!isApprovedTemp) {
    return { valid: false, error: `Data directory is not in temporary storage: ${params.dataDirectory}` };
  }

  // 8. Canary must equal 'true'
  if (params.canary !== 'true') {
    return { valid: false, error: `Canary mismatch: expected 'true', got '${params.canary}'` };
  }

  // 9. Cluster token must match expected token
  if (!params.clusterToken || params.clusterToken !== expectedClusterToken) {
    return { valid: false, error: `Cluster token mismatch: expected ${expectedClusterToken}, got ${params.clusterToken}` };
  }

  return { valid: true };
}

// ------------------------------------------------------------------------------
// Test Runner
// ------------------------------------------------------------------------------
let testsRun = 0;
let testsPassed = 0;

function assert(condition: boolean, message: string) {
  testsRun++;
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
  testsPassed++;
  console.log(`  [PASS] ${message}`);
}

console.log('==================================================');
console.log(' Wkly Ephemeral Database Target Guard Unit Tests');
console.log('==================================================');

const validMock: EphemeralTargetParams = {
  host: '127.0.0.1',
  port: 54329,
  database: 'wkly_test',
  dataDirectory: '/tmp/wkly_pgdata_abcdef',
  canary: 'true',
  clusterToken: 'token_12345',
};

// Test 1: Valid configuration passes
const res1 = validateEphemeralTarget(validMock, '/tmp/wkly_pgdata_abcdef', 'token_12345');
assert(res1.valid === true, 'Valid parameters pass validation');

// Test 2: Port 5432 is rejected
const res2 = validateEphemeralTarget({ ...validMock, port: 5432 }, '/tmp/wkly_pgdata_abcdef', 'token_12345');
assert(!res2.valid && Boolean(res2.error?.includes('Refusing forbidden port 5432')), 'Port 5432 is rejected');

// Test 3: Random other port is rejected
const res3 = validateEphemeralTarget({ ...validMock, port: 54322 }, '/tmp/wkly_pgdata_abcdef', 'token_12345');
assert(!res3.valid && Boolean(res3.error?.includes('Port mismatch')), 'Port 54322 is rejected');

// Test 4: Remote host is rejected
const res4 = validateEphemeralTarget({ ...validMock, host: 'db.supabase.co' }, '/tmp/wkly_pgdata_abcdef', 'token_12345');
assert(!res4.valid && Boolean(res4.error?.includes('Host mismatch')), 'Remote host db.supabase.co is rejected');

// Test 5: Localhost hostname (instead of 127.0.0.1) is rejected to avoid socket/IPv6 ambiguity
const res5 = validateEphemeralTarget({ ...validMock, host: 'localhost' }, '/tmp/wkly_pgdata_abcdef', 'token_12345');
assert(!res5.valid && Boolean(res5.error?.includes('Host mismatch')), 'Hostname "localhost" is rejected in favor of explicit 127.0.0.1');

// Test 6: Wrong database is rejected
const res6 = validateEphemeralTarget({ ...validMock, database: 'production' }, '/tmp/wkly_pgdata_abcdef', 'token_12345');
assert(!res6.valid && Boolean(res6.error?.includes('Database mismatch')), 'Wrong database name is rejected');

// Test 7: Homebrew data directory is rejected
const res7 = validateEphemeralTarget(
  { ...validMock, dataDirectory: '/opt/homebrew/var/postgresql@16' },
  '/opt/homebrew/var/postgresql@16',
  'token_12345'
);
assert(!res7.valid && Boolean(res7.error?.includes('forbidden host path')), 'Homebrew data directory is rejected');

// Test 8: Data directory mismatch is rejected
const res8 = validateEphemeralTarget(validMock, '/tmp/different_dir', 'token_12345');
assert(!res8.valid && Boolean(res8.error?.includes('Data directory mismatch')), 'Data directory mismatch is rejected');

// Test 9: Non-temp directory is rejected
const res9 = validateEphemeralTarget(
  { ...validMock, dataDirectory: '/Users/anurag/pgdata' },
  '/Users/anurag/pgdata',
  'token_12345'
);
assert(!res9.valid && Boolean(res9.error?.includes('not in temporary storage')), 'Non-temporary directory is rejected');

// Test 10: Missing or false canary is rejected
const res10a = validateEphemeralTarget({ ...validMock, canary: '' }, '/tmp/wkly_pgdata_abcdef', 'token_12345');
assert(!res10a.valid && Boolean(res10a.error?.includes('Canary mismatch')), 'Empty canary is rejected');

const res10b = validateEphemeralTarget({ ...validMock, canary: 'false' }, '/tmp/wkly_pgdata_abcdef', 'token_12345');
assert(!res10b.valid && Boolean(res10b.error?.includes('Canary mismatch')), 'False canary is rejected');

// Test 11: Cluster token mismatch is rejected
const res11 = validateEphemeralTarget({ ...validMock, clusterToken: 'wrong_token' }, '/tmp/wkly_pgdata_abcdef', 'token_12345');
assert(!res11.valid && Boolean(res11.error?.includes('Cluster token mismatch')), 'Cluster token mismatch is rejected');

// Test 12: macOS canonical paths in /private/var/folders/ and /private/tmp/ pass validation
const res12a = validateEphemeralTarget(
  { ...validMock, dataDirectory: '/private/tmp/wkly_pgdata_abcdef' },
  '/private/tmp/wkly_pgdata_abcdef',
  'token_12345'
);
assert(res12a.valid === true, 'macOS canonical path /private/tmp/... passes validation');

const res12b = validateEphemeralTarget(
  { ...validMock, dataDirectory: '/private/var/folders/zz/abc123_wkly/T/pgdata' },
  '/private/var/folders/zz/abc123_wkly/T/pgdata',
  'token_12345'
);
assert(res12b.valid === true, 'macOS canonical path /private/var/folders/... passes validation');

console.log('==================================================');
console.log(` RESULTS: All ${testsPassed} / ${testsRun} target guard tests passed!`);
console.log('==================================================');
