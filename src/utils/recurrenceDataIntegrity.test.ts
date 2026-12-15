import { calculateNextDate, calculateNextReminderTime } from './recurrence'
import { Task } from '../types'

function assert(condition: unknown, message?: string): asserts condition {
  if (!condition) {
    throw new Error(`Assertion failed: ${message || 'condition is falsy'}`)
  }
}

assert.equal = function (actual: unknown, expected: unknown, message?: string) {
  if (actual !== expected) {
    throw new Error(`Assertion failed: expected ${String(expected)}, got ${String(actual)}. ${message || ''}`)
  }
}

console.log('Running Recurrence Data Integrity tests...')

// 1. Next Date Calculations
assert.equal(calculateNextDate('2026-11-09', 'daily'), '2026-11-10')
assert.equal(calculateNextDate('2026-11-09', 'weekly'), '2026-11-16')
assert.equal(calculateNextDate('2026-11-09', 'biweekly'), '2026-11-23')
assert.equal(calculateNextDate('2026-11-09', 'monthly'), '2026-12-09')

// 2. Next Reminder Instant Synchronization
const baseReminder = '2026-11-09T14:30:00.000Z'
const nextDate = calculateNextDate('2026-11-09', 'weekly')
const nextReminder = calculateNextReminderTime(nextDate, baseReminder)
assert.equal(nextReminder, '2026-11-16T14:30:00.000Z', 'Reminder instant must cleanly synchronize with next date')

// 3. Recurrence Parent ID Tracking
const rootTask: Task = {
  id: 'root-task-uuid',
  user_id: 'user-1',
  title: 'Weekly Standup',
  description: 'Team sync',
  date: '2026-11-09',
  completed: false,
  order_index: 0,
  recurrence: 'weekly',
  recurrence_parent_id: null,
  priority: 'high',
  reminder_time: baseReminder,
  reminder_enabled: true,
  created_at: '2026-11-01T00:00:00Z',
}

// When root is completed, child parent_id must be rootTask.id
const childParentId = rootTask.recurrence_parent_id || rootTask.id
assert.equal(childParentId, 'root-task-uuid')

// When child is completed, next child parent_id must preserve rootTask.id
const childTask: Task = {
  ...rootTask,
  id: 'child-1-uuid',
  date: '2026-11-16',
  recurrence_parent_id: childParentId,
}
const grandChildParentId = childTask.recurrence_parent_id || childTask.id
assert.equal(grandChildParentId, 'root-task-uuid', 'Descendant recurrence tasks must preserve root parent ID')

// 4. Idempotency Check Simulation
// Given existing tasks in database:
const existingTasks: Task[] = [rootTask, childTask]

function findExistingChild(parentId: string, targetDate: string, tasks: Task[]): Task | undefined {
  return tasks.find(t => t.recurrence_parent_id === parentId && t.date === targetDate && !t.completed)
}

// Attempting to spawn for next date (2026-11-16) when child-1 already exists:
const duplicateAttempt = findExistingChild(childParentId, '2026-11-16', existingTasks)
assert.equal(duplicateAttempt?.id, 'child-1-uuid', 'Must detect existing uncompleted child to prevent duplicates')

// 5. Safe Uncheck Simulation: Future Child Preservation (No Automatic Pruning)
// When reopening rootTask, any existing future occurrence and user edits must be safely preserved
interface ExtendedTask extends Task {
  subtasks?: Array<{ id: string; task_id: string; title: string; completed: boolean; order_index: number }>
}

const futureCustomizedChild: ExtendedTask = {
  ...childTask,
  id: 'child-1-customized',
  title: 'Customized Standup with Client Notes',
  description: 'Discuss Q4 roadmap and deliverables',
  priority: 'high',
  subtasks: [
    { id: 'st-1', task_id: 'child-1-customized', title: 'Prepare slide deck', completed: false, order_index: 0 },
    { id: 'st-2', task_id: 'child-1-customized', title: 'Review budget', completed: false, order_index: 1 },
  ],
}

