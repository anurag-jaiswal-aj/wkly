import {
  buildTemplateInstantiationPlan,
  createTemplateFromTask,
  deleteTaskTemplate,
  getTaskTemplatesStorageKey,
  loadTaskTemplates,
  saveTaskTemplates,
  upsertTaskTemplate,
} from './taskTemplates'

function assertEqual<T>(actual: T, expected: T, message: string) {
  if (actual !== expected) {
    throw new Error(`Assertion failed: ${message}. Expected ${String(expected)}, got ${String(actual)}`)
  }
}

function createMemoryStorage() {
  const map = new Map<string, string>()
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v)
    },
  }
}

console.log('=== Task Templates Unit Tests ===')

// 1. User-scoped persistence, schema version, and malformed data
const storage = createMemoryStorage()
const keyA = getTaskTemplatesStorageKey('user-a')
const keyB = getTaskTemplatesStorageKey('user-b')

const tpl1 = createTemplateFromTask(
  {
    title: 'Weekly Review',
    description: 'Review goals',
    priority: 'high',
    subtasks: [
      { id: 'old-sub-1', task_id: 'old-task', title: 'Clear inbox', completed: true, order_index: 0 },
      { id: 'old-sub-2', task_id: 'old-task', title: 'Plan week', completed: true, order_index: 1 },
    ],
    tags: [],
  },
  'Weekly Review Template',
  45,
  '2026-12-16T00:00:00Z'
)

saveTaskTemplates(storage, keyA, [tpl1])
assertEqual(loadTaskTemplates(storage, keyA).length, 1, 'User A loads 1 template')
assertEqual(loadTaskTemplates(storage, keyB).length, 0, 'User B isolated from User A')
assertEqual(loadTaskTemplates({ getItem: () => '{bad' }, keyA).length, 0, 'Malformed JSON returns []')
assertEqual(
  loadTaskTemplates({ getItem: () => JSON.stringify({ version: 99, templates: [tpl1] }) }, keyA).length,
  0,
  'Unsupported version returns []'
)
console.log('[PASS] 1. User-scoped persistence, schema version, and malformed data')

// 2. Upsert & delete operations
const updated = upsertTaskTemplate([tpl1], { ...tpl1, name: 'Renamed Review' })
assertEqual(updated.length, 1, 'Upsert updates in place')
assertEqual(updated[0].name, 'Renamed Review', 'Name updated')
assertEqual(deleteTaskTemplate(updated, tpl1.id).length, 0, 'Delete removes template')
console.log('[PASS] 2. Upsert & delete operations')

// 3. Instantiation plan: fresh order, reset completion, dayOffset, and estimates
const multiStep = {
  ...tpl1,
  items: [
    ...tpl1.items,
    {
      title: 'Follow-up',
      description: null,
      priority: 'low' as const,
      estimatedMinutes: 15,
      tagIds: [],
      subtasks: [],
      order_index: 1,
      dayOffset: 2,
    },
  ],
}
const plan = buildTemplateInstantiationPlan(
  multiStep,
  '2026-12-16',
  [{ date: '2026-12-16', order_index: 3 }],
  []
)
assertEqual(plan.length, 2, '2 tasks in instantiation plan')
assertEqual(plan[0].resolvedDate, '2026-12-16', 'Step 1 on target date')
assertEqual(plan[0].taskPayload.completed, false, 'Task completion reset to false')
assertEqual(plan[0].taskPayload.order_index, 4, 'Order index follows existing tasks')
assertEqual(plan[0].subtasksPayload[0].completed, false, 'Subtask completion reset to false')
assertEqual(plan[0].estimatedMinutes, 45, 'Estimate preserved')
assertEqual(plan[1].resolvedDate, '2026-12-18', 'Step 2 resolves dayOffset=2')
console.log('[PASS] 3. Instantiation plan: fresh order, reset completion, dayOffset, and estimates')

// 4. Invalid / empty target date returns empty plan instead of throwing RangeError
assertEqual(buildTemplateInstantiationPlan(multiStep, '', [], []).length, 0, 'Empty target date returns []')
assertEqual(buildTemplateInstantiationPlan(multiStep, 'not-a-date', [], []).length, 0, 'Invalid target date returns []')
console.log('[PASS] 4. Empty or invalid target date returns empty plan safely')

console.log('\nAll 4 task templates tests passed!')
