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

// 8. M159: Work preferences export, isolation, restore (replace/merge), legacy preservation & sanitization
import {
  createDefaultWorkPreferences,
  getWorkPreferencesStorageKey,
  loadWorkPreferences,
  saveWorkPreferences,
} from './workPreferences'

const wpStorage = createMemoryStorage()
const keyWpA = getWorkPreferencesStorageKey('user-wp-a')!
const customPrefs = createDefaultWorkPreferences()
customPrefs.days[6] = { enabled: true, startMinutes: 10 * 60, endMinutes: 14 * 60 }
customPrefs.defaultDurationMinutes = 45
customPrefs.breaks.push({ id: 'brk-tea', label: 'Tea', startMinutes: 16 * 60, endMinutes: 16 * 60 + 15 })
saveWorkPreferences(wpStorage, keyWpA, customPrefs)

// Export for A includes A's preferences and excludes B
const wpExport = exportPersonalBackup(wpStorage, 'user-wp-a')
assert(wpExport.ok && wpExport.backup, 'Export with work preferences succeeds')
assertEqual(wpExport.counts?.workPreferences, 1, 'Counts include 1 workPreferences entry')
assert(wpExport.backup.categories.includes('workPreferences'), 'Categories include workPreferences')
assertEqual(wpExport.backup.data.workPreferences?.days[6].enabled, true, 'Saturday enabled preserved')
assertEqual(wpExport.backup.data.workPreferences?.defaultDurationMinutes, 45, 'Default duration preserved')

// Export for B (no saved prefs) omits workPreferences
const wpExportB = exportPersonalBackup(wpStorage, 'user-wp-b')
assert(wpExportB.ok && wpExportB.backup, 'Export for B succeeds')
assertEqual(wpExportB.counts?.workPreferences, 0, 'B has 0 workPreferences exported')
assertEqual(wpExportB.backup.data.workPreferences, undefined, 'B does not leak A prefs')

// Cross-account restore writes strictly to destination key, never sourceUserId key
const destStorage = createMemoryStorage()
const destParsed = parseAndValidateBackup(JSON.stringify(wpExport.backup), 'user-wp-c')
assert(destParsed.ok, 'Parse succeeds for user-wp-c')
assertEqual(destParsed.preview.crossAccountMismatch, true, 'Cross-account mismatch flagged')
const wpBlocked = applyPersonalBackup(destStorage, destParsed.preview.backup, 'user-wp-c', 'replace')
assert(!wpBlocked.ok, 'Unconfirmed cross-account import blocked')
const allowed = applyPersonalBackup(destStorage, destParsed.preview.backup, 'user-wp-c', 'replace', { allowCrossAccount: true })
assert(allowed.ok, 'Confirmed cross-account import succeeds')
assertEqual(destStorage.getItem(keyWpA), null, 'Never writes to sourceUserId key')
assertEqual(loadWorkPreferences(destStorage, getWorkPreferencesStorageKey('user-wp-c')).days[6].enabled, true, 'Restored to active user key')

// Legacy backup without workPreferences does NOT erase existing preferences even on replace
const legacyRes = applyPersonalBackup(destStorage, v1Parsed.preview.backup, 'user-wp-c', 'replace', { allowCrossAccount: true })
assert(legacyRes.ok, 'Legacy replace succeeds')
assertEqual(loadWorkPreferences(destStorage, getWorkPreferencesStorageKey('user-wp-c')).defaultDurationMinutes, 45, 'Existing prefs preserved when backup omits them')

