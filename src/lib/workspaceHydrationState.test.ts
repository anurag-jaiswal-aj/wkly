import { DEMO_USER_ID } from './demoMode'
import {
  beginWorkspaceHydration,
  completeWorkspaceHydration,
  failWorkspaceHydration,
  getWorkspaceHydrationSnapshot,
  isWorkspaceReadyForUser,
  resetWorkspaceHydration,
} from './workspaceHydrationState'

const assert = {
  equal<T>(actual: T, expected: T, message?: string): void {
    if (actual !== expected) {
      throw new Error(message ?? `Expected ${String(expected)}, got ${String(actual)}`)
    }
  },
}

function runTests() {
  console.log('=== Workspace Hydration State & Lifecycle Tests ===')

  resetWorkspaceHydration()
  assert.equal(getWorkspaceHydrationSnapshot().status, 'NOT_STARTED')
  assert.equal(isWorkspaceReadyForUser('user-a'), false)
  console.log('[PASS] 1. Initial NOT_STARTED state blocks persistence')

  const epochA = beginWorkspaceHydration('user-a')
  assert.equal(getWorkspaceHydrationSnapshot().status, 'HYDRATING')
  assert.equal(isWorkspaceReadyForUser('user-a'), false)
  console.log('[PASS] 2. HYDRATING state blocks persistence before completion')

  assert.equal(completeWorkspaceHydration('user-a', epochA), true)
  assert.equal(getWorkspaceHydrationSnapshot().status, 'READY')
  assert.equal(isWorkspaceReadyForUser('user-a'), true)
  assert.equal(isWorkspaceReadyForUser('user-b'), false)
  assert.equal(isWorkspaceReadyForUser(DEMO_USER_ID), false)
  assert.equal(isWorkspaceReadyForUser(null), false)
  console.log('[PASS] 3. READY enables persistence only for active authenticated user')

  // User A logout -> User B login -> delayed User A completion must be ignored
  resetWorkspaceHydration('user-a')
  assert.equal(getWorkspaceHydrationSnapshot().status, 'NOT_STARTED')
  assert.equal(isWorkspaceReadyForUser('user-a'), false)

  const epochB = beginWorkspaceHydration('user-b')
  assert.equal(completeWorkspaceHydration('user-a', epochA), false)
  assert.equal(getWorkspaceHydrationSnapshot().status, 'HYDRATING')
  assert.equal(getWorkspaceHydrationSnapshot().userId, 'user-b')
  assert.equal(isWorkspaceReadyForUser('user-b'), false)

  assert.equal(completeWorkspaceHydration('user-b', epochB), true)
  assert.equal(isWorkspaceReadyForUser('user-b'), true)
  console.log('[PASS] 4. User switch and delayed previous-user completion are isolated')

  // Failed hydration must not enable persistence
  resetWorkspaceHydration('user-b')
  const epochFail = beginWorkspaceHydration('user-c')
  assert.equal(failWorkspaceHydration('user-c', epochFail, 'network error'), true)
  assert.equal(getWorkspaceHydrationSnapshot().status, 'FAILED')
  assert.equal(isWorkspaceReadyForUser('user-c'), false)
  console.log('[PASS] 5. Failed hydration blocks persistence')

  resetWorkspaceHydration()
  console.log('\nAll 5 workspace hydration state tests passed!')
}

runTests()
