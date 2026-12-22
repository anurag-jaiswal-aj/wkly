import {
  isValidDateString,
  normalizeTimeString,
  formatReminderInstant,
  formatReminderIso,
  syncReminderDate,
  synchronizeReminderDate,
  parseReminderHour,
  parseTaskReminderDateTime,
  formatReminderLocalHHMM,
} from './reminderUtils'

function assertEqual<T>(a: T, b: T, message: string) {
  if (a !== b) throw new Error(`${message}: ${a} !== ${b}`)
}

function assertTrue(condition: boolean, message: string) {
  if (!condition) throw new Error(`${message}`)
}

export function runTests() {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone
  console.log(`Running reminderUtils tests in timezone: ${tz}...`)

  // =========================================================================
  // 1. isValidDateString
  // =========================================================================
  assertTrue(isValidDateString('2026-11-08'), 'Valid date should return true')
  assertTrue(isValidDateString('2024-02-29'), 'Leap day should return true')
  assertEqual(isValidDateString('2026-02-31'), false, 'Feb 31 should return false')
  assertEqual(isValidDateString('2026-13-01'), false, 'Month 13 should return false')
  assertEqual(isValidDateString('uuid-not-a-date'), false, 'Non-date should return false')
  assertEqual(isValidDateString('2026-1-8'), false, 'Unpadded date should return false')
  assertEqual(isValidDateString(null), false, 'null should return false')
  assertEqual(isValidDateString(undefined), false, 'undefined should return false')
  assertEqual(isValidDateString(''), false, 'Empty string should return false')

  // =========================================================================
  // 2. normalizeTimeString
  // =========================================================================
  assertEqual(normalizeTimeString('9:00'), '09:00:00', 'Single digit hour normalized')
  assertEqual(normalizeTimeString('09:00'), '09:00:00', 'Double digit hour normalized')
  assertEqual(normalizeTimeString('9:05:30'), '09:05:30', 'H:mm:ss normalized')
  assertEqual(normalizeTimeString('14:30:45'), '14:30:45', 'HH:mm:ss normalized')
  assertEqual(normalizeTimeString('0:00'), '00:00:00', 'Midnight normalized')
  assertEqual(normalizeTimeString('23:59:59'), '23:59:59', 'End of day normalized')

  assertEqual(normalizeTimeString('24:00'), null, '24:00 out of range')
  assertEqual(normalizeTimeString('12:60'), null, '12:60 out of range')
  assertEqual(normalizeTimeString('12:00:60'), null, '12:00:60 out of range')
  assertEqual(normalizeTimeString('-1:00'), null, 'Negative hour')
  assertEqual(normalizeTimeString('abc'), null, 'Alphabetic string')
  assertEqual(normalizeTimeString(null), null, 'null input')
  assertEqual(normalizeTimeString(undefined), null, 'undefined input')
  assertEqual(normalizeTimeString(''), null, 'empty input')

  // =========================================================================
  // 3. formatReminderInstant & formatReminderIso (Single & Double Digit Hours)
  // =========================================================================
  const iso900 = formatReminderInstant('2026-11-08', '9:00')
  assertTrue(iso900 !== null, '9:00 should format to valid ISO')
  const date900 = new Date(iso900!)
  assertEqual(date900.getHours(), 9, '9:00 should preserve 9 AM local hour')
  assertEqual(date900.getMinutes(), 0, '9:00 should preserve 0 minutes')

  const iso905 = formatReminderInstant('2026-11-08', '9:05')
  assertTrue(iso905 !== null, '9:05 should format to valid ISO')
  const date905 = new Date(iso905!)
  assertEqual(date905.getHours(), 9, '9:05 should preserve 9 AM local hour')
  assertEqual(date905.getMinutes(), 5, '9:05 should preserve 5 minutes')

  const iso90530 = formatReminderInstant('2026-11-08', '9:05:30')
  assertTrue(iso90530 !== null, '9:05:30 should format to valid ISO')
  const date90530 = new Date(iso90530!)
  assertEqual(date90530.getHours(), 9, '9:05:30 should preserve 9 AM local hour')
  assertEqual(date90530.getMinutes(), 5, '9:05:30 should preserve 5 minutes')
  assertEqual(date90530.getSeconds(), 30, '9:05:30 should preserve 30 seconds')

  const iso000 = formatReminderInstant('2026-11-08', '0:00')
  assertTrue(iso000 !== null, '0:00 should format to midnight local ISO')
  assertEqual(new Date(iso000!).getHours(), 0, '0:00 should preserve midnight hour')

  const iso0900 = formatReminderIso('2026-11-08', '09:00')
  assertTrue(iso0900 !== null, '09:00 should format to valid ISO')
  assertEqual(new Date(iso0900!).getHours(), 9, '09:00 local hour must be 9')
  assertEqual(new Date(iso0900!).getMinutes(), 0, '09:00 local minute must be 0')

  const iso1430 = formatReminderIso('2026-11-08', '14:30')
  assertTrue(iso1430 !== null, '14:30 should format to valid ISO')
  assertEqual(new Date(iso1430!).getHours(), 14, '14:30 local hour must be 14')
  assertEqual(new Date(iso1430!).getMinutes(), 30, '14:30 local minute must be 30')

  const iso235959 = formatReminderIso('2026-11-08', '23:59:59')
  assertTrue(iso235959 !== null, '23:59:59 should format to valid ISO')
  assertEqual(new Date(iso235959!).getHours(), 23, '23:59:59 local hour must be 23')
  assertEqual(new Date(iso235959!).getMinutes(), 59, '23:59:59 local minute must be 59')
  assertEqual(new Date(iso235959!).getSeconds(), 59, '23:59:59 local second must be 59')

  // Full ISO string input handling
  const fullIsoInput = '2026-11-08T14:30:00.000Z'
  const isoFromIso = formatReminderInstant('2026-11-08', fullIsoInput)
  assertTrue(isoFromIso !== null, 'Full ISO timestamp should parse validly')

  // Invalid inputs and elimination of UTC fallback
  assertEqual(formatReminderInstant('2026-11-08', '25:00'), null, '25:00 hour out of range returns null')
  assertEqual(formatReminderInstant('2026-11-08', '12:60'), null, '12:60 minute out of range returns null')
  assertEqual(formatReminderInstant('2026-11-08', '12:00:60'), null, '12:00:60 second out of range returns null')
  assertEqual(formatReminderInstant('2026-11-08', 'abc'), null, 'Non-numeric string returns null')
  assertEqual(formatReminderInstant('2026-11-08', '12:ab'), null, 'Alphanumeric time returns null')
  assertEqual(formatReminderInstant('2026-11-08', '9:'), null, 'Incomplete time returns null')
  assertEqual(formatReminderInstant('2026-11-08', ':30'), null, 'Missing hour returns null')
  assertEqual(formatReminderInstant('2026-11-08', null), null, 'null time returns null')
  assertEqual(formatReminderInstant('2026-11-08', undefined), null, 'undefined time returns null')
  assertEqual(formatReminderInstant('2026-11-08', ''), null, 'empty time returns null')
  assertEqual(formatReminderInstant('invalid-date', '09:00'), null, 'invalid date returns null')

  // =========================================================================
  // 4. parseReminderHour & parseTaskReminderDateTime
  // =========================================================================
  assertEqual(parseReminderHour('09:30'), 9, 'parseReminderHour HH:mm')
  assertEqual(parseReminderHour('9:30'), 9, 'parseReminderHour H:mm')
  assertEqual(parseReminderHour('16:00:00'), 16, 'parseReminderHour HH:mm:ss')
  assertEqual(parseReminderHour('00:15'), 0, 'parseReminderHour midnight')
  assertEqual(parseReminderHour('23:59'), 23, 'parseReminderHour 23')
  assertEqual(parseReminderHour(null), null, 'parseReminderHour null')
  assertEqual(parseReminderHour(undefined), null, 'parseReminderHour undefined')
  assertEqual(parseReminderHour('invalid'), null, 'parseReminderHour invalid')

  const parsed1 = parseTaskReminderDateTime('2026-11-08', '09:00')
  assertTrue(parsed1 instanceof Date && !isNaN(parsed1.getTime()), 'parseTaskReminderDateTime with HH:mm')
  assertEqual(parsed1!.getHours(), 9, 'Parsed date local hour matches 9')

  const parsed2 = parseTaskReminderDateTime('2026-11-08', '2026-11-08T14:00:00.000Z')
  assertTrue(parsed2 instanceof Date && !isNaN(parsed2.getTime()), 'parseTaskReminderDateTime with ISO')

  assertEqual(parseTaskReminderDateTime('2026-11-08', null), null, 'null reminder returns null Date')
  assertEqual(parseTaskReminderDateTime('2026-11-08', 'invalid'), null, 'invalid reminder returns null Date')

  // =========================================================================
  // 5. DST Transitions & Wall-Clock Continuity
  // =========================================================================
  // Spring-forward test: in America/New_York 2026-03-08 02:30 AM is skipped
  const springForwardIso = formatReminderInstant('2026-03-08', '02:30')
  assertTrue(springForwardIso !== null, 'Spring forward nonexistent hour must not crash or return null')
  assertTrue(!isNaN(new Date(springForwardIso!).getTime()), 'Spring forward produces valid Date object')

  // Fall-back test: in America/New_York 2026-11-01 01:30 AM is repeated
  const fallBackIso = formatReminderInstant('2026-11-01', '01:30')
  assertTrue(fallBackIso !== null, 'Fall back ambiguous hour must produce valid ISO')
  assertTrue(!isNaN(new Date(fallBackIso!).getTime()), 'Fall back produces valid Date object')

  // =========================================================================
  // 6. syncReminderDate & synchronizeReminderDate
  // =========================================================================
  // 6a: Advance reminder date by 7 days (weekly recurrence / task modal edit)
  const baseReminder = formatReminderInstant('2026-11-08', '14:30')!
  const synced1Week = syncReminderDate(baseReminder, '2026-11-15')
  assertTrue(synced1Week !== null, 'Synchronized reminder should not be null')
  const syncedDate = new Date(synced1Week!)
  assertEqual(syncedDate.getHours(), 14, 'Synchronized reminder preserves 14 local hours')
  assertEqual(syncedDate.getMinutes(), 30, 'Synchronized reminder preserves 30 local minutes')

  // 6b: Leap day boundary synchronization (Feb 28 to Feb 29 2024)
  const leapBase = formatReminderInstant('2024-02-28', '10:15:30')!
  const leapSynced = synchronizeReminderDate(leapBase, '2024-02-29')
  assertTrue(leapSynced !== null, 'Leap day synchronization succeeds')
  const leapDate = new Date(leapSynced!)
  assertEqual(leapDate.getDate(), 29, 'Leap day date is 29')
  assertEqual(leapDate.getHours(), 10, 'Leap day hour is 10')
  assertEqual(leapDate.getMinutes(), 15, 'Leap day minute is 15')
  assertEqual(leapDate.getSeconds(), 30, 'Leap day second is 30')

  // 6c: Month boundary crossover
  const monthEndBase = formatReminderInstant('2026-10-31', '18:00')!
  const monthCrossSynced = syncReminderDate(monthEndBase, '2026-11-01')
  assertTrue(monthCrossSynced !== null, 'Month crossover succeeds')
  assertEqual(new Date(monthCrossSynced!).getDate(), 1, 'Date advances to 1st of month')
  assertEqual(new Date(monthCrossSynced!).getHours(), 18, 'Hour preserved across month boundary')

  // 6d: Legacy time string input
  const plainSynced = syncReminderDate('14:30', '2026-11-15')
  assertTrue(plainSynced !== null, 'Plain time string synchronization succeeds')
  assertEqual(new Date(plainSynced!).getHours(), 14, 'Plain time preserved')
  assertEqual(new Date(plainSynced!).getMinutes(), 30, 'Plain time minute preserved')

  // 6e: Null / empty inputs return null
  assertEqual(syncReminderDate(null, '2026-11-15'), null, 'null existing reminder returns null')
  assertEqual(syncReminderDate(undefined, '2026-11-15'), null, 'undefined existing reminder returns null')
  assertEqual(syncReminderDate(baseReminder, 'invalid-date'), null, 'invalid new date returns null')

  // =========================================================================
  // 7. formatReminderLocalHHMM (ISO timestamps & legacy strings)
  // =========================================================================
  const isoLocal1405 = formatReminderInstant('2026-11-08', '14:05')!
  assertEqual(formatReminderLocalHHMM(isoLocal1405), '14:05', 'ISO timestamp extracts local HH:mm')
  const isoLocal0000 = formatReminderInstant('2026-11-08', '00:00')!
  assertEqual(formatReminderLocalHHMM(isoLocal0000), '00:00', 'Midnight ISO extracts 00:00')
  assertEqual(formatReminderLocalHHMM('9:05'), '09:05', 'Legacy H:mm normalized to HH:mm')
  assertEqual(formatReminderLocalHHMM('14:30:45'), '14:30', 'Legacy HH:mm:ss truncated to HH:mm')
  assertEqual(formatReminderLocalHHMM(null), undefined, 'null returns undefined')
  assertEqual(formatReminderLocalHHMM(''), undefined, 'empty returns undefined')
  assertEqual(formatReminderLocalHHMM('2026-11-08T99:00:00Z'), undefined, 'invalid ISO returns undefined')

  console.log('All reminderUtils unit tests passed successfully!')
}

runTests()