// Invalid workPreferences structure rejected; out-of-range values sanitized
const badStruct = { ...v1Backup, schemaVersion: 2, data: { ...v1Backup.data, workPreferences: 'not-an-object' } }
assert(!parseAndValidateBackup(JSON.stringify(badStruct), 'u1').ok, 'Non-object workPreferences rejected')
const badValues = { ...v1Backup, schemaVersion: 2, data: { ...v1Backup.data, workPreferences: { defaultDurationMinutes: 9999 } } }
const badValuesParsed = parseAndValidateBackup(JSON.stringify(badValues), 'u1')
assert(badValuesParsed.ok, 'Out-of-range values sanitized cleanly')
assertEqual(badValuesParsed.preview.backup.data.workPreferences?.defaultDurationMinutes, 240, 'Clamped to 240m')
console.log('[PASS] 8. Work preferences export, isolation, restore, legacy preservation & sanitization')

// 9. M161: Projects & Goals export, isolation, restore (merge/replace), rollback & sanitization
import {
  getProjectsGoalsStorageKey,
  loadProjectsGoalsState,
  PROJECTS_GOALS_SCHEMA_VERSION,
  saveProjectsGoalsState,
  type ProjectsGoalsState,
} from './projectsAndGoals'

const pgStorage = createMemoryStorage()
const keyPgA = getProjectsGoalsStorageKey('user-pg-a')!
const keyPgB = getProjectsGoalsStorageKey('user-pg-b')!
const pgStateA: ProjectsGoalsState = {
  schemaVersion: PROJECTS_GOALS_SCHEMA_VERSION,
  goals: [
    {
      id: 'goal-1',
      title: 'Ship v2',
      description: 'Major release',
      category: 'Product',
      targetDate: '2027-01-31',
      status: 'active',
      metric: { current: 2, target: 5, unit: 'features' },
      milestones: [
        {
          id: 'gms-1',
          title: 'Design frozen',
          description: null,
          targetDate: '2027-01-10',
          completed: true,
          orderIndex: 0,
          createdAt: '2026-12-01T00:00:00.000Z',
        },
      ],
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-10T00:00:00.000Z',
    },
  ],
  projects: [
    {
      id: 'proj-1',
      name: 'Release Portal',
      description: 'Web launch',
      swatch: 'ink',
      startDate: '2026-12-01',
      targetDate: '2027-01-20',
      status: 'active',
      goalId: 'goal-1',
      milestones: [
        {
          id: 'pms-1',
          title: 'Alpha complete',
          description: null,
          targetDate: '2026-12-20',
          completed: true,
          orderIndex: 0,
          createdAt: '2026-12-01T00:00:00.000Z',
        },
        {
          id: 'pms-2',
          title: 'GA launch',
          description: null,
          targetDate: '2027-01-20',
          completed: false,
          orderIndex: 1,
          createdAt: '2026-12-01T00:00:00.000Z',
        },
      ],
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-10T00:00:00.000Z',
    },
  ],
  taskProjectMap: {
    'task-101': 'proj-1',
    'task-102': 'proj-1',
  },
}
const pgStateB: ProjectsGoalsState = {
  schemaVersion: PROJECTS_GOALS_SCHEMA_VERSION,
  goals: [],
  projects: [
    {
      id: 'proj-b-only',
      name: 'User B Private Project',
      description: null,
      swatch: 'slate',
      startDate: '2026-12-01',
      targetDate: null,
      status: 'active',
      goalId: null,
      milestones: [],
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    },
  ],
  taskProjectMap: { 'task-b': 'proj-b-only' },
}
saveProjectsGoalsState(pgStorage, keyPgA, pgStateA)
saveProjectsGoalsState(pgStorage, keyPgB, pgStateB)

