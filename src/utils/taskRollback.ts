export type FieldVersions = Record<string, number>

export interface RollbackEvaluation<T> {
  nextTask: T
  rolledBackKeys: (keyof T)[]
  skippedKeys: (keyof T)[]
  nextFieldVersions: FieldVersions
}

/**
 * Pure evaluation function that determines which fields should be reverted.
 * A field is reverted if and only if its current version matches the operation's version,
 * meaning no newer mutation has modified that field in the interim.
 *
 * If a field is reverted, its version is restored to prevFieldVersions (or removed if initial).
 */
export function evaluateFieldRollback<T extends object>(
  currentTask: T,
  updates: Partial<T>,
  previousFields: Partial<T>,
  opFieldVersions: FieldVersions,
  currentFieldVersions: FieldVersions,
  prevFieldVersions?: FieldVersions
): RollbackEvaluation<T> {
  const nextTask = { ...currentTask }
  const rolledBackKeys: (keyof T)[] = []
  const skippedKeys: (keyof T)[] = []
  const nextFieldVersions = { ...currentFieldVersions }

  for (const key of Object.keys(updates) as (keyof T)[]) {
    const k = String(key)
    const opVer = opFieldVersions[k]
    const currentVer = currentFieldVersions[k]

    // Revert field iff no newer mutation has changed this field
    if (opVer !== undefined && currentVer !== undefined && opVer === currentVer) {
      Object.assign(nextTask, { [key]: previousFields[key] })
      rolledBackKeys.push(key)
      if (prevFieldVersions && prevFieldVersions[k] !== undefined) {
        nextFieldVersions[k] = prevFieldVersions[k]
      } else {
        delete nextFieldVersions[k]
      }
    } else {
      skippedKeys.push(key)
    }
  }

  return { nextTask, rolledBackKeys, skippedKeys, nextFieldVersions }
}

/**
 * Pure helper function returning the rolled-back task directly.
 */
export function applyFieldRollback<T extends object>(
  currentTask: T,
  updates: Partial<T>,
  previousFields: Partial<T>,
  opFieldVersions: FieldVersions,
  currentFieldVersions: FieldVersions
): T {
  return evaluateFieldRollback(
    currentTask,
    updates,
    previousFields,
    opFieldVersions,
    currentFieldVersions
  ).nextTask
}
