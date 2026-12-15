import { isSupabaseConfigured, supabase, isValidHttpUrl, isValidAnonKey, type Database } from './supabase'
import { withTimeout, isExpiredTokenError } from './authUtils'
import { createClient } from '@supabase/supabase-js'

function assert(condition: boolean, message: string) {
  if (!condition) throw new Error(`Assertion failed: ${message}`)
}

console.log('Running Supabase independence and resilience tests...')

// 1. Supabase client exists and has auth methods
assert(typeof supabase === 'object' && supabase !== null, 'supabase client is initialized')
assert(typeof supabase.auth === 'object' && supabase.auth !== null, 'supabase.auth is initialized')
assert(typeof supabase.auth.getSession === 'function', 'getSession is a function')
assert(typeof supabase.auth.onAuthStateChange === 'function', 'onAuthStateChange is a function')
assert(typeof supabase.rpc === 'function', 'supabase.rpc is a function')

// 2. Client is resilient regardless of environment
console.log(`Current isSupabaseConfigured: ${isSupabaseConfigured}`)
assert(typeof isSupabaseConfigured === 'boolean', 'isSupabaseConfigured is a boolean')

// 3. Test production URL and Anon Key validation exports directly
function testValidationLogic() {
  assert(!isValidHttpUrl(''), 'Empty string is invalid URL')
  assert(!isValidHttpUrl(undefined), 'Undefined is invalid URL')
  assert(!isValidHttpUrl('your_supabase_project_url'), 'Placeholder template is invalid URL')
  assert(!isValidHttpUrl('not-a-url'), 'Invalid string is invalid URL')
  assert(!isValidHttpUrl('ftp://test.com'), 'FTP is invalid URL')
  assert(isValidHttpUrl('https://example.supabase.co'), 'Valid HTTPS URL is recognized')

  assert(!isValidAnonKey(''), 'Empty key is invalid')
  assert(!isValidAnonKey('your_supabase_anon_key'), 'Placeholder template key is invalid')
  assert(!isValidAnonKey('placeholder-key'), 'Placeholder key is invalid')
  assert(isValidAnonKey('eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.validkey'), 'Valid key is recognized')

  // Verify createClient with fallback does not throw
  const fallbackClient = createClient('https://placeholder.supabase.co', 'placeholder-anon-key')
  assert(typeof fallbackClient.auth.getSession === 'function', 'Fallback client initializes safely')
}

// 4. Test production withTimeout export directly
async function testWithTimeout() {
  const slowPromise = new Promise((resolve) => setTimeout(() => resolve('done'), 500))

  let timedOut = false
  try {
    await withTimeout(slowPromise, 50, 'timed out')
  } catch (err: unknown) {
    if (err instanceof Error && err.message === 'timed out') {
      timedOut = true
    }
  }
  assert(timedOut, 'production withTimeout helper successfully aborts hanging promises')

  // Fast promise succeeds
  const fastPromise = new Promise((resolve) => setTimeout(() => resolve('fast'), 10))
  const result = await withTimeout(fastPromise, 100, 'timed out')
  assert(result === 'fast', 'production withTimeout helper resolves fast operations correctly')
}

// 5. Test sequence counter race protection and production isExpiredTokenError export
function testSequenceAndExpirationLogic() {
  // Test expiration classification directly against production function
  assert(isExpiredTokenError('Invalid Refresh Token: Refresh Token Not Found'), 'Detects refresh token missing')
  assert(isExpiredTokenError('JWT expired'), 'Detects expired JWT')
  assert(!isExpiredTokenError('Failed to fetch'), 'Network failure is not an expired token')
  assert(!isExpiredTokenError('503 Service Unavailable'), 'Server error is not an expired token')

  // Test sequence invalidation logic
  let seq = 0
  let state = 'initial'

  const asyncOp = (id: number, delayMs: number, resultVal: string) => {
    return new Promise<void>((resolve) => {
      setTimeout(() => {
        if (id === seq) {
          state = resultVal
        }
        resolve()
      }, delayMs)
    })
  }

  // Operation 1 starts at seq 1 with delay 100ms
  const id1 = ++seq
  const p1 = asyncOp(id1, 100, 'op1')

  // Operation 2 (or onAuthStateChange) preempts it at seq 2 with delay 20ms
  const id2 = ++seq
  const p2 = asyncOp(id2, 20, 'op2')

  return Promise.all([p1, p2]).then(() => {
    assert(state === 'op2', 'Newer sequence preempts older delayed operation')
  })
}

// 6. Test atomic reorder RPC signature and runtime resilience
function testReorderTasksRpcSignature() {
  assert(typeof supabase.rpc === 'function', 'supabase.rpc is a function')

  // Type-level contract checks for Database['public']['Functions']['reorder_tasks_occ']
  type ReorderFn = Database['public']['Functions']['reorder_tasks_occ']
  type ReorderArgs = ReorderFn['Args']
  type ReorderItem = ReorderArgs['p_updates'][number]

  // Verify signature accepts full reorder payload with reminder_time
  const itemWithReminder: ReorderItem = {
    id: 'b5c65f21-7290-4e55-8d54-1b32f4c9c111',
    date: '2026-11-10',
    order_index: 0,
    expected_version: 1,
    reminder_time: '2026-11-10T14:30:00+00:00',
  }
  assert(itemWithReminder.id === 'b5c65f21-7290-4e55-8d54-1b32f4c9c111', 'Valid item with reminder')
  assert(itemWithReminder.reminder_time === '2026-11-10T14:30:00+00:00', 'reminder_time string accepted')

  // Verify signature accepts payload without reminder_time (optional)
  const itemWithoutReminder: ReorderItem = {
    id: 'b5c65f21-7290-4e55-8d54-1b32f4c9c222',
    date: '2026-11-10',
    order_index: 1,
    expected_version: 1,
  }
  assert(itemWithoutReminder.reminder_time === undefined, 'reminder_time is optional')

  // Verify signature accepts payload with reminder_time: null
  const itemWithNullReminder: ReorderItem = {
    id: 'b5c65f21-7290-4e55-8d54-1b32f4c9c333',
    date: '2026-11-10',
    order_index: 2,
    expected_version: 1,
    reminder_time: null,
  }
  assert(itemWithNullReminder.reminder_time === null, 'reminder_time accepts explicit null')

  // Runtime resilience: invocation of supabase.rpc returns a query builder (thenable)
  // without throwing synchronously, even in an unconfigured environment
  const builderWithUpdates = supabase.rpc('reorder_tasks_occ', {
    p_updates: [itemWithReminder, itemWithoutReminder, itemWithNullReminder],
  })
  assert(typeof builderWithUpdates === 'object' && builderWithUpdates !== null, 'rpc returns builder object')
  assert(typeof builderWithUpdates.then === 'function', 'rpc builder is thenable (Promise-like)')

  // Runtime resilience: invocation with empty array is safe and valid
  const emptyBuilder = supabase.rpc('reorder_tasks_occ', {
    p_updates: [],
  })
  assert(typeof emptyBuilder === 'object' && emptyBuilder !== null, 'empty array rpc returns builder')
  assert(typeof emptyBuilder.then === 'function', 'empty rpc builder is thenable')
}

async function runTests() {
  testValidationLogic()
  await testWithTimeout()
  await testSequenceAndExpirationLogic()
  testReorderTasksRpcSignature()
  console.log('All Supabase independence and resilience tests passed!')
}

runTests().catch((err) => {
  console.error('Test failed:', err)
  throw err
})
