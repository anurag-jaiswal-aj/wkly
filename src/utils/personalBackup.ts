import {
  FocusSessionRecord,
  getFocusHistoryStorageKey,
  loadFocusHistory,
} from './focusTimer'
import {
  getPersonalPlanStorageKey,
  loadPersonalPlanIds,
} from './personalPlan'
import {
  DismissedCalibrationMap,
  getDismissedCalibrationKey,
  loadDismissedCalibrations,
} from './planningInsights'
import {
  getDailyCapacityStorageKey,
  getTaskEstimatesStorageKey,
  loadDailyCapacity,
  loadTaskEstimates,
  TaskEstimateMap,
} from './timeBudget'
import {
  generateTemplateId,
  getTaskTemplatesStorageKey,
  loadTaskTemplates,
  sanitizeTaskTemplate,
  TASK_TEMPLATES_SCHEMA_VERSION,
  TaskTemplate,
} from './taskTemplates'
import {
  getTimeBlocksStorageKey,
  loadTimeBlocks,
  sanitizeTimeBlock,
  TIME_BLOCKS_SCHEMA_VERSION,
  TimeBlock,
} from './timeBlocks'
import {
  getWorkPreferencesStorageKey,
  loadWorkPreferences,
  sanitizeWorkPreferences,
  type WorkPreferences,
} from './workPreferences'
import {
  getProjectsGoalsStorageKey,
  loadProjectsGoalsState,
  PROJECTS_GOALS_SCHEMA_VERSION,
  sanitizeProjectsGoalsState,
  type ProjectsGoalsState,
} from './projectsAndGoals'
import {
  getHabitsRoutinesStorageKey,
  HABITS_ROUTINES_SCHEMA_VERSION,
  loadHabitsRoutinesState,
  sanitizeHabitsRoutinesState,
  type HabitsRoutinesState,
} from './habitsAndRoutines'
import {
  getKnowledgeHubStorageKey,
  loadKnowledgeHubState,
  saveKnowledgeHubState,
  type KnowledgeHubState,
} from './knowledgeHub'

export const BACKUP_FORMAT = 'wkly-personal-backup' as const
export const BACKUP_SCHEMA_VERSION = 2 as const
export const BACKUP_APP_ID = 'wkly' as const
export const MAX_BACKUP_BYTES = 5 * 1024 * 1024 // 5 MB

export type BackupCategory =
  | 'personalPlans'
  | 'taskEstimates'
  | 'dailyCapacities'
  | 'focusHistory'
  | 'dismissedCalibrations'
  | 'taskTemplates'
  | 'timeBlocks'
  | 'workPreferences'
  | 'projectsAndGoals'
  | 'habitsAndRoutines'
  | 'knowledgeHub'
  | 'homeSections'
  | 'savedViews'

export type ImportStrategy = 'merge' | 'replace'

export interface PersonalBackupV1 {
  format: typeof BACKUP_FORMAT
  schemaVersion: 1 | 2
  app: typeof BACKUP_APP_ID
  exportedAt: string
  sourceUserId: string
  categories: BackupCategory[]
  data: {
    personalPlans: Record<string, string[]>
    taskEstimates: TaskEstimateMap
    dailyCapacities: Record<string, number>
    focusHistory: FocusSessionRecord[]
    dismissedCalibrations: DismissedCalibrationMap
    taskTemplates?: TaskTemplate[]
    timeBlocks?: TimeBlock[]
    workPreferences?: WorkPreferences
    projectsAndGoals?: ProjectsGoalsState
    habitsAndRoutines?: HabitsRoutinesState
    knowledgeHub?: KnowledgeHubState
    homeSections?: Record<string, boolean>
    savedViews?: unknown[]
  }
}

export interface BackupCategoryCounts {
  personalPlans: number
  taskEstimates: number
  dailyCapacities: number
  focusHistory: number
  dismissedCalibrations: number
  taskTemplates: number
  timeBlocks: number
  workPreferences: number
  projectsAndGoals: number
  habitsAndRoutines: number
}

export interface BackupPreview {
  backup: PersonalBackupV1
  exportedAt: string
  sourceUserId: string
  categories: BackupCategory[]
  counts: BackupCategoryCounts
  invalidRecordCount: number
  crossAccountMismatch: boolean
}

export interface ExportResult {
  ok: boolean
  backup?: PersonalBackupV1
  filename?: string
  counts?: BackupCategoryCounts
  error?: string
}

export interface ImportResult {
  ok: boolean
  counts?: BackupCategoryCounts
  error?: string
  rolledBack?: boolean
}

const DATE_KEY_REGEX = /^\d{4}-\d{2}-\d{2}$/
const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype'])

function isSafeKey(key: string): boolean {
  return key.length > 0 && !UNSAFE_KEYS.has(key)
}

function isValidCalendarDate(dateStr: string): boolean {
  if (!DATE_KEY_REGEX.test(dateStr)) return false
  const [y, m, d] = dateStr.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d))
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d
}

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val)
}

