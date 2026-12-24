import type { WorkspaceCategory } from '@/lib/workspaceStateRepo'

export type WorkspaceConflictType =
  | 'same-field'
  | 'delete-vs-edit'
  | 'category-tombstone'
  | 'dependency-cycle'

export type WorkspaceResolutionChoice =
  | 'keep-local'
  | 'keep-server'
  | 'restore-base'
  | 'accept-delete'
  | 'restore-as-new'

export interface WorkspaceConflict {
  category: WorkspaceCategory
  entityOrFieldId: string
  baseValue: unknown
  localValue: unknown
  remoteValue: unknown
  conflictType: WorkspaceConflictType
  choices: WorkspaceResolutionChoice[]
}

export interface WorkspaceMergeResult<T = unknown> {
  merged: T
  autoResolvedCount: number
  conflicts: WorkspaceConflict[]
  needsWrite: boolean
}

function stableEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return false
  return JSON.stringify(a) === JSON.stringify(b)
}

function mergeRecordFields(
  category: WorkspaceCategory,
  prefix: string,
  baseObj: Record<string, unknown>,
  localObj: Record<string, unknown>,
  remoteObj: Record<string, unknown>,
  conflicts: WorkspaceConflict[]
): { merged: Record<string, unknown>; autoResolvedCount: number } {
  const keys = new Set([...Object.keys(baseObj), ...Object.keys(localObj), ...Object.keys(remoteObj)])
  const merged: Record<string, unknown> = {}
  let autoResolvedCount = 0

  for (const key of keys) {
    const b = baseObj[key]
    const l = localObj[key]
    const r = remoteObj[key]

    if (stableEqual(l, r)) {
      if (l !== undefined) merged[key] = l
      continue
    }
    if (stableEqual(l, b)) {
      if (r !== undefined) merged[key] = r
      autoResolvedCount += 1
      continue
    }
    if (stableEqual(r, b)) {
      if (l !== undefined) merged[key] = l
      autoResolvedCount += 1
      continue
    }

    // Genuine same-field conflict; preserve remote in merged until resolved
    if (r !== undefined) merged[key] = r
    conflicts.push({
      category,
      entityOrFieldId: prefix ? `${prefix}.${key}` : key,
      baseValue: b,
      localValue: l,
      remoteValue: r,
      conflictType: 'same-field',
      choices: b !== undefined ? ['keep-local', 'keep-server', 'restore-base'] : ['keep-local', 'keep-server'],
    })
  }

  return { merged, autoResolvedCount }
}

function mergeEntityArrayById(
  category: WorkspaceCategory,
  prefix: string,
  baseArr: Array<Record<string, unknown>>,
  localArr: Array<Record<string, unknown>>,
  remoteArr: Array<Record<string, unknown>>,
  conflicts: WorkspaceConflict[]
): { merged: Array<Record<string, unknown>>; autoResolvedCount: number } {
  const baseById = new Map(baseArr.filter((x) => typeof x?.id === 'string').map((x) => [x.id as string, x]))
  const localById = new Map(localArr.filter((x) => typeof x?.id === 'string').map((x) => [x.id as string, x]))
  const remoteById = new Map(remoteArr.filter((x) => typeof x?.id === 'string').map((x) => [x.id as string, x]))

  const allIds = new Set([...baseById.keys(), ...localById.keys(), ...remoteById.keys()])
  const merged: Array<Record<string, unknown>> = []
  let autoResolvedCount = 0

  for (const id of allIds) {
    const b = baseById.get(id)
    const l = localById.get(id)
    const r = remoteById.get(id)

    if (l && r) {
      if (stableEqual(l, r)) {
        merged.push(r)
      } else if (!b) {
        // Both added same ID differently
        const res = mergeRecordFields(category, `${prefix}:${id}`, {}, l, r, conflicts)
        merged.push(res.merged)
        autoResolvedCount += res.autoResolvedCount
      } else {
        const res = mergeRecordFields(category, `${prefix}:${id}`, b, l, r, conflicts)
        merged.push(res.merged)
        autoResolvedCount += res.autoResolvedCount
      }
      continue
    }

    if (l && !r) {
      if (!b) {
        // Added locally
        merged.push(l)
        autoResolvedCount += 1
      } else if (!stableEqual(l, b)) {
        // Deleted remotely while edited locally -> delete-vs-edit conflict
        conflicts.push({
          category,
          entityOrFieldId: `${prefix}:${id}`,
          baseValue: b,
          localValue: l,
          remoteValue: null,
          conflictType: 'delete-vs-edit',
          choices: ['accept-delete', 'restore-as-new'],
        })
      } else {
        // Deleted remotely, unchanged locally -> accept delete
        autoResolvedCount += 1
      }
      continue
    }

    if (!l && r) {
      if (!b) {
        // Added remotely
        merged.push(r)
        autoResolvedCount += 1
      } else if (!stableEqual(r, b)) {
        // Deleted locally while edited remotely -> delete-vs-edit conflict
        merged.push(r)
        conflicts.push({
          category,
          entityOrFieldId: `${prefix}:${id}`,
          baseValue: b,
          localValue: null,
          remoteValue: r,
          conflictType: 'delete-vs-edit',
          choices: ['keep-server', 'accept-delete'],
        })
      } else {
        // Deleted locally, unchanged remotely -> accept delete
        autoResolvedCount += 1
      }
    }
  }

  return { merged, autoResolvedCount }
}

