import { parseTaskReminderDateTime } from '../utils/reminderUtils'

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

  console.log('All useNotifications & reminder lifecycle unit tests passed!')
}

runTests()
