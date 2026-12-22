import {
  createDefaultWorkPreferences,
  getAvailableWorkingMinutes,
  getWorkPreferencesStorageKey,
  loadWorkPreferences,
  minutesToTimeInput,
  sanitizeWorkPreferences,
  saveWorkPreferences,
  timeInputToMinutes,
} from './workPreferences'

function assertEqual<T>(actual: T, expected: T, msg?: string) {
  if (actual !== expected) {
    throw new Error(`${msg ?? 'Assertion failed'}: expected ${String(expected)}, got ${String(actual)}`)
  }
}

console.log('=== Work Preferences Unit Tests ===')

// 1. User-scoped persistence & malformed recovery
const mem = new Map<string, string>()
const storage = {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => { mem.set(k, v) },
}
const keyA = getWorkPreferencesStorageKey('user-a')
const keyB = getWorkPreferencesStorageKey('user-b')
assertEqual(getWorkPreferencesStorageKey(null), null)

const custom = createDefaultWorkPreferences()
custom.days[1] = { enabled: true, startMinutes: 10 * 60, endMinutes: 18 * 60 }
custom.days[6] = { enabled: true, startMinutes: 10 * 60, endMinutes: 14 * 60 }
saveWorkPreferences(storage, keyA, custom)

assertEqual(loadWorkPreferences(storage, keyA).days[1].startMinutes, 600)
assertEqual(loadWorkPreferences(storage, keyA).days[6].enabled, true)
assertEqual(loadWorkPreferences(storage, keyB).days[6].enabled, false, 'Account B keeps defaults')

storage.setItem(keyB!, '{broken json')
assertEqual(loadWorkPreferences(storage, keyB).days[1].startMinutes, 540, 'Malformed storage recovers safely')
console.log('[PASS] 1. User-scoped persistence, isolation, and malformed recovery')

// 2. Time conversions & sanitization
assertEqual(minutesToTimeInput(9 * 60 + 30), '09:30')
assertEqual(timeInputToMinutes('13:45'), 825)
assertEqual(timeInputToMinutes('25:00'), null)
const sanitized = sanitizeWorkPreferences({
  defaultDurationMinutes: 999,
  breaks: [{ id: 'bad', label: 'Invalid', startMinutes: 900, endMinutes: 600 }],
})
assertEqual(sanitized.defaultDurationMinutes, 240, 'Clamped to max 240')
assertEqual(sanitized.breaks.length, 0, 'Inverted break rejected')
console.log('[PASS] 2. Time conversion and sanitization guards')

// 3. Available working minutes minus lunch break
// 2026-12-21 is Monday (9:00-17:00 = 480m minus 60m lunch = 420m)
const defaults = createDefaultWorkPreferences()
assertEqual(getAvailableWorkingMinutes(defaults, '2026-12-21'), 420)
// 2026-12-20 is Sunday (disabled by default = 0m)
assertEqual(getAvailableWorkingMinutes(defaults, '2026-12-20'), 0)
assertEqual(getAvailableWorkingMinutes(custom, '2026-12-26'), 180, 'Saturday 10-14 (240m) minus 13-14 lunch (60m) = 180m')
console.log('[PASS] 3. Available working minutes respect working days and breaks')

console.log('\nAll 3 Work Preferences unit tests passed!')