function listStorageKeys(storage: Pick<Storage, 'length' | 'key'>): string[] {
  const keys: string[] = []
  for (let i = 0; i < storage.length; i++) {
    const k = storage.key(i)
    if (k !== null) keys.push(k)
  }
  return keys
}

export function exportPersonalBackup(
  storage: Pick<Storage, 'getItem' | 'length' | 'key'> | null | undefined,
  userId?: string | null,
  nowDate: Date = new Date()
): ExportResult {
  if (!storage) {
    return { ok: false, error: 'Browser storage is unavailable.' }
  }

  try {
    const uid = userId || 'anon'
    const allKeys = listStorageKeys(storage)

    const planPrefix = `wkly_personal_plan_${uid}_`
    const personalPlans: Record<string, string[]> = {}
    for (const k of allKeys) {
      if (k.startsWith(planPrefix)) {
        const dateStr = k.slice(planPrefix.length)
        if (DATE_KEY_REGEX.test(dateStr)) {
          const ids = loadPersonalPlanIds(storage, k)
          if (ids.length > 0) personalPlans[dateStr] = ids
        }
      }
    }

    const capacityPrefix = `wkly_daily_capacity_${uid}_`
    const dailyCapacities: Record<string, number> = {}
    for (const k of allKeys) {
      if (k.startsWith(capacityPrefix)) {
        const dateStr = k.slice(capacityPrefix.length)
        if (DATE_KEY_REGEX.test(dateStr)) {
          const cap = loadDailyCapacity(storage, k)
          if (cap !== null) dailyCapacities[dateStr] = cap
        }
      }
    }

    const taskEstimates = loadTaskEstimates(storage, getTaskEstimatesStorageKey(userId))
    const focusHistory = loadFocusHistory(storage, getFocusHistoryStorageKey(userId))
    const dismissedCalibrations = loadDismissedCalibrations(
      storage,
      getDismissedCalibrationKey(userId)
    )
    const taskTemplates = loadTaskTemplates(storage, getTaskTemplatesStorageKey(userId))
    const timeBlocks = loadTimeBlocks(storage, getTimeBlocksStorageKey(userId))
    const workPrefsKey = getWorkPreferencesStorageKey(userId)
    const hasWorkPrefs = workPrefsKey !== null && storage.getItem(workPrefsKey) !== null
    const workPreferences = hasWorkPrefs
      ? sanitizeWorkPreferences(loadWorkPreferences(storage, workPrefsKey))
      : undefined
    const projectsGoalsKey = getProjectsGoalsStorageKey(userId)
    const hasProjectsGoals = projectsGoalsKey !== null && storage.getItem(projectsGoalsKey) !== null
    const projectsAndGoals = hasProjectsGoals
      ? sanitizeProjectsGoalsState(loadProjectsGoalsState(storage, projectsGoalsKey)).state
      : undefined
    const habitsRoutinesKey = getHabitsRoutinesStorageKey(userId)
    const hasHabitsRoutines = habitsRoutinesKey !== null && storage.getItem(habitsRoutinesKey) !== null
    const habitsAndRoutines = hasHabitsRoutines
      ? sanitizeHabitsRoutinesState(loadHabitsRoutinesState(storage, habitsRoutinesKey)).state
      : undefined

    const categories: BackupCategory[] = [
      'personalPlans',
      'taskEstimates',
      'dailyCapacities',
      'focusHistory',
      'dismissedCalibrations',
      'taskTemplates',
      'timeBlocks',
    ]
    if (workPreferences !== undefined) {
      categories.push('workPreferences')
    }
    if (projectsAndGoals !== undefined) {
      categories.push('projectsAndGoals')
    }
    if (habitsAndRoutines !== undefined) {
      categories.push('habitsAndRoutines')
    }
    const knowledgeHub = uid ? loadKnowledgeHubState(storage, uid) : undefined
    if (knowledgeHub && (knowledgeHub.notes.length > 0 || knowledgeHub.collections.length > 0)) {
      categories.push('knowledgeHub')
    }

  const backup: PersonalBackupV1 = {
      format: BACKUP_FORMAT,
      schemaVersion: BACKUP_SCHEMA_VERSION,
      app: BACKUP_APP_ID,
      exportedAt: nowDate.toISOString(),
      sourceUserId: uid,
      categories,
      data: {
        personalPlans,
        taskEstimates,
        dailyCapacities,
        focusHistory,
        dismissedCalibrations,
        taskTemplates,
        ...(knowledgeHub && (knowledgeHub.notes.length > 0 || knowledgeHub.collections.length > 0)
          ? { knowledgeHub }
          : {}),
        timeBlocks,
        ...(workPreferences !== undefined ? { workPreferences } : {}),
        ...(projectsAndGoals !== undefined ? { projectsAndGoals } : {}),
        ...(habitsAndRoutines !== undefined ? { habitsAndRoutines } : {}),
      },
    }

    const dateTag = nowDate.toISOString().slice(0, 10)
    return {
      ok: true,
      backup,
      filename: `wkly-backup-${dateTag}.json`,
      counts: {
        personalPlans: Object.keys(personalPlans).length,
        taskEstimates: Object.keys(taskEstimates).length,
        dailyCapacities: Object.keys(dailyCapacities).length,
        focusHistory: focusHistory.length,
        dismissedCalibrations: Object.keys(dismissedCalibrations).length,
        taskTemplates: taskTemplates.length,
        timeBlocks: timeBlocks.length,
        workPreferences: workPreferences !== undefined ? 1 : 0,
        projectsAndGoals: projectsAndGoals
          ? projectsAndGoals.projects.length + projectsAndGoals.goals.length
          : 0,
        habitsAndRoutines: habitsAndRoutines
          ? habitsAndRoutines.habits.length + habitsAndRoutines.routines.length
          : 0,
      },
    }
  } catch {
    return { ok: false, error: 'Failed to read personal data from browser storage.' }
  }
}