// Export includes A's Projects & Goals and excludes B's
const pgExportA = exportPersonalBackup(pgStorage, 'user-pg-a')
assert(pgExportA.ok && pgExportA.backup, 'Export with projectsAndGoals succeeds')
assert(pgExportA.backup.categories.includes('projectsAndGoals'), 'Categories include projectsAndGoals')
assertEqual(pgExportA.counts?.projectsAndGoals, 2, 'Counts sum projects (1) + goals (1)')
assertEqual(pgExportA.backup.data.projectsAndGoals?.projects.length, 1, 'Exports only user A project')
assertEqual(pgExportA.backup.data.projectsAndGoals?.goals[0].id, 'goal-1', 'Exports user A goal')
assertEqual(pgExportA.backup.data.projectsAndGoals?.projects[0].goalId, 'goal-1', 'Preserves project-goal association')
assertEqual(pgExportA.backup.data.projectsAndGoals?.projects[0].milestones[0].completed, true, 'Preserves milestone completed=true')
assertEqual(pgExportA.backup.data.projectsAndGoals?.projects[0].milestones[1].completed, false, 'Preserves milestone completed=false')
assertEqual(pgExportA.backup.data.projectsAndGoals?.taskProjectMap['task-101'], 'proj-1', 'Preserves task-project mapping')

// Restore targets active user C, never sourceUserId A
const pgDestStorage = createMemoryStorage()
const pgParsedC = parseAndValidateBackup(JSON.stringify(pgExportA.backup), 'user-pg-c')
assert(pgParsedC.ok && pgParsedC.preview.crossAccountMismatch, 'Cross-account flagged for projects backup')
assert(!applyPersonalBackup(pgDestStorage, pgParsedC.preview.backup, 'user-pg-c', 'replace').ok, 'Unconfirmed cross-account blocked')
const pgRestoreC = applyPersonalBackup(pgDestStorage, pgParsedC.preview.backup, 'user-pg-c', 'replace', { allowCrossAccount: true })
assert(pgRestoreC.ok, 'Confirmed cross-account projects restore succeeds')
assertEqual(pgDestStorage.getItem(keyPgA), null, 'Never writes to sourceUserId key')
const restoredC = loadProjectsGoalsState(pgDestStorage, getProjectsGoalsStorageKey('user-pg-c'))
assertEqual(restoredC.projects[0].goalId, 'goal-1', 'Restored project-goal association intact')
assertEqual(restoredC.projects[0].milestones[0].completed, true, 'Restored milestone completion intact')
assertEqual(restoredC.taskProjectMap['task-102'], 'proj-1', 'Restored task-project mapping intact')

// Legacy backup omitting projectsAndGoals does not erase existing state even on replace
const pgLegacyRes = applyPersonalBackup(pgDestStorage, v1Parsed.preview.backup, 'user-pg-c', 'replace', { allowCrossAccount: true })
assert(pgLegacyRes.ok, 'Legacy replace succeeds with existing projects')
assertEqual(loadProjectsGoalsState(pgDestStorage, getProjectsGoalsStorageKey('user-pg-c')).projects.length, 1, 'Existing projects preserved when legacy backup omits them')

// Merge preserves existing project/goal and task mapping while adding imported non-conflicting records
const pgMergeStorage = createMemoryStorage()
const keyPgMerge = getProjectsGoalsStorageKey('user-pg-a')!
saveProjectsGoalsState(pgMergeStorage, keyPgMerge, {
  schemaVersion: PROJECTS_GOALS_SCHEMA_VERSION,
  goals: [],
  projects: [
    {
      id: 'proj-existing',
      name: 'Existing Project',
      description: null,
      swatch: 'stone',
      startDate: '2026-12-01',
      targetDate: null,
      status: 'active',
      goalId: null,
      milestones: [],
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    },
  ],
  taskProjectMap: { 'task-101': 'proj-existing' },
})
const pgMergeRes = applyPersonalBackup(pgMergeStorage, pgExportA.backup, 'user-pg-a', 'merge')
assert(pgMergeRes.ok, 'Merge succeeds for projectsAndGoals')
const mergedPg = loadProjectsGoalsState(pgMergeStorage, keyPgMerge)
assertEqual(mergedPg.projects.length, 2, 'Merge keeps existing and adds imported project')
assertEqual(mergedPg.goals.length, 1, 'Merge adds imported goal')
assertEqual(mergedPg.taskProjectMap['task-101'], 'proj-existing', 'Merge preserves existing task mapping')
assertEqual(mergedPg.taskProjectMap['task-102'], 'proj-1', 'Merge adds missing task mapping')

