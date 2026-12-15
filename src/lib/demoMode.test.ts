import {
  DEMO_EMAIL,
  DEMO_PASSWORD,
  DEMO_USER_ID,
  isDemoModeAllowed,
  validateDemoCredentials,
  isDemoUser,
  createDemoSeedData,
} from './demoMode'

function assert(condition: boolean, message: string): void {
  if (!condition) throw new Error(`Assertion failed: ${message}`)
}

console.log('=== Local Demo Mode Unit Tests ===')

// 1. Production guard
assert(isDemoModeAllowed(false) === false, 'demo mode must be disabled when isDev=false')
assert(
  validateDemoCredentials(DEMO_EMAIL, DEMO_PASSWORD, false) === false,
  'demo credentials must be rejected when isDev=false'
)
console.log('[PASS] 1. Production guard blocks demo mode when isDev=false')

// 2. Valid & invalid credentials in dev
assert(isDemoModeAllowed(true) === true, 'demo mode allowed when isDev=true')
assert(validateDemoCredentials(DEMO_EMAIL, DEMO_PASSWORD, true) === true, 'valid demo credentials accepted')
assert(validateDemoCredentials('DEMO@WKLY.LOCAL', DEMO_PASSWORD, true) === true, 'case-insensitive email')
assert(validateDemoCredentials(DEMO_EMAIL, 'wrong', true) === false, 'wrong password rejected')
assert(validateDemoCredentials('other@wkly.local', DEMO_PASSWORD, true) === false, 'wrong email rejected')
console.log('[PASS] 2. Credential validation works in dev mode')

// 3. Demo user identity check
assert(isDemoUser({ id: DEMO_USER_ID }) === true, 'demo user recognized')
assert(isDemoUser({ id: 'real-user-123' }) === false, 'real user not treated as demo')
assert(isDemoUser(null) === false, 'null user not treated as demo')
console.log('[PASS] 3. Demo user identity isolation check works')

// 4. Deterministic seed dataset
const { tasks, tags } = createDemoSeedData(new Date('2026-12-05T12:00:00Z'))
assert(tasks.length >= 20, `expected >= 20 tasks, got ${tasks.length}`)
assert(tags.length >= 4, `expected >= 4 tags, got ${tags.length}`)
assert(tasks.some((t) => t.completed), 'includes completed tasks')
assert(tasks.some((t) => !t.completed), 'includes pending tasks')
assert(tasks.some((t) => t.recurrence && t.recurrence !== 'none'), 'includes recurring tasks')
assert(tasks.some((t) => (t.subtasks?.length ?? 0) > 0), 'includes tasks with subtasks')
console.log('[PASS] 4. Deterministic seed dataset includes 20+ tasks, tags, subtasks, and recurrence')

console.log('\nAll 4 local demo mode unit tests passed!')