export function parseAndValidateBackup(
  rawText: string,
  activeUserId?: string | null
): { ok: true; preview: BackupPreview } | { ok: false; error: string } {
  if (typeof rawText !== 'string' || rawText.trim().length === 0) {
    return { ok: false, error: 'Backup file is empty.' }
  }
  if (rawText.length > MAX_BACKUP_BYTES) {
    return { ok: false, error: 'Backup file exceeds the 5 MB size limit.' }
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(rawText)
  } catch {
    return { ok: false, error: 'Backup file is not valid JSON.' }
  }

  if (!isPlainObject(parsed)) {
    return { ok: false, error: 'Backup root must be a JSON object.' }
  }
  if (parsed.format !== BACKUP_FORMAT) {
    return { ok: false, error: 'Unsupported backup format.' }
  }
  if (parsed.schemaVersion !== 1 && parsed.schemaVersion !== BACKUP_SCHEMA_VERSION) {
    return {
      ok: false,
      error: `Unsupported backup schema version: ${String(parsed.schemaVersion)}.`,
    }
  }
  if (parsed.app !== BACKUP_APP_ID) {
    return { ok: false, error: 'Backup does not belong to Wkly.' }
  }
  if (typeof parsed.exportedAt !== 'string' || Number.isNaN(Date.parse(parsed.exportedAt))) {
    return { ok: false, error: 'Backup is missing a valid export timestamp.' }
  }
  if (typeof parsed.sourceUserId !== 'string' || parsed.sourceUserId.length === 0) {
    return { ok: false, error: 'Backup is missing source user ownership metadata.' }
  }
  if (!isPlainObject(parsed.data)) {
    return { ok: false, error: 'Backup is missing data payload.' }
  }

  const rawData = parsed.data
  let invalidRecordCount = 0

  // 1. personalPlans
  const personalPlans: Record<string, string[]> = {}
  if (rawData.personalPlans !== undefined) {
    if (!isPlainObject(rawData.personalPlans)) {
      return { ok: false, error: 'Invalid personalPlans structure.' }
    }
    for (const [dateStr, ids] of Object.entries(rawData.personalPlans)) {
      if (!isValidCalendarDate(dateStr) || !Array.isArray(ids)) {
        invalidRecordCount++
        continue
      }
      const cleanIds: string[] = []
      const seen = new Set<string>()
      for (const id of ids) {
        if (typeof id === 'string' && id.length > 0 && !seen.has(id)) {
          seen.add(id)
          cleanIds.push(id)
        } else {
          invalidRecordCount++
        }
      }
      if (cleanIds.length > 0) personalPlans[dateStr] = cleanIds
    }
  }

  // 2. taskEstimates
  const taskEstimates: TaskEstimateMap = {}
  if (rawData.taskEstimates !== undefined) {
    if (!isPlainObject(rawData.taskEstimates)) {
      return { ok: false, error: 'Invalid taskEstimates structure.' }
    }
    for (const [taskId, mins] of Object.entries(rawData.taskEstimates)) {
      if (
        isSafeKey(taskId) &&
        typeof mins === 'number' &&
        Number.isFinite(mins) &&
        mins > 0
      ) {
        taskEstimates[taskId] = Math.round(mins)
      } else {
        invalidRecordCount++
      }
    }
  }

  // 3. dailyCapacities
  const dailyCapacities: Record<string, number> = {}
  if (rawData.dailyCapacities !== undefined) {
    if (!isPlainObject(rawData.dailyCapacities)) {
      return { ok: false, error: 'Invalid dailyCapacities structure.' }
    }
    for (const [dateStr, mins] of Object.entries(rawData.dailyCapacities)) {
      if (
        isValidCalendarDate(dateStr) &&
        typeof mins === 'number' &&
        Number.isFinite(mins) &&
        mins > 0
      ) {
        dailyCapacities[dateStr] = Math.round(mins)
      } else {
        invalidRecordCount++
      }
    }
  }

  // 4. focusHistory
  const focusHistory: FocusSessionRecord[] = []
  const seenSessionIds = new Set<string>()
  if (rawData.focusHistory !== undefined) {
    if (!Array.isArray(rawData.focusHistory)) {
      return { ok: false, error: 'Invalid focusHistory structure.' }
    }
    for (const item of rawData.focusHistory) {
      if (
        isPlainObject(item) &&
        typeof item.id === 'string' &&
        item.id.length > 0 &&
        typeof item.date === 'string' &&
        isValidCalendarDate(item.date) &&
        typeof item.durationSeconds === 'number' &&
        Number.isFinite(item.durationSeconds) &&
        item.durationSeconds > 0 &&
        (item.taskId === null || (typeof item.taskId === 'string' && item.taskId.length > 0)) &&
        typeof item.completedAtMs === 'number' &&
        Number.isFinite(item.completedAtMs) &&
        item.completedAtMs >= 0
      ) {
        if (!seenSessionIds.has(item.id)) {
          seenSessionIds.add(item.id)
          focusHistory.push({
            id: item.id,
            date: item.date,
            durationSeconds: Math.round(item.durationSeconds),
            taskId: item.taskId,
            completedAtMs: item.completedAtMs,
          })
        } else {
          invalidRecordCount++
        }
      } else {
        invalidRecordCount++
      }
    }
  }

  // 5. dismissedCalibrations
  const dismissedCalibrations: DismissedCalibrationMap = {}
  if (rawData.dismissedCalibrations !== undefined) {
    if (!isPlainObject(rawData.dismissedCalibrations)) {
      return { ok: false, error: 'Invalid dismissedCalibrations structure.' }
    }
    for (const [taskId, count] of Object.entries(rawData.dismissedCalibrations)) {
      if (
        isSafeKey(taskId) &&
        typeof count === 'number' &&
        Number.isFinite(count) &&
        count > 0
      ) {
        dismissedCalibrations[taskId] = Math.round(count)
      } else {
        invalidRecordCount++
      }
    }
  }

  // 6. taskTemplates (optional in v1, present in v2)
  let taskTemplates: TaskTemplate[] | undefined =
    parsed.schemaVersion === 2 ? [] : undefined
  if (rawData.taskTemplates !== undefined) {
    if (!Array.isArray(rawData.taskTemplates)) {
      return { ok: false, error: 'Invalid taskTemplates structure.' }
    }
    const validTemplates: TaskTemplate[] = []
    const seenTemplateIds = new Set<string>()
    for (const rawTpl of rawData.taskTemplates) {
      const sanitized = sanitizeTaskTemplate(rawTpl)
      if (sanitized && !seenTemplateIds.has(sanitized.id)) {
        seenTemplateIds.add(sanitized.id)
        validTemplates.push(sanitized)
      } else {
        invalidRecordCount++
      }
    }
    taskTemplates = validTemplates
  }

  // 7. timeBlocks (optional)
  let timeBlocks: TimeBlock[] | undefined
  if (rawData.timeBlocks !== undefined) {
    if (!Array.isArray(rawData.timeBlocks)) {
      return { ok: false, error: 'Invalid timeBlocks structure.' }
    }
    const validBlocks: TimeBlock[] = []
    const seenBlockIds = new Set<string>()
    for (const rawBlk of rawData.timeBlocks) {
      const sanitized = sanitizeTimeBlock(rawBlk)
      if (sanitized && !seenBlockIds.has(sanitized.id)) {
        seenBlockIds.add(sanitized.id)
        validBlocks.push(sanitized)
      } else {
        invalidRecordCount++
      }
    }
    timeBlocks = validBlocks
  }

  let workPreferences: WorkPreferences | undefined
  if (rawData.workPreferences !== undefined) {
    if (!isPlainObject(rawData.workPreferences)) {
      return { ok: false, error: 'Invalid workPreferences structure.' }
    }
    workPreferences = sanitizeWorkPreferences(rawData.workPreferences)
  }

  let projectsAndGoals: ProjectsGoalsState | undefined
  if (rawData.projectsAndGoals !== undefined) {
    if (!isPlainObject(rawData.projectsAndGoals)) {
      return { ok: false, error: 'Invalid projectsAndGoals structure.' }
    }
    const rawPg = rawData.projectsAndGoals
    if (rawPg.projects !== undefined && !Array.isArray(rawPg.projects)) {
      return { ok: false, error: 'Invalid projectsAndGoals.projects structure.' }
    }
    if (rawPg.goals !== undefined && !Array.isArray(rawPg.goals)) {
      return { ok: false, error: 'Invalid projectsAndGoals.goals structure.' }
    }
    if (rawPg.taskProjectMap !== undefined && !isPlainObject(rawPg.taskProjectMap)) {
      return { ok: false, error: 'Invalid projectsAndGoals.taskProjectMap structure.' }
    }
    const sanitizedPg = sanitizeProjectsGoalsState(rawPg)
    projectsAndGoals = sanitizedPg.state
    invalidRecordCount += sanitizedPg.invalidRecordCount
  }

  let habitsAndRoutines: HabitsRoutinesState | undefined
  if (rawData.habitsAndRoutines !== undefined) {
    if (!isPlainObject(rawData.habitsAndRoutines)) {
      return { ok: false, error: 'Invalid habitsAndRoutines structure.' }
    }
    const rawHr = rawData.habitsAndRoutines
    if (rawHr.habits !== undefined && !Array.isArray(rawHr.habits)) {
      return { ok: false, error: 'Invalid habitsAndRoutines.habits structure.' }
    }
    if (rawHr.records !== undefined && !Array.isArray(rawHr.records)) {
      return { ok: false, error: 'Invalid habitsAndRoutines.records structure.' }
    }
    if (rawHr.routines !== undefined && !Array.isArray(rawHr.routines)) {
      return { ok: false, error: 'Invalid habitsAndRoutines.routines structure.' }
    }
    if (rawHr.sessions !== undefined && !Array.isArray(rawHr.sessions)) {
      return { ok: false, error: 'Invalid habitsAndRoutines.sessions structure.' }
    }
    const sanitizedHr = sanitizeHabitsRoutinesState(rawHr)
    habitsAndRoutines = sanitizedHr.state
    invalidRecordCount += sanitizedHr.invalidRecordCount
  }

  const categories: BackupCategory[] = [
    'personalPlans',
    'taskEstimates',
    'dailyCapacities',
    'focusHistory',
    'dismissedCalibrations',
  ]
  if (taskTemplates !== undefined) {
    categories.push('taskTemplates')
  }
  if (timeBlocks !== undefined) {
    categories.push('timeBlocks')
  }
  if (workPreferences !== undefined) {
    categories.push('workPreferences')
  }
  if (projectsAndGoals !== undefined) {
    categories.push('projectsAndGoals')
  }
  if (habitsAndRoutines !== undefined) {
    categories.push('habitsAndRoutines')
  }

  const knowledgeHub =
    rawData.knowledgeHub && typeof rawData.knowledgeHub === 'object'
      ? (rawData.knowledgeHub as PersonalBackupV1['data']['knowledgeHub'])
      : undefined
  if (knowledgeHub) {
    categories.push('knowledgeHub')
  }

  const backup: PersonalBackupV1 = {
    format: BACKUP_FORMAT,
    schemaVersion: parsed.schemaVersion,
    app: BACKUP_APP_ID,
    exportedAt: parsed.exportedAt,
    sourceUserId: parsed.sourceUserId,
    categories,
    data: {
      personalPlans,
      taskEstimates,
      dailyCapacities,
      focusHistory,
      dismissedCalibrations,
      ...(taskTemplates !== undefined ? { taskTemplates } : {}),
      ...(timeBlocks !== undefined ? { timeBlocks } : {}),
      ...(workPreferences !== undefined ? { workPreferences } : {}),
      ...(projectsAndGoals !== undefined ? { projectsAndGoals } : {}),
      ...(habitsAndRoutines !== undefined ? { habitsAndRoutines } : {}),
      ...(knowledgeHub !== undefined ? { knowledgeHub } : {}),
    },
  }

  const activeUid = activeUserId || 'anon'
  return {
    ok: true,
    preview: {
      backup,
      exportedAt: backup.exportedAt,
      sourceUserId: backup.sourceUserId,
      categories: backup.categories,
      counts: {
        personalPlans: Object.keys(personalPlans).length,
        taskEstimates: Object.keys(taskEstimates).length,
        dailyCapacities: Object.keys(dailyCapacities).length,
        focusHistory: focusHistory.length,
        dismissedCalibrations: Object.keys(dismissedCalibrations).length,
        taskTemplates: taskTemplates?.length ?? 0,
        timeBlocks: timeBlocks?.length ?? 0,
        workPreferences: workPreferences !== undefined ? 1 : 0,
        projectsAndGoals: projectsAndGoals
          ? projectsAndGoals.projects.length + projectsAndGoals.goals.length
          : 0,
        habitsAndRoutines: habitsAndRoutines
          ? habitsAndRoutines.habits.length + habitsAndRoutines.routines.length
          : 0,
      },
      invalidRecordCount,
      crossAccountMismatch: backup.sourceUserId !== activeUid,
    },
  }
}