// Malformed top-level structures rejected; orphaned refs sanitized
const badPgRoot = { ...v1Backup, schemaVersion: 2, data: { ...v1Backup.data, projectsAndGoals: [] } }
assert(!parseAndValidateBackup(JSON.stringify(badPgRoot), 'u1').ok, 'Array projectsAndGoals rejected')
const badPgProjects = { ...v1Backup, schemaVersion: 2, data: { ...v1Backup.data, projectsAndGoals: { projects: 'nope' } } }
assert(!parseAndValidateBackup(JSON.stringify(badPgProjects), 'u1').ok, 'Non-array projects rejected')
const orphanPg = {
  ...v1Backup,
  schemaVersion: 2,
  data: {
    ...v1Backup.data,
    projectsAndGoals: {
      schemaVersion: 1,
      goals: [],
      projects: [{ id: 'p1', name: 'Orphan', startDate: '2026-12-01', goalId: 'missing-goal', milestones: [] }],
      taskProjectMap: { 't1': 'missing-proj', 't2': 'p1' },
    },
  },
}
const orphanParsed = parseAndValidateBackup(JSON.stringify(orphanPg), 'u1')
assert(orphanParsed.ok, 'Orphaned references sanitized cleanly')
assertEqual(orphanParsed.preview.backup.data.projectsAndGoals?.projects[0].goalId, null, 'Orphan goalId cleared')
assertEqual(orphanParsed.preview.backup.data.projectsAndGoals?.taskProjectMap['t1'], undefined, 'Orphan task mapping dropped')
assertEqual(orphanParsed.preview.backup.data.projectsAndGoals?.taskProjectMap['t2'], 'p1', 'Valid task mapping retained')
assert(orphanParsed.preview.invalidRecordCount >= 2, 'Invalid/orphaned count surfaced in preview')

// Atomic rollback when storage write throws during projectsAndGoals write
const failingMap = new Map<string, string>([[keyPgMerge, pgMergeStorage.getItem(keyPgMerge)!]])
let failOnce = true
const failingStorage = {
  get length() { return failingMap.size },
  key: (i: number) => Array.from(failingMap.keys())[i] ?? null,
  getItem: (k: string) => failingMap.get(k) ?? null,
  removeItem: (k: string) => { failingMap.delete(k) },
  setItem: (k: string, v: string) => {
    if (k === keyPgMerge && failOnce) {
      failOnce = false
      throw new Error('QuotaExceededError')
    }
    failingMap.set(k, v)
  },
}
const beforeRollback = failingMap.get(keyPgMerge)
const rollbackRes = applyPersonalBackup(failingStorage, pgExportA.backup, 'user-pg-a', 'replace')
assert(!rollbackRes.ok && rollbackRes.rolledBack === true, 'Rollback succeeds when projects write throws')
assertEqual(failingMap.get(keyPgMerge), beforeRollback, 'Previous projects state intact after rollback')
console.log('[PASS] 9. Projects & Goals export, isolation, restore (merge/replace), sanitization & rollback')

// 10. M163: Habits & Routines export, isolation, restore (merge/replace), legacy preservation & sanitization
import {
  DEFAULT_ROUTINE_TEMPLATES,
  getHabitsRoutinesStorageKey,
  instantiateRoutineTemplate,
  loadHabitsRoutinesState,
  saveHabitsRoutinesState,
  HABITS_ROUTINES_SCHEMA_VERSION,
  type HabitsRoutinesState,
} from './habitsAndRoutines'