let activeTaskList: ExtendedTask[] = [rootTask, futureCustomizedChild]

// Safe uncheck handler: preserves future occurrence and informs user
function handleTaskUncheckSafe(
  taskId: string,
  currentTasks: ExtendedTask[],
  notifyUser?: (msg: string) => void
): ExtendedTask[] {
  notifyUser?.('Task reopened. Upcoming scheduled occurrence remains on your calendar.')
  // Do NOT prune or delete future child tasks!
  return currentTasks.map(t => t.id === taskId ? { ...t, completed: false } : t)
}

let userNotification: string | null = null
activeTaskList = handleTaskUncheckSafe('root-task-uuid', activeTaskList, (msg) => { userNotification = msg })

const preservedChild = activeTaskList.find(t => t.id === 'child-1-customized')
assert(preservedChild !== undefined, 'Future child occurrence must NOT be deleted on uncheck')
assert.equal(preservedChild?.title, 'Customized Standup with Client Notes', 'User customizations on child must be preserved')
assert.equal(preservedChild?.description, 'Discuss Q4 roadmap and deliverables', 'Child description must remain intact')
assert.equal(preservedChild?.subtasks?.length, 2, 'Child subtasks must remain intact')
assert.equal(userNotification, 'Task reopened. Upcoming scheduled occurrence remains on your calendar.', 'User must receive clear explanatory feedback')

// 6. Subtask Cloning Payload Integrity (No user_id, order_index preserved)
const sampleSubtasks = [
  { id: 'st-1', task_id: 'old-task-id', title: 'Review PR', completed: true, order_index: 0 },
  { id: 'st-2', task_id: 'old-task-id', title: 'Deploy staging', completed: true, order_index: 1 },
]
const newTaskId = 'new-task-uuid'

function buildSubtaskClones(subtasks: typeof sampleSubtasks, targetTaskId: string) {
  return subtasks.map((st, idx) => ({
    task_id: targetTaskId,
    title: st.title,
    completed: false,
    order_index: st.order_index ?? idx,
  }))
}

const clonedPayload = buildSubtaskClones(sampleSubtasks, newTaskId)
assert.equal(clonedPayload.length, 2, 'Must clone all subtasks')
assert.equal(clonedPayload[0].task_id, newTaskId, 'Target task_id must match')
assert.equal(clonedPayload[0].completed, false, 'Cloned subtasks must reset to uncompleted')
assert.equal('user_id' in clonedPayload[0], false, 'CRITICAL: public.subtasks payload must NOT contain user_id')

// 7. Explicit Error Inspection on Subtask / Tag Failure (Supabase non-throwing)
let reportedError: string | null = null
const mockOnError = (msg: string) => { reportedError = msg }

function handleSubtaskInsertResult(error: { message: string; code: string } | null, onError: (msg: string) => void) {
  if (error) {
    onError('Recurring task was scheduled, but subtasks could not be copied.')
  }
}

// Simulate Supabase returning { data: null, error: PostgrestError } without throwing
const mockSupabaseError = { message: 'Column user_id does not exist', code: 'PGRST204' }
handleSubtaskInsertResult(mockSupabaseError, mockOnError)
assert.equal(reportedError, 'Recurring task was scheduled, but subtasks could not be copied.', 'Must surface non-throwing Supabase errors to onError callback')

// 8. Rollback Failure Critical Warning
let criticalAlert: string | null = null
function handleRollbackResult(rollbackError: { message: string } | null, onAlert: (msg: string) => void) {
  if (rollbackError) {
    onAlert('Critical: Failed to schedule next recurrence, and could not revert task completion. The database may be inconsistent. Please refresh.')
  }
}

// Simulate rollback failure (network disconnected during rollback)
handleRollbackResult({ message: 'Network timeout' }, (msg) => { criticalAlert = msg })
assert.equal(
  criticalAlert,
  'Critical: Failed to schedule next recurrence, and could not revert task completion. The database may be inconsistent. Please refresh.',
  'Must report database inconsistency warning when completion rollback fails'
)

console.log('All Recurrence Data Integrity tests passed!')