export function applyPersonalBackup(
  storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'length' | 'key'> | null | undefined,
  backup: PersonalBackupV1,
  activeUserId: string | null | undefined,
  strategy: ImportStrategy,
  options: { allowCrossAccount?: boolean } = {}
): ImportResult {
  if (!storage) {
    return { ok: false, error: 'Browser storage is unavailable.' }
  }

  const activeUid = activeUserId || 'anon'
  if (backup.sourceUserId !== activeUid && !options.allowCrossAccount) {
    return {
      ok: false,
      error: 'Backup belongs to a different account. Confirm cross-account import to proceed.',
    }
  }

  const allKeys = listStorageKeys(storage)
  const planPrefix = `wkly_personal_plan_${activeUid}_`
  const capacityPrefix = `wkly_daily_capacity_${activeUid}_`
  const estimatesKey = getTaskEstimatesStorageKey(activeUserId)
  const historyKey = getFocusHistoryStorageKey(activeUserId)
  const dismissedKey = getDismissedCalibrationKey(activeUserId)
  const templatesKey = getTaskTemplatesStorageKey(activeUserId)
  const timeBlocksKey = getTimeBlocksStorageKey(activeUserId)
  const workPrefsKey = getWorkPreferencesStorageKey(activeUserId)
  const projectsGoalsKey = getProjectsGoalsStorageKey(activeUserId)
  const habitsRoutinesKey = getHabitsRoutinesStorageKey(activeUserId)

  // Snapshot all keys that may be touched for atomic rollback
  const keysToSnapshot = new Set<string>([estimatesKey, historyKey, dismissedKey, templatesKey, timeBlocksKey])
  if (workPrefsKey) {
    keysToSnapshot.add(workPrefsKey)
  }
  if (projectsGoalsKey) {
    keysToSnapshot.add(projectsGoalsKey)
  }
  if (habitsRoutinesKey) {
    keysToSnapshot.add(habitsRoutinesKey)
  }
  if (activeUserId) {
    keysToSnapshot.add(getKnowledgeHubStorageKey(activeUserId))
  }
  for (const k of allKeys) {
    if (k.startsWith(planPrefix) || k.startsWith(capacityPrefix)) {
      keysToSnapshot.add(k)
    }
  }
  for (const dateStr of Object.keys(backup.data.personalPlans)) {
    keysToSnapshot.add(getPersonalPlanStorageKey(activeUserId, dateStr))
  }
  for (const dateStr of Object.keys(backup.data.dailyCapacities)) {
    keysToSnapshot.add(getDailyCapacityStorageKey(activeUserId, dateStr))
  }

  const snapshot = new Map<string, string | null>()
  for (const k of keysToSnapshot) {
    snapshot.set(k, storage.getItem(k))
  }

  try {
    if (strategy === 'replace') {
      for (const k of allKeys) {
        if (k.startsWith(planPrefix) || k.startsWith(capacityPrefix)) {
          storage.removeItem(k)
        }
      }
      for (const [dateStr, ids] of Object.entries(backup.data.personalPlans)) {
        storage.setItem(getPersonalPlanStorageKey(activeUserId, dateStr), JSON.stringify(ids))
      }
      for (const [dateStr, mins] of Object.entries(backup.data.dailyCapacities)) {
        storage.setItem(getDailyCapacityStorageKey(activeUserId, dateStr), String(mins))
      }
      storage.setItem(estimatesKey, JSON.stringify(backup.data.taskEstimates))
      storage.setItem(historyKey, JSON.stringify(backup.data.focusHistory))
      storage.setItem(dismissedKey, JSON.stringify(backup.data.dismissedCalibrations))
      if (backup.data.taskTemplates !== undefined) {
        storage.setItem(
          templatesKey,
          JSON.stringify({
            version: TASK_TEMPLATES_SCHEMA_VERSION,
            templates: backup.data.taskTemplates,
          })
        )
      }
      if (backup.data.timeBlocks !== undefined) {
        storage.setItem(
          timeBlocksKey,
          JSON.stringify({
            version: TIME_BLOCKS_SCHEMA_VERSION,
            blocks: backup.data.timeBlocks,
          })
        )
      }
      if (backup.data.workPreferences !== undefined && workPrefsKey) {
        storage.setItem(
          workPrefsKey,
          JSON.stringify(sanitizeWorkPreferences(backup.data.workPreferences))
        )
      }
      if (backup.data.projectsAndGoals !== undefined && projectsGoalsKey) {
        const sanitizedPg = sanitizeProjectsGoalsState(backup.data.projectsAndGoals).state
        storage.setItem(projectsGoalsKey, JSON.stringify(sanitizedPg))
      }
      if (backup.data.knowledgeHub !== undefined && activeUid) {
        const existingKh = loadKnowledgeHubState(storage, activeUid)
        const existingNoteIds = new Set(existingKh.notes.map((n) => n.id))
        const existingColIds = new Set(existingKh.collections.map((c) => c.id))
        const mergedNotes = [
          ...existingKh.notes,
          ...backup.data.knowledgeHub.notes.filter((n) => !existingNoteIds.has(n.id)),
        ]
        const mergedCols = [
          ...existingKh.collections,
          ...backup.data.knowledgeHub.collections.filter((c) => !existingColIds.has(c.id)),
        ]
        saveKnowledgeHubState(storage, activeUid, {
          schemaVersion: 1,
          notes: mergedNotes,
          collections: mergedCols,
        })
      }

      if (backup.data.habitsAndRoutines !== undefined && habitsRoutinesKey) {
        const sanitizedHr = sanitizeHabitsRoutinesState(backup.data.habitsAndRoutines).state
        storage.setItem(habitsRoutinesKey, JSON.stringify(sanitizedHr))
      }
    } else {
      // Merge strategy
      for (const [dateStr, importedIds] of Object.entries(backup.data.personalPlans)) {
        const key = getPersonalPlanStorageKey(activeUserId, dateStr)
        const existing = loadPersonalPlanIds(storage, key)
        const merged = [...existing]
        const seen = new Set(existing)
        for (const id of importedIds) {
          if (!seen.has(id)) {
            seen.add(id)
            merged.push(id)
          }
        }
        storage.setItem(key, JSON.stringify(merged))
      }

      for (const [dateStr, importedCap] of Object.entries(backup.data.dailyCapacities)) {
        const key = getDailyCapacityStorageKey(activeUserId, dateStr)
        const existing = loadDailyCapacity(storage, key)
        if (existing === null) {
          storage.setItem(key, String(importedCap))
        }
      }

      const existingEstimates = loadTaskEstimates(storage, estimatesKey)
      const mergedEstimates: TaskEstimateMap = { ...backup.data.taskEstimates, ...existingEstimates }
      storage.setItem(estimatesKey, JSON.stringify(mergedEstimates))

      const existingHistory = loadFocusHistory(storage, historyKey)
      const seenIds = new Set(existingHistory.map((r) => r.id))
      const mergedHistory = [...existingHistory]
      for (const rec of backup.data.focusHistory) {
        if (!seenIds.has(rec.id)) {
          seenIds.add(rec.id)
          mergedHistory.push(rec)
        }
      }
      storage.setItem(historyKey, JSON.stringify(mergedHistory))

      const existingDismissed = loadDismissedCalibrations(storage, dismissedKey)
      const mergedDismissed: DismissedCalibrationMap = { ...existingDismissed }
      for (const [taskId, count] of Object.entries(backup.data.dismissedCalibrations)) {
        mergedDismissed[taskId] = Math.max(mergedDismissed[taskId] ?? 0, count)
      }
      storage.setItem(dismissedKey, JSON.stringify(mergedDismissed))

      if (backup.data.taskTemplates !== undefined) {
        const existingTemplates = loadTaskTemplates(storage, templatesKey)
        const existingById = new Map(existingTemplates.map((t) => [t.id, t]))
        const mergedTemplates = [...existingTemplates]
        const usedIds = new Set(existingTemplates.map((t) => t.id))

        for (const imported of backup.data.taskTemplates) {
          const existing = existingById.get(imported.id)
          if (!existing) {
            mergedTemplates.push(imported)
            usedIds.add(imported.id)
          } else {
            const sameContent =
              existing.name === imported.name &&
              JSON.stringify(existing.items) === JSON.stringify(imported.items)
            if (!sameContent) {
              let newId = generateTemplateId()
              while (usedIds.has(newId)) {
                newId = generateTemplateId()
              }
              mergedTemplates.push({ ...imported, id: newId })
              usedIds.add(newId)
            }
          }
        }
        storage.setItem(
          templatesKey,
          JSON.stringify({
            version: TASK_TEMPLATES_SCHEMA_VERSION,
            templates: mergedTemplates,
          })
        )
      }

      if (backup.data.timeBlocks !== undefined) {
        const existingBlocks = loadTimeBlocks(storage, timeBlocksKey)
        const seenBlockIds = new Set(existingBlocks.map((b) => b.id))
        const mergedBlocks = [...existingBlocks]
        for (const blk of backup.data.timeBlocks) {
          if (!seenBlockIds.has(blk.id)) {
            seenBlockIds.add(blk.id)
            mergedBlocks.push(blk)
          }
        }
        storage.setItem(
          timeBlocksKey,
          JSON.stringify({
            version: TIME_BLOCKS_SCHEMA_VERSION,
            blocks: mergedBlocks,
          })
        )
      }

      if (backup.data.workPreferences !== undefined && workPrefsKey && storage.getItem(workPrefsKey) === null) {
        storage.setItem(
          workPrefsKey,
          JSON.stringify(sanitizeWorkPreferences(backup.data.workPreferences))
        )
      }

      if (backup.data.projectsAndGoals !== undefined && projectsGoalsKey) {
        const existingPg = loadProjectsGoalsState(storage, projectsGoalsKey)
        const importedPg = sanitizeProjectsGoalsState(backup.data.projectsAndGoals).state

        const mergedGoals = [...existingPg.goals]
        const goalIds = new Set(existingPg.goals.map((g) => g.id))
        for (const goal of importedPg.goals) {
          if (!goalIds.has(goal.id)) {
            goalIds.add(goal.id)
            mergedGoals.push(goal)
          }
        }

        const mergedProjects = [...existingPg.projects]
        const projectIds = new Set(existingPg.projects.map((p) => p.id))
        for (const project of importedPg.projects) {
          if (!projectIds.has(project.id)) {
            projectIds.add(project.id)
            mergedProjects.push({
              ...project,
              goalId: project.goalId && goalIds.has(project.goalId) ? project.goalId : null,
            })
          }
        }

        const mergedTaskProjectMap: Record<string, string> = { ...existingPg.taskProjectMap }
        for (const [taskId, projectId] of Object.entries(importedPg.taskProjectMap)) {
          if (!(taskId in mergedTaskProjectMap) && projectIds.has(projectId)) {
            mergedTaskProjectMap[taskId] = projectId
          }
        }

        const mergedTaskDependencies: Record<string, string[]> = {}
        for (const [taskId, deps] of Object.entries(existingPg.taskDependencies ?? {})) {
          mergedTaskDependencies[taskId] = [...deps]
        }
        for (const [taskId, deps] of Object.entries(importedPg.taskDependencies ?? {})) {
          const existingDeps = new Set(mergedTaskDependencies[taskId] ?? [])
          for (const depId of deps) {
            if (depId !== taskId && !existingDeps.has(depId)) {
              existingDeps.add(depId)
            }
          }
          if (existingDeps.size > 0) {
            mergedTaskDependencies[taskId] = Array.from(existingDeps)
          }
        }

        storage.setItem(
          projectsGoalsKey,
          JSON.stringify({
            schemaVersion: PROJECTS_GOALS_SCHEMA_VERSION,
            projects: mergedProjects,
            goals: mergedGoals,
            taskProjectMap: mergedTaskProjectMap,
            taskDependencies: mergedTaskDependencies,
          })
        )
      }

      if (backup.data.knowledgeHub !== undefined && activeUid) {
        const existingKh = loadKnowledgeHubState(storage, activeUid)
        const existingNoteIds = new Set(existingKh.notes.map((n) => n.id))
        const existingColIds = new Set(existingKh.collections.map((c) => c.id))
        const mergedNotes = [
          ...existingKh.notes,
          ...backup.data.knowledgeHub.notes.filter((n) => !existingNoteIds.has(n.id)),
        ]
        const mergedCols = [
          ...existingKh.collections,
          ...backup.data.knowledgeHub.collections.filter((c) => !existingColIds.has(c.id)),
        ]
        saveKnowledgeHubState(storage, activeUid, {
          schemaVersion: 1,
          notes: mergedNotes,
          collections: mergedCols,
        })
      }

      if (backup.data.habitsAndRoutines !== undefined && habitsRoutinesKey) {
        const existingHr = loadHabitsRoutinesState(storage, habitsRoutinesKey)
        const importedHr = sanitizeHabitsRoutinesState(backup.data.habitsAndRoutines).state

        const mergedHabits = [...existingHr.habits]
        const habitIds = new Set(existingHr.habits.map((h) => h.id))
        for (const h of importedHr.habits) {
          if (!habitIds.has(h.id)) {
            habitIds.add(h.id)
            mergedHabits.push(h)
          }
        }

        const mergedRecords = [...existingHr.records]
        const recordKeys = new Set(existingHr.records.map((r) => `${r.habitId}::${r.date}`))
        for (const r of importedHr.records) {
          const k = `${r.habitId}::${r.date}`
          if (!recordKeys.has(k) && habitIds.has(r.habitId)) {
            recordKeys.add(k)
            mergedRecords.push(r)
          }
        }

        const mergedRoutines = [...existingHr.routines]
        const routineIds = new Set(existingHr.routines.map((rt) => rt.id))
        for (const rt of importedHr.routines) {
          if (!routineIds.has(rt.id)) {
            routineIds.add(rt.id)
            mergedRoutines.push(rt)
          }
        }

        const mergedSessions = [...existingHr.sessions]
        const sessionIds = new Set(existingHr.sessions.map((s) => s.id))
        for (const s of importedHr.sessions) {
          if (!sessionIds.has(s.id) && routineIds.has(s.routineId)) {
            sessionIds.add(s.id)
            mergedSessions.push(s)
          }
        }

        storage.setItem(
          habitsRoutinesKey,
          JSON.stringify({
            schemaVersion: HABITS_ROUTINES_SCHEMA_VERSION,
            habits: mergedHabits,
            records: mergedRecords,
            routines: mergedRoutines,
            sessions: mergedSessions,
          })
        )
      }
    }

    return {
      ok: true,
      counts: {
        personalPlans: Object.keys(backup.data.personalPlans).length,
        taskEstimates: Object.keys(backup.data.taskEstimates).length,
        dailyCapacities: Object.keys(backup.data.dailyCapacities).length,
        focusHistory: backup.data.focusHistory.length,
        dismissedCalibrations: Object.keys(backup.data.dismissedCalibrations).length,
        taskTemplates: backup.data.taskTemplates?.length ?? 0,
        timeBlocks: backup.data.timeBlocks?.length ?? 0,
        workPreferences: backup.data.workPreferences !== undefined ? 1 : 0,
        projectsAndGoals: backup.data.projectsAndGoals
          ? backup.data.projectsAndGoals.projects.length + backup.data.projectsAndGoals.goals.length
          : 0,
        habitsAndRoutines: backup.data.habitsAndRoutines
          ? backup.data.habitsAndRoutines.habits.length + backup.data.habitsAndRoutines.routines.length
          : 0,
      },
    }
  } catch {
    // Atomic rollback: remove newly-added keys first to free quota before restoring prior values
    let rollbackFailed = false
    for (const [k, prev] of snapshot.entries()) {
      if (prev === null) {
        try {
          storage.removeItem(k)
        } catch {
          rollbackFailed = true
        }
      }
    }
    for (const [k, prev] of snapshot.entries()) {
      if (prev !== null) {
        try {
          storage.setItem(k, prev)
        } catch {
          rollbackFailed = true
        }
      }
    }
    return {
      ok: false,
      rolledBack: !rollbackFailed,
      error: rollbackFailed
        ? 'Failed to write backup data, and rollback could not restore every key.'
        : 'Failed to write backup data. All changes were rolled back.',
    }
  }
}
