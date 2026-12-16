import {
  applyPersonalBackup,
  BACKUP_FORMAT,
  BACKUP_SCHEMA_VERSION,
  exportPersonalBackup,
  parseAndValidateBackup,
} from './personalBackup'

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`)
  }
}

function assertEqual<T>(actual: T, expected: T, message: string) {
  if (actual !== expected) {
    throw new Error(`Assertion failed: ${message}. Expected ${String(expected)}, got ${String(actual)}`)
  }
}

function createMemoryStorage(initial: Record<string, string> = {}, failOnKey?: string) {
  const map = new Map<string, string>(Object.entries(initial))
  return {
    get length() {
      return map.size
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null
    },
    getItem(k: string) {
      return map.get(k) ?? null
    },
    setItem(k: string, v: string) {
      if (failOnKey && k === failOnKey) {
        throw new Error('QuotaExceededError')
      }
      map.set(k, v)
    },
    removeItem(k: string) {
      map.delete(k)
    },
  }
}

console.log('=== Personal Backup & Restore Unit Tests ===')

// 1. Export serialization, category completeness, and exclusion of secrets/unrelated keys
const storage = createMemoryStorage({
  'wkly_personal_plan_u1_2026-12-16': JSON.stringify(['t1', 't2']),
  'wkly_task_estimates_u1': JSON.stringify({ t1: 30, t2: 45 }),
  'wkly_daily_capacity_u1_2026-12-16': '180',
  'wkly_focus_history_u1': JSON.stringify([
    { id: 's1', date: '2026-12-16', durationSeconds: 900, taskId: 't1', completedAtMs: 1000 },
  ]),
  'wkly_dismissed_calibrations_u1': JSON.stringify({ t1: 2 }),
  'wkly_task_templates_u1': JSON.stringify({
    version: 1,
    templates: [
      {
        id: 'tpl-1',
        name: 'Morning Routine',
        description: null,
        items: [{ title: 'Standup', priority: 'medium', order_index: 0, dayOffset: 0, subtasks: [] }],
        createdAt: '2026-12-16T00:00:00Z',
        updatedAt: '2026-12-16T00:00:00Z',
      },
    ],
  }),
  // Secrets / unrelated / other-user keys that MUST NOT be exported
  'sb-xyz-auth-token': 'secret-token',
  'wkly_offline_queue_u1': '[]',
  'wkly_task_estimates_u2': JSON.stringify({ t99: 60 }),
})

const exported = exportPersonalBackup(storage, 'u1', new Date('2026-12-16T10:00:00Z'))
assert(exported.ok && exported.backup, 'Export succeeds')
assertEqual(exported.backup.format, BACKUP_FORMAT, 'Format matches')
assertEqual(exported.backup.schemaVersion, BACKUP_SCHEMA_VERSION, 'Schema version is 1')
assertEqual(exported.filename, 'wkly-backup-2026-12-16.json', 'Filename includes date')
assertEqual(exported.counts?.personalPlans, 1, '1 personal plan')
assertEqual(exported.counts?.taskEstimates, 2, '2 task estimates')
assertEqual(exported.counts?.dailyCapacities, 1, '1 daily capacity')
assertEqual(exported.counts?.focusHistory, 1, '1 focus session')
assertEqual(exported.counts?.dismissedCalibrations, 1, '1 dismissed calibration')
assertEqual(exported.counts?.taskTemplates, 1, '1 task template')
const serialized = JSON.stringify(exported.backup)
assert(!serialized.includes('secret-token'), 'Auth token excluded')
assert(!serialized.includes('t99'), 'Other user data excluded')
console.log('[PASS] 1. Export serialization, completeness, and secret/user isolation')

// 2. Malformed, unsupported version, and invalid records
assert(!parseAndValidateBackup('{bad', 'u1').ok, 'Malformed JSON rejected')
assert(
  !parseAndValidateBackup(JSON.stringify({ ...exported.backup, schemaVersion: 99 }), 'u1').ok,
  'Unsupported schema version rejected'
)
const withInvalid = {
  ...exported.backup,
  data: {
    ...exported.backup.data,
    taskEstimates: { t1: 30, bad: -5 },
    focusHistory: [
      { id: 's1', date: '2026-12-16', durationSeconds: 900, taskId: 't1', completedAtMs: 1000 },
      { id: 's1', date: '2026-12-16', durationSeconds: 900, taskId: 't1', completedAtMs: 1000 },
      { id: 'bad', date: 'not-a-date', durationSeconds: 0, taskId: null, completedAtMs: 1 },
    ],
  },
}
const validated = parseAndValidateBackup(JSON.stringify(withInvalid), 'u1')
assert(validated.ok, 'Validates with invalid records filtered')
assertEqual(validated.preview.invalidRecordCount, 3, 'Counts 3 invalid/duplicate records')
assertEqual(validated.preview.backup.data.focusHistory.length, 1, 'Deduplicates focusHistory')
console.log('[PASS] 2. Validation rejects malformed/unsupported and filters invalid records')

// 3. Cross-account prevention & anonymous backup
const crossPreview = parseAndValidateBackup(serialized, 'u2')
assert(crossPreview.ok && crossPreview.preview.crossAccountMismatch, 'Detects cross-account mismatch')
const blocked = applyPersonalBackup(storage, exported.backup, 'u2', 'merge')
assert(!blocked.ok, 'Blocks silent cross-account import')
console.log('[PASS] 3. Cross-account import prevention')

// 4. Merge & Replace strategies preserve unrelated storage
const targetStorage = createMemoryStorage({
  'sb-xyz-auth-token': 'keep-me',
  'wkly_task_estimates_u1': JSON.stringify({ t1: 15, t3: 20 }),
  'wkly_focus_history_u1': JSON.stringify([
    { id: 's1', date: '2026-12-16', durationSeconds: 900, taskId: 't1', completedAtMs: 1000 },
  ]),
})
const merged = applyPersonalBackup(targetStorage, exported.backup, 'u1', 'merge')
assert(merged.ok, 'Merge succeeds')
assertEqual(JSON.parse(targetStorage.getItem('wkly_task_estimates_u1')!).t1, 15, 'Merge preserves existing estimate')
assertEqual(JSON.parse(targetStorage.getItem('wkly_task_estimates_u1')!).t2, 45, 'Merge adds missing estimate')
assertEqual(JSON.parse(targetStorage.getItem('wkly_focus_history_u1')!).length, 1, 'Merge never duplicates focus session')
assertEqual(targetStorage.getItem('sb-xyz-auth-token'), 'keep-me', 'Preserves auth token')

const replaced = applyPersonalBackup(targetStorage, exported.backup, 'u1', 'replace')
assert(replaced.ok, 'Replace succeeds')
assertEqual(JSON.parse(targetStorage.getItem('wkly_task_estimates_u1')!).t1, 30, 'Replace overwrites estimate')
assertEqual(JSON.parse(targetStorage.getItem('wkly_task_estimates_u1')!).t3, undefined, 'Replace removes old estimate')
assertEqual(targetStorage.getItem('sb-xyz-auth-token'), 'keep-me', 'Replace preserves auth token')
console.log('[PASS] 4. Merge & Replace strategies and unrelated storage preservation')

// 5. Atomic rollback on quota failure & unavailable storage
const quotaStorage = createMemoryStorage(
  { 'wkly_task_estimates_u1': JSON.stringify({ t1: 15 }) },
  'wkly_focus_history_u1'
)
const failed = applyPersonalBackup(quotaStorage, exported.backup, 'u1', 'replace')
assert(!failed.ok && failed.rolledBack, 'Quota failure triggers rollback')
assertEqual(JSON.parse(quotaStorage.getItem('wkly_task_estimates_u1')!).t1, 15, 'Rolled back estimate to original')
assert(!exportPersonalBackup(null, 'u1').ok, 'Unavailable storage handled safely')
console.log('[PASS] 5. Atomic rollback on quota failure & unavailable storage')

// 6. Prototype-sensitive keys, invalid calendar dates, and negative timestamps
const adversarialBackup = {
  ...exported.backup,
  data: {
    personalPlans: { '2026-02-31': ['t1'], '2026-12-16': ['t1'] },
    taskEstimates: { constructor: 30, __proto__: 15, t1: 25 },
    dailyCapacities: { '2026-13-45': 120 },
    focusHistory: [
      { id: 's-neg', date: '2026-12-16', durationSeconds: 600, taskId: 't1', completedAtMs: -5 },
      { id: 's-bad-date', date: '2026-02-30', durationSeconds: 600, taskId: 't1', completedAtMs: 1000 },
    ],
    dismissedCalibrations: { prototype: 2, t1: 3 },
  },
}
const advParsed = parseAndValidateBackup(JSON.stringify(adversarialBackup), 'u1')
assert(advParsed.ok, 'Adversarial backup parsed with invalid records filtered')
assertEqual(Object.keys(advParsed.preview.backup.data.personalPlans).length, 1, 'Invalid calendar date 2026-02-31 rejected')
assertEqual(Object.keys(advParsed.preview.backup.data.dailyCapacities).length, 0, 'Invalid calendar date 2026-13-45 rejected')
assertEqual(advParsed.preview.backup.data.focusHistory.length, 0, 'Negative completedAtMs and invalid date rejected')
assert(!Object.prototype.hasOwnProperty.call(advParsed.preview.backup.data.taskEstimates, 'constructor'), 'constructor key rejected')
assert(!Object.prototype.hasOwnProperty.call(advParsed.preview.backup.data.dismissedCalibrations, 'prototype'), 'prototype key rejected')
console.log('[PASS] 6. Prototype-sensitive keys, invalid calendar dates, and negative timestamps rejected')

// 7. Schema v1 backward compatibility preserves existing templates even on replace
const v1Backup = {
  format: BACKUP_FORMAT,
  schemaVersion: 1,
  app: 'wkly',
  exportedAt: '2026-12-16T10:00:00Z',
  sourceUserId: 'u1',
  categories: ['personalPlans', 'taskEstimates', 'dailyCapacities', 'focusHistory', 'dismissedCalibrations'],
  data: {
    personalPlans: {},
    taskEstimates: { t1: 20 },
    dailyCapacities: {},
    focusHistory: [],
    dismissedCalibrations: {},
  },
}
const v1Parsed = parseAndValidateBackup(JSON.stringify(v1Backup), 'u1')
assert(v1Parsed.ok, 'v1 backup accepted')
assertEqual(v1Parsed.preview.counts.taskTemplates, 0, 'v1 backup has 0 imported templates')
const v1Storage = createMemoryStorage({
  'wkly_task_templates_u1': storage.getItem('wkly_task_templates_u1')!,
})
const v1Applied = applyPersonalBackup(v1Storage, v1Parsed.preview.backup, 'u1', 'replace')
assert(v1Applied.ok, 'v1 replace succeeds')
assert(v1Storage.getItem('wkly_task_templates_u1') !== null, 'v1 replace preserves existing taskTemplates')
console.log('[PASS] 7. Schema v1 backward compatibility preserves existing templates')

console.log('\nAll 7 personal backup & restore tests passed!')
