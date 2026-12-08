import type { Task } from '../types'

export type FieldConflictStatus =
  | 'local-only'
  | 'server-only'
  | 'same-field-conflict'
  | 'converged'

export interface FieldComparison {
  key: string
  label: string
  baseValue: unknown
  localValue: unknown
  serverValue: unknown
  status: FieldConflictStatus
}

export interface UpdateConflictAnalysis {
  hasBaseSnapshot: boolean
  hasCollections: boolean
  fields: FieldComparison[]
  canSafeReapply: boolean
  allConverged: boolean
}

const FIELD_LABELS: Record<string, string> = {
  title: 'Title',
  description: 'Notes',
  date: 'Date',
  priority: 'Priority',
  recurrence: 'Repeat',
  reminder_time: 'Reminder',
  reminder_enabled: 'Reminder enabled',
  completed: 'Status',
  order_index: 'Order',
}

function valuesEqual(a: unknown, b: unknown): boolean {
  return (a ?? null) === (b ?? null)
}

export function formatConflictValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return 'None'
  if (typeof value === 'boolean') return value ? 'Completed' : 'Incomplete'
  return String(value)
}

export function analyzeUpdateConflict(
  baseSnapshot: Record<string, unknown> | undefined,
  dataObj: Record<string, unknown>,
  serverTask: Task | undefined
): UpdateConflictAnalysis {
  const hasBaseSnapshot = Boolean(baseSnapshot && typeof baseSnapshot === 'object')
  const hasSubtaskChange =
    Array.isArray(dataObj.p_subtasks) &&
    (dataObj.p_subtasks.length > 0 || (serverTask?.subtasks?.length ?? 0) > 0)
  const hasTagChange =
    Array.isArray(dataObj.p_tag_ids) &&
    (dataObj.p_tag_ids.length > 0 || (serverTask?.tags?.length ?? 0) > 0)
  const hasCollections = hasSubtaskChange || hasTagChange

  const patchObj =
    dataObj.p_patch && typeof dataObj.p_patch === 'object'
      ? (dataObj.p_patch as Record<string, unknown>)
      : {}

  const fields: FieldComparison[] = []

  if (hasBaseSnapshot && baseSnapshot) {
    const keys = Object.keys(patchObj).filter((k) => k in FIELD_LABELS)
    for (const key of keys) {
      const baseValue = baseSnapshot[key]
      const localValue = patchObj[key]
      const serverValue = serverTask ? (serverTask as unknown as Record<string, unknown>)[key] : undefined

      const localChanged = !valuesEqual(localValue, baseValue)
      if (!localChanged) continue

      let status: FieldConflictStatus = 'local-only'
      if (serverTask) {
        const serverChanged = !valuesEqual(serverValue, baseValue)
        if (valuesEqual(localValue, serverValue)) {
          status = 'converged'
        } else if (serverChanged) {
          status = 'same-field-conflict'
        } else {
          status = 'local-only'
        }
      }

      fields.push({
        key,
        label: FIELD_LABELS[key] || key,
        baseValue,
        localValue,
        serverValue,
        status,
      })
    }
  }

  const hasSameFieldConflict = fields.some((f) => f.status === 'same-field-conflict')
  const allConverged =
    hasBaseSnapshot &&
    Boolean(serverTask) &&
    !hasCollections &&
    fields.length > 0 &&
    fields.every((f) => f.status === 'converged')

  const canSafeReapply =
    hasBaseSnapshot &&
    Boolean(serverTask) &&
    !hasCollections &&
    !hasSameFieldConflict

  return {
    hasBaseSnapshot,
    hasCollections,
    fields,
    canSafeReapply,
    allConverged,
  }
}