function hasDependencyCycle(deps: Record<string, string[]>): boolean {
  const visiting = new Set<string>()
  const visited = new Set<string>()

  const dfs = (node: string): boolean => {
    if (visiting.has(node)) return true
    if (visited.has(node)) return false
    visiting.add(node)
    for (const next of deps[node] ?? []) {
      if (dfs(next)) return true
    }
    visiting.delete(node)
    visited.add(node)
    return false
  }

  for (const node of Object.keys(deps)) {
    if (dfs(node)) return true
  }
  return false
}

export function mergeWorkspaceCategory(
  category: WorkspaceCategory,
  baseSnapshot: unknown,
  localSnapshot: unknown,
  remoteSnapshot: unknown,
  options: { remoteDeletedAt?: string | null } = {}
): WorkspaceMergeResult {
  const conflicts: WorkspaceConflict[] = []

  if (options.remoteDeletedAt) {
    conflicts.push({
      category,
      entityOrFieldId: category,
      baseValue: baseSnapshot,
      localValue: localSnapshot,
      remoteValue: null,
      conflictType: 'category-tombstone',
      choices: ['accept-delete', 'restore-as-new'],
    })
    return {
      merged: remoteSnapshot ?? {},
      autoResolvedCount: 0,
      conflicts,
      needsWrite: false,
    }
  }

  if (stableEqual(localSnapshot, remoteSnapshot)) {
    return { merged: remoteSnapshot, autoResolvedCount: 0, conflicts: [], needsWrite: false }
  }

  if (category === 'onboarding_state') {
    const lSeen = Boolean((localSnapshot as { seen?: unknown } | null)?.seen)
    const rSeen = Boolean((remoteSnapshot as { seen?: unknown } | null)?.seen)
    const merged = { seen: lSeen || rSeen }
    return {
      merged,
      autoResolvedCount: lSeen !== rSeen ? 1 : 0,
      conflicts: [],
      needsWrite: !stableEqual(merged, remoteSnapshot),
    }
  }

  if (category === 'dismissed_calibrations') {
    const lMap = (localSnapshot && typeof localSnapshot === 'object' ? localSnapshot : {}) as Record<string, number>
    const rMap = (remoteSnapshot && typeof remoteSnapshot === 'object' ? remoteSnapshot : {}) as Record<string, number>
    const merged: Record<string, number> = { ...rMap }
    let autoResolvedCount = 0
    for (const [k, v] of Object.entries(lMap)) {
      if (typeof v === 'number' && Number.isFinite(v)) {
        const prev = typeof merged[k] === 'number' ? merged[k] : 0
        if (v > prev) {
          merged[k] = v
          autoResolvedCount += 1
        }
      }
    }
    return { merged, autoResolvedCount, conflicts: [], needsWrite: !stableEqual(merged, remoteSnapshot) }
  }

  if (category === 'inbox_triage') {
    const bSet = new Set(Array.isArray(baseSnapshot) ? (baseSnapshot as string[]) : [])
    const lSet = new Set(Array.isArray(localSnapshot) ? (localSnapshot as string[]) : [])
    const rSet = new Set(Array.isArray(remoteSnapshot) ? (remoteSnapshot as string[]) : [])
    const mergedSet = new Set(rSet)
    let autoResolvedCount = 0
    for (const id of lSet) {
      if (!bSet.has(id) && !mergedSet.has(id)) {
        mergedSet.add(id)
        autoResolvedCount += 1
      }
    }
    for (const id of bSet) {
      if (!lSet.has(id) && mergedSet.has(id)) {
        mergedSet.delete(id)
        autoResolvedCount += 1
      }
    }
    const merged = Array.from(mergedSet)
    return { merged, autoResolvedCount, conflicts: [], needsWrite: !stableEqual(merged, remoteSnapshot) }
  }

  if (category === 'work_preferences' || category === 'home_sections' || category === 'task_estimates' || category === 'daily_plans' || category === 'daily_capacities') {
    const bObj = (baseSnapshot && typeof baseSnapshot === 'object' ? baseSnapshot : {}) as Record<string, unknown>
    const lObj = (localSnapshot && typeof localSnapshot === 'object' ? localSnapshot : {}) as Record<string, unknown>
    const rObj = (remoteSnapshot && typeof remoteSnapshot === 'object' ? remoteSnapshot : {}) as Record<string, unknown>
    const res = mergeRecordFields(category, '', bObj, lObj, rObj, conflicts)
    return {
      merged: res.merged,
      autoResolvedCount: res.autoResolvedCount,
      conflicts,
      needsWrite: conflicts.length === 0 && !stableEqual(res.merged, remoteSnapshot),
    }
  }

  if (category === 'saved_views') {
    const bArr = Array.isArray(baseSnapshot) ? (baseSnapshot as Array<Record<string, unknown>>) : []
    const lArr = Array.isArray(localSnapshot) ? (localSnapshot as Array<Record<string, unknown>>) : []
    const rArr = Array.isArray(remoteSnapshot) ? (remoteSnapshot as Array<Record<string, unknown>>) : []
    const res = mergeEntityArrayById(category, 'view', bArr, lArr, rArr, conflicts)
    return {
      merged: res.merged,
      autoResolvedCount: res.autoResolvedCount,
      conflicts,
      needsWrite: conflicts.length === 0 && !stableEqual(res.merged, remoteSnapshot),
    }
  }

  if (category === 'task_templates') {
    const bObj = (baseSnapshot && typeof baseSnapshot === 'object' ? baseSnapshot : {}) as { templates?: Array<Record<string, unknown>> }
    const lObj = (localSnapshot && typeof localSnapshot === 'object' ? localSnapshot : {}) as { templates?: Array<Record<string, unknown>> }
    const rObj = (remoteSnapshot && typeof remoteSnapshot === 'object' ? remoteSnapshot : {}) as { templates?: Array<Record<string, unknown>> }
    const res = mergeEntityArrayById(category, 'template', bObj.templates ?? [], lObj.templates ?? [], rObj.templates ?? [], conflicts)
    const merged = { version: 1, templates: res.merged }
    return {
      merged,
      autoResolvedCount: res.autoResolvedCount,
      conflicts,
      needsWrite: conflicts.length === 0 && !stableEqual(merged, remoteSnapshot),
    }
  }

  if (category === 'projects_goals') {
    const b = (baseSnapshot && typeof baseSnapshot === 'object' ? baseSnapshot : {}) as Record<string, unknown>
    const l = (localSnapshot && typeof localSnapshot === 'object' ? localSnapshot : {}) as Record<string, unknown>
    const r = (remoteSnapshot && typeof remoteSnapshot === 'object' ? remoteSnapshot : {}) as Record<string, unknown>

    const projRes = mergeEntityArrayById(
      category,
      'project',
      (b.projects as Array<Record<string, unknown>>) ?? [],
      (l.projects as Array<Record<string, unknown>>) ?? [],
      (r.projects as Array<Record<string, unknown>>) ?? [],
      conflicts
    )
    const goalRes = mergeEntityArrayById(
      category,
      'goal',
      (b.goals as Array<Record<string, unknown>>) ?? [],
      (l.goals as Array<Record<string, unknown>>) ?? [],
      (r.goals as Array<Record<string, unknown>>) ?? [],
      conflicts
    )
    const mapRes = mergeRecordFields(
      category,
      'taskProjectMap',
      (b.taskProjectMap as Record<string, unknown>) ?? {},
      (l.taskProjectMap as Record<string, unknown>) ?? {},
      (r.taskProjectMap as Record<string, unknown>) ?? {},
      conflicts
    )

    const bDeps = (b.taskDependencies as Record<string, string[]>) ?? {}
    const lDeps = (l.taskDependencies as Record<string, string[]>) ?? {}
    const rDeps = (r.taskDependencies as Record<string, string[]>) ?? {}
    const allDepKeys = new Set([...Object.keys(bDeps), ...Object.keys(lDeps), ...Object.keys(rDeps)])
    const mergedDeps: Record<string, string[]> = {}
    let depResolved = 0
    for (const k of allDepKeys) {
      const bSet = new Set(bDeps[k] ?? [])
      const lSet = new Set(lDeps[k] ?? [])
      const rSet = new Set(rDeps[k] ?? [])
      const nextSet = new Set(rSet)
      for (const id of lSet) {
        if (!bSet.has(id) && !nextSet.has(id)) {
          nextSet.add(id)
          depResolved += 1
        }
      }
      for (const id of bSet) {
        if (!lSet.has(id) && nextSet.has(id)) {
          nextSet.delete(id)
          depResolved += 1
        }
      }
      if (nextSet.size > 0) mergedDeps[k] = Array.from(nextSet)
    }

    if (hasDependencyCycle(mergedDeps)) {
      conflicts.push({
        category,
        entityOrFieldId: 'taskDependencies',
        baseValue: bDeps,
        localValue: lDeps,
        remoteValue: rDeps,
        conflictType: 'dependency-cycle',
        choices: ['keep-server', 'restore-base'],
      })
    }

    const merged = {
      schemaVersion: 1,
      projects: projRes.merged,
      goals: goalRes.merged,
      taskProjectMap: mapRes.merged,
      taskDependencies: hasDependencyCycle(mergedDeps) ? rDeps : mergedDeps,
    }
    return {
      merged,
      autoResolvedCount: projRes.autoResolvedCount + goalRes.autoResolvedCount + mapRes.autoResolvedCount + depResolved,
      conflicts,
      needsWrite: conflicts.length === 0 && !stableEqual(merged, remoteSnapshot),
    }
  }

  if (category === 'knowledge_hub') {
    const b = (baseSnapshot && typeof baseSnapshot === 'object' ? baseSnapshot : {}) as Record<string, unknown>
    const l = (localSnapshot && typeof localSnapshot === 'object' ? localSnapshot : {}) as Record<string, unknown>
    const r = (remoteSnapshot && typeof remoteSnapshot === 'object' ? remoteSnapshot : {}) as Record<string, unknown>
    const notesRes = mergeEntityArrayById(
      category,
      'note',
      (b.notes as Array<Record<string, unknown>>) ?? [],
      (l.notes as Array<Record<string, unknown>>) ?? [],
      (r.notes as Array<Record<string, unknown>>) ?? [],
      conflicts
    )
    const colsRes = mergeEntityArrayById(
      category,
      'collection',
      (b.collections as Array<Record<string, unknown>>) ?? [],
      (l.collections as Array<Record<string, unknown>>) ?? [],
      (r.collections as Array<Record<string, unknown>>) ?? [],
      conflicts
    )
    return {
      merged: {
        schemaVersion: 1,
        notes: notesRes.merged,
        collections: colsRes.merged,
      },
      conflicts,
      autoResolvedCount: notesRes.autoResolvedCount + colsRes.autoResolvedCount,
      needsWrite: true,
    }
  }

  // habits_routines_defs
  const b = (baseSnapshot && typeof baseSnapshot === 'object' ? baseSnapshot : {}) as Record<string, unknown>
  const l = (localSnapshot && typeof localSnapshot === 'object' ? localSnapshot : {}) as Record<string, unknown>
  const r = (remoteSnapshot && typeof remoteSnapshot === 'object' ? remoteSnapshot : {}) as Record<string, unknown>
  const habitRes = mergeEntityArrayById(
    category,
    'habit',
    (b.habits as Array<Record<string, unknown>>) ?? [],
    (l.habits as Array<Record<string, unknown>>) ?? [],
    (r.habits as Array<Record<string, unknown>>) ?? [],
    conflicts
  )
  const routineRes = mergeEntityArrayById(
    category,
    'routine',
    (b.routines as Array<Record<string, unknown>>) ?? [],
    (l.routines as Array<Record<string, unknown>>) ?? [],
    (r.routines as Array<Record<string, unknown>>) ?? [],
    conflicts
  )
  const merged = {
    schemaVersion: 1,
    habits: habitRes.merged,
    routines: routineRes.merged,
  }
  return {
    merged,
    autoResolvedCount: habitRes.autoResolvedCount + routineRes.autoResolvedCount,
    conflicts,
    needsWrite: conflicts.length === 0 && !stableEqual(merged, remoteSnapshot),
  }
}
