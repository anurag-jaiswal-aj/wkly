import type { Task } from '@/types'
import { computeWeeklyReviewSummary } from './weeklyReview'

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg)
}

function makeTask(overrides: Partial<Task> & Pick<Task, 'id' | 'title' | 'date'>): Task {
  return {
    user_id: 'user-1',
    description: null,
    completed: false,
    order_index: 0,
    created_at: '2026-12-14T09:00:00.000Z',
    version: 1,
    priority: null,
    recurrence: null,
    recurrence_parent_id: null,
    reminder_time: null,
    reminder_enabled: false,
    ...overrides,
  }
}

console.log('=== Weekly Review Unit Tests ===')

// 1. Empty week produces zeroed counts and no misleading highlights
{
  const summary = computeWeeklyReviewSummary([], [], [], new Date(2026, 11, 16), '2026-12-19')
  assert(summary.weekStartStr === '2026-12-14', `Expected Mon 2026-12-14, got ${summary.weekStartStr}`)
  assert(summary.weekEndStr === '2026-12-20', `Expected Sun 2026-12-20, got ${summary.weekEndStr}`)
  assert(summary.nextMondayStr === '2026-12-21', `Expected next Mon 2026-12-21, got ${summary.nextMondayStr}`)
  assert(summary.totalWeekTasks === 0 && summary.completionRate === 0, 'Empty week should be 0%')
  assert(summary.highlights.length === 0 && summary.attentionItems.length === 0, 'No synthetic messages for empty week')
  console.log('[PASS] 1. Empty week uses Monday-Sunday bounds with zeroed metrics')
}

// 2. Populated week deduplicates tasks, computes focus & highlights/attention accurately
{
  const tasks: Task[] = [
    makeTask({ id: 't1', title: 'RFC Review', date: '2026-12-15', completed: true, priority: 'high' }),
    makeTask({ id: 't1', title: 'RFC Review', date: '2026-12-15', completed: true, priority: 'high' }), // duplicate
    makeTask({ id: 't2', title: 'Deploy notes', date: '2026-12-18', completed: false, priority: 'high' }),
    makeTask({ id: 't3', title: 'Outside week', date: '2026-12-25', completed: true }),
  ]
  const overdue: Task[] = [
    makeTask({ id: 'o1', title: 'Old invoice', date: '2026-12-10', completed: false }),
    makeTask({ id: 'o2', title: 'Done old task', date: '2026-12-10', completed: true }),
  ]
  const focus = [
    { id: 'f1', date: '2026-12-15', completedAtMs: 1, durationSeconds: 1500, taskId: 't1' },
  ]
  const summary = computeWeeklyReviewSummary(tasks, overdue, focus, new Date(2026, 11, 18), '2026-12-19')
  assert(summary.totalWeekTasks === 2, `Expected 2 deduplicated week tasks, got ${summary.totalWeekTasks}`)
  assert(summary.completedTasks.length === 1 && summary.completionRate === 50, 'Expected 50% completion')
  assert(summary.highPriorityCompleted === 1 && summary.highPriorityTotal === 2, 'Expected 1/2 high priority')
  assert(summary.overdueTasks.length === 1 && summary.overdueTasks[0].id === 'o1', 'Expected 1 active overdue')
  assert(summary.focusSessions === 1 && summary.focusSeconds === 1500, 'Expected 1 focus session (1500s)')
  assert(summary.highlights.length === 3, 'Expected 3 factual highlights')
  assert(summary.attentionItems.length === 2, 'Expected 2 attention items')
  console.log('[PASS] 2. Populated week deduplicates tasks and summarizes focus/overdue accurately')
}

console.log('\nAll 2 weekly review unit tests passed!')
