import { reconcileTasksWithPending } from './taskReconciliation'
import type { Task } from '@/types'
import type { OfflineQueueItem } from '@/hooks/useOfflineQueue'

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(msg)
}

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: 'task-1',
    user_id: 'user-1',
    title: 'Server title',
    description: null,
    date: '2026-12-23',
    completed: false,
    order_index: 0,
    reminder_time: null,
    reminder_enabled: false,
    recurrence: null,
    recurrence_parent_id: null,
    created_at: '2026-12-23T00:00:00Z',
    version: 1,
    ...overrides,
  }
}

const alwaysInScope = () => true

// 1. Preserves pending offline create across snapshot replacement
{
  const queue: OfflineQueueItem[] = [
    {
      id: 'q1',
      action: 'create',
      table: 'tasks',
      data: { p_task: { id: 'temp-1', user_id: 'user-1', title: 'Offline task', date: '2026-12-23' } },
      timestamp: 1000,
      retryCount: 0,
      status: 'pending',
    },
  ]
  const res = reconcileTasksWithPending([makeTask()], queue, {}, [], alwaysInScope)
  assert(res.length === 2, 'Expected 2 tasks')
  assert(res.some((t) => t.id === 'temp-1' && t.title === 'Offline task'), 'Expected temp-1 preserved')
  console.log('[PASS] 1. Snapshot preserves pending offline create')
}

// 2. Preserves pending offline update and backoff item without overwriting with server snapshot
{
  const queue: OfflineQueueItem[] = [
    {
      id: 'q2',
      action: 'update',
      table: 'tasks',
      data: { p_id: 'task-1', p_expected_version: 1, p_patch: { title: 'Edited offline' } },
      timestamp: 1000,
      retryCount: 1,
      nextRetryAt: Date.now() + 5000,
      status: 'pending',
    },
  ]
  const res = reconcileTasksWithPending([makeTask({ title: 'Server title' })], queue, {}, [], alwaysInScope)
  assert(res[0].title === 'Edited offline', 'Expected offline edit preserved')
  console.log('[PASS] 2. Snapshot preserves pending offline update during backoff')
}

// 3. Failed conflict items are NOT overlaid so PT409 conflict UI sees serverTask
{
  const queue: OfflineQueueItem[] = [
    {
      id: 'q3',
      action: 'update',
      table: 'tasks',
      data: { p_id: 'task-1', p_expected_version: 1, p_patch: { title: 'Conflicted local' } },
      timestamp: 1000,
      retryCount: 0,
      status: 'failed',
      failureReason: 'conflict',
    },
  ]
  const res = reconcileTasksWithPending([makeTask({ title: 'Server winner', version: 2 })], queue, {}, [], alwaysInScope)
  assert(res[0].title === 'Server winner', 'Expected server title')
  assert(res[0].version === 2, 'Expected server version 2')
  console.log('[PASS] 3. Failed conflict items do not mask serverTask')
}

// 4. Queued delete prevents server snapshot from resurrecting deleted task
{
  const queue: OfflineQueueItem[] = [
    {
      id: 'q4',
      action: 'delete',
      table: 'tasks',
      data: { p_id: 'task-1', p_expected_version: 1 },
      timestamp: 1000,
      retryCount: 0,
      status: 'pending',
    },
  ]
  const res = reconcileTasksWithPending([makeTask()], queue, {}, [], alwaysInScope)
  assert(res.length === 0, 'Expected deleted task excluded')
  console.log('[PASS] 4. Queued delete prevents resurrection on snapshot')
}

console.log('All 4 taskReconciliation unit tests passed!')