const hrStorage = createMemoryStorage()
const keyHrA = getHabitsRoutinesStorageKey('user-hr-a')!
const keyHrB = getHabitsRoutinesStorageKey('user-hr-b')!
const hrMorning = instantiateRoutineTemplate(DEFAULT_ROUTINE_TEMPLATES[0])
const hrStateA: HabitsRoutinesState = {
  schemaVersion: HABITS_ROUTINES_SCHEMA_VERSION,
  habits: [
    {
      id: 'hab-1',
      name: 'Stretch',
      description: '10 minutes',
      category: 'Fitness',
      frequency: { type: 'daily' },
      preferredTime: '07:15',
      estimatedDurationMinutes: 10,
      status: 'active',
      reminderEnabled: true,
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    },
  ],
  records: [
    {
      id: 'hrec-1',
      habitId: 'hab-1',
      date: '2026-12-20',
      status: 'completed',
      note: null,
      completedAt: '2026-12-20T07:30:00.000Z',
    },
  ],
  routines: [hrMorning],
  sessions: [],
}
const hrStateB: HabitsRoutinesState = {
  schemaVersion: HABITS_ROUTINES_SCHEMA_VERSION,
  habits: [
    {
      id: 'hab-b',
      name: 'Private Habit B',
      description: null,
      category: 'Personal',
      frequency: { type: 'daily' },
      preferredTime: null,
      estimatedDurationMinutes: null,
      status: 'active',
      reminderEnabled: false,
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    },
  ],
  records: [],
  routines: [],
  sessions: [],
}
saveHabitsRoutinesState(hrStorage, keyHrA, hrStateA)
saveHabitsRoutinesState(hrStorage, keyHrB, hrStateB)

const hrExportA = exportPersonalBackup(hrStorage, 'user-hr-a')
assert(hrExportA.ok && hrExportA.backup, 'Export with habitsAndRoutines succeeds')
assert(hrExportA.backup.categories.includes('habitsAndRoutines'), 'Categories include habitsAndRoutines')
assertEqual(hrExportA.counts?.habitsAndRoutines, 2, 'Counts sum habits (1) + routines (1)')
assertEqual(hrExportA.backup.data.habitsAndRoutines?.habits[0].id, 'hab-1', 'Only user A habit exported')

const hrDestStorage = createMemoryStorage()
const hrParsedC = parseAndValidateBackup(JSON.stringify(hrExportA.backup), 'user-hr-c')
assert(hrParsedC.ok && hrParsedC.preview.crossAccountMismatch, 'Cross-account mismatch flagged')
assert(!applyPersonalBackup(hrDestStorage, hrParsedC.preview.backup, 'user-hr-c', 'replace').ok, 'Unconfirmed cross-account blocked')
assert(applyPersonalBackup(hrDestStorage, hrParsedC.preview.backup, 'user-hr-c', 'replace', { allowCrossAccount: true }).ok, 'Confirmed restore succeeds')
assertEqual(hrDestStorage.getItem(keyHrA), null, 'Never writes to sourceUserId key')
const restoredHrC = loadHabitsRoutinesState(hrDestStorage, getHabitsRoutinesStorageKey('user-hr-c'))
assertEqual(restoredHrC.habits.length, 1, 'Habit restored to active user C')
assertEqual(restoredHrC.records.length, 1, 'Habit completion record preserved')
assertEqual(restoredHrC.routines[0].steps.length, 3, 'Routine steps preserved')

// Legacy backup omitting habitsAndRoutines preserves existing state
assert(applyPersonalBackup(hrDestStorage, v1Parsed.preview.backup, 'user-hr-c', 'replace', { allowCrossAccount: true }).ok, 'Legacy replace succeeds')
assertEqual(loadHabitsRoutinesState(hrDestStorage, getHabitsRoutinesStorageKey('user-hr-c')).habits.length, 1, 'Existing habits preserved on legacy replace')

// Malformed habitsAndRoutines rejected
const badHr = { ...v1Backup, schemaVersion: 2, data: { ...v1Backup.data, habitsAndRoutines: { habits: 'bad' } } }
assert(!parseAndValidateBackup(JSON.stringify(badHr), 'u1').ok, 'Non-array habits rejected')
console.log('[PASS] 10. Habits & Routines export, isolation, restore, legacy preservation & validation')

console.log('\nAll 10 personal backup & restore tests passed!')
