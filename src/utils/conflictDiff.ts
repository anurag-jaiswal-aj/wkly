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

export interface CollectionComparison {
  key: 'subtasks' | 'tags'
  label: string
  localCount: number
  serverCount: number
}

export interface UpdateConflictAnalysis {
  hasBaseSnapshot: boolean
  hasCollections: boolean
  fields: FieldComparison[]
  collections: CollectionComparison[]
  mergedTagIds?: string[]
  minimalPatch: Record<string, unknown>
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

const ISO_TIMESTAMP_PREFIX_RE = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/

function valuesEqual(a: unknown, b: unknown): boolean {
  const normA = a ?? null
  const normB = b ?? null
  if (normA === normB) return true
  if (
    typeof normA === 'string' &&
    typeof normB === 'string' &&
    ISO_TIMESTAMP_PREFIX_RE.test(normA) &&
    ISO_TIMESTAMP_PREFIX_RE.test(normB)
  ) {
    const msA = Date.parse(normA)
    const msB = Date.parse(normB)
    if (!Number.isNaN(msA) && !Number.isNaN(msB)) {
      return msA === msB
    }
  }
  return false
}

export function formatConflictValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return 'None'
  if (typeof value === 'boolean') return value ? 'Completed' : 'Incomplete'
  return String(value)
}

export function analyzeUpdateConflict(
  baseSnapshot: Record<string, unknown> | undefined,
  dataObj: Record<string, unknown>,
  serverTask: Task | undefined,
  availableTagIds?: Set<string>
): UpdateConflictAnalysis {
  const hasBaseSnapshot = Boolean(baseSnapshot && typeof baseSnapshot === 'object')
  const hasSubtaskChange =
    Array.isArray(dataObj.p_subtasks) &&
    (dataObj.p_subtasks.length > 0 || (serverTask?.subtasks?.length ?? 0) > 0)
  const hasTagChange =
    Array.isArray(dataObj.p_tag_ids) &&
    (dataObj.p_tag_ids.length > 0 || (serverTask?.tags?.length ?? 0) > 0)
  const hasCollections = hasSubtaskChange || hasTagChange

  const collections: CollectionComparison[] = []
  if (hasSubtaskChange) {
    collections.push({
      key: 'subtasks',
      label: 'Subtasks',
      localCount: Array.isArray(dataObj.p_subtasks) ? dataObj.p_subtasks.length : 0,
      serverCount: serverTask?.subtasks?.length ?? 0,
    })
  }
  if (hasTagChange) {
    collections.push({
      key: 'tags',
      label: 'Tags',
      localCount: Array.isArray(dataObj.p_tag_ids) ? dataObj.p_tag_ids.length : 0,
      serverCount: serverTask?.tags?.length ?? 0,
    })
  }

  let tagConflict = false
  let mergedTagIds: string[] | undefined
  if (hasTagChange) {
    const baseTagArr = Array.isArray(baseSnapshot?.tag_ids) ? (baseSnapshot.tag_ids as string[]) : null
    if (!hasBaseSnapshot || !baseTagArr || !serverTask) {
      tagConflict = true
    } else {
      const baseSet = new Set(baseTagArr)
      const localSet = new Set((dataObj.p_tag_ids as string[]) ?? [])
      const serverSet = new Set(serverTask.tags?.map((t) => t.id) ?? [])

      const localAdded = [...localSet].filter((id) => !baseSet.has(id))
      const localRemoved = new Set([...baseSet].filter((id) => !localSet.has(id)))
      const serverAdded = [...serverSet].filter((id) => !baseSet.has(id))
      const serverRemoved = new Set([...baseSet].filter((id) => !serverSet.has(id)))

      const addRemoveOverlap =
        localAdded.some((id) => serverRemoved.has(id)) ||
        serverAdded.some((id) => localRemoved.has(id))
      const missingAddedTag =
        availableTagIds !== undefined && localAdded.some((id) => !availableTagIds.has(id))

      if (addRemoveOverlap || missingAddedTag) {
        tagConflict = true
      } else {
        mergedTagIds = [...new Set([...serverSet, ...localAdded])].filter(
          (id) => !localRemoved.has(id)
        )
      }
    }
  }

  const patchObj =
    dataObj.p_patch && typeof dataObj.p_patch === 'object'
      ? (dataObj.p_patch as Record<string, unknown>)
      : {}

  const fields: FieldComparison[] = []
  const minimalPatch: Record<string, unknown> = {}

  if (hasBaseSnapshot && baseSnapshot) {
    const allKeys = Object.keys(patchObj)
    for (const key of allKeys) {
      if (!valuesEqual(patchObj[key], baseSnapshot[key])) {
        minimalPatch[key] = patchObj[key]
      }
    }

    const keys = allKeys.filter((k) => k in FIELD_LABELS)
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
  } else {
    Object.assign(minimalPatch, patchObj)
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
    !hasSubtaskChange &&
    !tagConflict &&
    !hasSameFieldConflict

  return {
    hasBaseSnapshot,
    hasCollections,
    fields,
    collections,
    mergedTagIds,
    minimalPatch,
    canSafeReapply,
    allConverged,
  }
}
