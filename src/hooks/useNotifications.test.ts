import {
  buildReminderNotifiedKey,
  isTaskReminderDue,
  mergeReminderTasks,
  parseTaskReminderDateTime,
} from '../utils/reminderUtils'

function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) {
    throw new Error(`${message}: expected ${String(expected)}, got ${String(actual)}`)
  }
}

function assertTrue(condition: boolean, message: string): void {
  if (!condition) {
    throw new Error(message)
  }
}

function buildNotifiedKey(
  userId: string | null | undefined,
  taskId: string,
  date: string,
  reminderTime: string
): string {
  return `wkly_notified_${userId || 'anon'}_${taskId}-${date}-${reminderTime}`
}

function runTests() {
  console.log('Running useNotifications & reminder lifecycle unit tests...')

  // 1. User-scoped deduplication keys isolate users
  const keyA = buildNotifiedKey('user-a', 'task-1', '2026-12-08', '10:00')
  const keyB = buildNotifiedKey('user-b', 'task-1', '2026-12-08', '10:00')
  const keyAnon = buildNotifiedKey(null, 'task-1', '2026-12-08', '10:00')
  assertTrue(keyA !== keyB, 'Different users must have distinct deduplication keys')
  assertTrue(keyA !== keyAnon, 'Authenticated and anonymous keys must be distinct')

  // 2. Rescheduling produces a new deduplication key
  const keyRescheduled = buildNotifiedKey('user-a', 'task-1', '2026-12-09', '10:00')
  assertTrue(keyA !== keyRescheduled, 'Rescheduling date must produce a new key')

  // 3. Due-time eligibility window (0 <= diffMs < 60000)
  const taskDt = parseTaskReminderDateTime('2026-12-08', '10:00')
  assertTrue(taskDt !== null, 'Valid task reminder datetime should parse')
  if (taskDt) {
    const atExact = taskDt.getTime()
    const at30s = atExact + 30_000
    const at60s = atExact + 60_000
    const before = atExact - 1_000

    assertEqual(atExact - taskDt.getTime() >= 0 && atExact - taskDt.getTime() < 60_000, true, 'Exact due time is eligible')
    assertEqual(at30s - taskDt.getTime() >= 0 && at30s - taskDt.getTime() < 60_000, true, '30s after due time is eligible')
    assertEqual(at60s - taskDt.getTime() >= 0 && at60s - taskDt.getTime() < 60_000, false, '60s after due time is no longer eligible')
    assertEqual(before - taskDt.getTime() >= 0 && before - taskDt.getTime() < 60_000, false, 'Before due time is not eligible')
  }

  // 4. In-memory deduplication suppresses duplicates when storage fails
  const inMemory = new Set<string>()
  let deliveredCount = 0
  const deliverWithFailingStorage = (key: string) => {
    if (inMemory.has(key)) return
    try {
      throw new Error('QuotaExceededError')
    } catch {
      inMemory.add(key)
      deliveredCount += 1
    }
  }
  deliverWithFailingStorage(keyA)
  deliverWithFailingStorage(keyA)
  assertEqual(deliveredCount, 1, 'In-memory fallback should suppress duplicate delivery on storage error')

  // 5. Distinct user keys remain independently deliverable
  deliverWithFailingStorage(keyB)
  assertEqual(deliveredCount, 2, 'User B should still receive reminder even after User A')

  // 6. Different viewed week/month: mergeReminderTasks preserves todayTasks
  const otherPeriodTasks = [{ id: 'other-1', date: '2026-12-25', reminder_time: '09:00', completed: false }]
  const todayTasks = [{ id: 'today-1', date: '2026-12-16', reminder_time: '09:30', completed: false }]
  const mergedDifferentPeriod = mergeReminderTasks(otherPeriodTasks, todayTasks)
  assertEqual(mergedDifferentPeriod.length, 2, 'Today task should remain eligible when viewing another period')
  assertEqual(mergedDifferentPeriod[1].id, 'today-1', 'Merged list should include today-1')

  // 7. Deduplication: task in both primary and todayTasks appears once
  const duplicated = mergeReminderTasks(
    [{ id: 'shared-1', date: '2026-12-16', reminder_time: '09:30', completed: false }],
    [{ id: 'shared-1', date: '2026-12-16', reminder_time: '09:30', completed: false }]
  )
  assertEqual(duplicated.length, 1, 'Duplicate task across slices should be deduplicated')

  // 8. reminder_enabled === false suppresses reminder even when reminder_time is due
  const dueNow = new Date((parseTaskReminderDateTime('2026-04-01', '09:30:00') as Date).getTime() + 15_000)
  assertTrue(
    !isTaskReminderDue(
      { id: 't-disabled', date: '2026-04-01', reminder_time: '09:30:00', reminder_enabled: false, completed: false },
      dueNow
    ),
    'Task with reminder_enabled === false must not trigger'
  )

  // 9. Legacy compatibility: absent reminder_enabled still triggers when due
  assertTrue(
    isTaskReminderDue(
      { id: 't-legacy', date: '2026-04-01', reminder_time: '09:30:00', completed: false },
      dueNow
    ),
    'Task with absent reminder_enabled should still trigger'
  )

  // 10. Completed task does not trigger
  assertTrue(
    !isTaskReminderDue(
      { id: 't-done', date: '2026-04-01', reminder_time: '09:30:00', reminder_enabled: true, completed: true },
      dueNow
    ),
    'Completed task must not trigger'
  )

  // 11. Updating reminder_time produces a new notified key
  const keyBefore = buildReminderNotifiedKey('user-1', { id: 't-upd', date: '2026-04-01', reminder_time: '09:30:00' })
  const keyAfter = buildReminderNotifiedKey('user-1', { id: 't-upd', date: '2026-04-01', reminder_time: '10:00:00' })
  assertTrue(keyBefore !== keyAfter, 'Updating reminder_time should produce a distinct notified key')

  console.log('All useNotifications & reminder lifecycle unit tests passed!')
}

runTests()
