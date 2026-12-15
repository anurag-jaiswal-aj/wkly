import { calculateNextDate, calculateNextReminderTime } from './recurrence';

function assertEqual<T>(a: T, b: T, message: string) {
  if (a !== b) throw new Error(`${message}: ${a} !== ${b}`);
}

export function runTests() {
  console.log("Running recurrence logic tests...");

  // Test daily recurrence
  assertEqual(calculateNextDate('2023-10-01', 'daily'), '2023-10-02', 'daily recurrence adds 1 day');
  assertEqual(calculateNextDate('2023-10-31', 'daily'), '2023-11-01', 'daily recurrence crosses month boundary correctly');

  // Test weekly recurrence
  assertEqual(calculateNextDate('2023-10-01', 'weekly'), '2023-10-08', 'weekly recurrence adds 7 days');

  // Test biweekly recurrence
  assertEqual(calculateNextDate('2023-10-01', 'biweekly'), '2023-10-15', 'biweekly recurrence adds 14 days');

  // Test monthly recurrence
  assertEqual(calculateNextDate('2023-10-01', 'monthly'), '2023-11-01', 'monthly recurrence adds 1 month');
  
  // Leap year boundary cases
  assertEqual(calculateNextDate('2024-02-28', 'daily'), '2024-02-29', 'leap year daily transition');
  assertEqual(calculateNextDate('2023-02-28', 'daily'), '2023-03-01', 'non-leap year daily transition');

  // Month-end clamping
  assertEqual(calculateNextDate('2023-01-31', 'monthly'), '2023-02-28', 'Jan 31 monthly clamps to Feb 28 in non-leap year');
  assertEqual(calculateNextDate('2024-01-31', 'monthly'), '2024-02-29', 'Jan 31 monthly clamps to Feb 29 in leap year');
  assertEqual(calculateNextDate('2023-03-31', 'monthly'), '2023-04-30', 'Mar 31 monthly clamps to Apr 30');

  // DST transition boundaries
  assertEqual(calculateNextDate('2023-03-11', 'daily'), '2023-03-12', 'daily transition into DST start');
  assertEqual(calculateNextDate('2023-03-12', 'daily'), '2023-03-13', 'daily transition across DST start');
  assertEqual(calculateNextDate('2023-11-04', 'daily'), '2023-11-05', 'daily transition into DST end');
  assertEqual(calculateNextDate('2023-11-05', 'daily'), '2023-11-06', 'daily transition across DST end');

  // End of year boundary case
  assertEqual(calculateNextDate('2023-12-31', 'daily'), '2024-01-01', 'year boundary daily transition');

  // === Recurrence Reminder Integrity Tests ===

  // 1. Daily recurrence: next day's reminder at exact same local hour and minute
  {
    const originalDate = '2026-11-09'
    const nextDate = calculateNextDate(originalDate, 'daily')
    const originalReminder = new Date(2026, 10, 9, 9, 30, 0).toISOString()
    const nextReminder = calculateNextReminderTime(nextDate, originalReminder)

    assertEqual(nextDate, '2026-11-10', 'daily nextDate should be next day')
    assertEqual(nextReminder !== null, true, 'daily nextReminder should not be null')

    const parsed = new Date(nextReminder!)
    assertEqual(parsed.getFullYear(), 2026, 'daily reminder year match')
    assertEqual(parsed.getMonth(), 10, 'daily reminder month match')
    assertEqual(parsed.getDate(), 10, 'daily reminder day match')
    assertEqual(parsed.getHours(), 9, 'daily reminder hour preserved')
    assertEqual(parsed.getMinutes(), 30, 'daily reminder minute preserved')
  }

  // 2. Weekly recurrence: next week's reminder at exact same local hour and minute
  {
    const originalDate = '2026-11-09'
    const nextDate = calculateNextDate(originalDate, 'weekly')
    const originalReminder = new Date(2026, 10, 9, 15, 45, 0).toISOString()
    const nextReminder = calculateNextReminderTime(nextDate, originalReminder)

    assertEqual(nextDate, '2026-11-16', 'weekly nextDate')
    const parsed = new Date(nextReminder!)
    assertEqual(parsed.getDate(), 16, 'weekly reminder day')
    assertEqual(parsed.getHours(), 15, 'weekly reminder hour')
    assertEqual(parsed.getMinutes(), 45, 'weekly reminder minute')
  }

  // 3. Monthly recurrence: next month's reminder at exact same local hour and minute
  {
    const originalDate = '2026-01-15'
    const nextDate = calculateNextDate(originalDate, 'monthly')
    const originalReminder = new Date(2026, 0, 15, 11, 0, 0).toISOString()
    const nextReminder = calculateNextReminderTime(nextDate, originalReminder)

    assertEqual(nextDate, '2026-02-15', 'monthly nextDate')
    const parsed = new Date(nextReminder!)
    assertEqual(parsed.getMonth(), 1, 'monthly reminder month')
    assertEqual(parsed.getDate(), 15, 'monthly reminder day')
    assertEqual(parsed.getHours(), 11, 'monthly reminder hour')
    assertEqual(parsed.getMinutes(), 0, 'monthly reminder minute')
  }

  // 4. Task without reminder: null, undefined, or blank returns null
  {
    assertEqual(calculateNextReminderTime('2026-11-10', null), null, 'null reminder produces null')
    assertEqual(calculateNextReminderTime('2026-11-10', undefined), null, 'undefined reminder produces null')
    assertEqual(calculateNextReminderTime('2026-11-10', ''), null, 'empty string reminder produces null')
    assertEqual(calculateNextReminderTime('2026-11-10', '   '), null, 'whitespace reminder produces null')
  }

  // 5. Across DST boundaries: preserves user's local hour and minute
  {
    const prevReminderFall = new Date(2023, 10, 4, 9, 30, 0).toISOString()
    const nextReminderFall = calculateNextReminderTime('2023-11-05', prevReminderFall)
    const parsedFall = new Date(nextReminderFall!)
    assertEqual(parsedFall.getHours(), 9, 'DST fall-back preserves local hour')
    assertEqual(parsedFall.getMinutes(), 30, 'DST fall-back preserves local minute')

    const prevReminderSpring = new Date(2023, 2, 11, 9, 30, 0).toISOString()
    const nextReminderSpring = calculateNextReminderTime('2023-03-12', prevReminderSpring)
    const parsedSpring = new Date(nextReminderSpring!)
    assertEqual(parsedSpring.getHours(), 9, 'DST spring-forward preserves local hour')
    assertEqual(parsedSpring.getMinutes(), 30, 'DST spring-forward preserves local minute')
  }

  // 6. Invalid legacy data: returns null safely
  {
    assertEqual(calculateNextReminderTime('2026-11-10', 'invalid-time-string'), null, 'unparseable string')
    assertEqual(calculateNextReminderTime('2026-11-10', '25:00'), null, 'invalid hour')
    assertEqual(calculateNextReminderTime('2026-11-10', '12:60'), null, 'invalid minute')
    assertEqual(calculateNextReminderTime('2026-11-10', '-01:00'), null, 'negative hour')
    assertEqual(calculateNextReminderTime('not-a-date', '14:00'), null, 'invalid nextDate string')
    assertEqual(calculateNextReminderTime('2023-02-29', '14:00'), null, 'non-leap Feb 29 date')
  }

  // 7. Plain time string support
  {
    const nextReminderPlain = calculateNextReminderTime('2026-11-10', '14:30')
    assertEqual(nextReminderPlain !== null, true, 'plain time string should parse')
    const parsedPlain = new Date(nextReminderPlain!)
    assertEqual(parsedPlain.getDate(), 10, 'plain time date')
    assertEqual(parsedPlain.getHours(), 14, 'plain time hour')
    assertEqual(parsedPlain.getMinutes(), 30, 'plain time minute')
  }

  // 8. Invalid date & unknown/none recurrence fallback
  {
    assertEqual(calculateNextDate('not-a-date', 'daily'), 'not-a-date', 'invalid date returns input')
    assertEqual(calculateNextDate('2026-11-10', 'none'), '2026-11-10', 'none recurrence returns currentDate')
    assertEqual(calculateNextDate('2026-11-10', 'yearly' as never), '2026-11-10', 'unknown recurrence returns currentDate')
  }

  console.log("All recurrence tests passed!");
}

runTests();
