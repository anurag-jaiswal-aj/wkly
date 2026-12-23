import { mergeWorkspaceCategory } from './workspaceMerge'
import {
  clearWorkspaceVersionCache,
  getWorkspaceBaseSnapshot,
  setWorkspaceBaseSnapshot,
  setWorkspaceVersionMeta,
  upsertWorkspaceStateWithMerge,
} from './workspaceStateRepo'

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(`Assertion failed: ${msg}`)
}

async function runTests() {
  // 1. Independent entity additions & disjoint field edits merge cleanly
  {
    const base = [{ id: 'v1', name: 'View 1', filterPriority: 'all' }]
    const local = [
      { id: 'v1', name: 'View 1 Local', filterPriority: 'all' },
      { id: 'v2', name: 'Local View', filterPriority: 'high' },
    ]
    const remote = [
      { id: 'v1', name: 'View 1', filterPriority: 'medium' },
      { id: 'v3', name: 'Remote View', filterPriority: 'low' },
    ]
    const res = mergeWorkspaceCategory('saved_views', base, local, remote)
    assert(res.conflicts.length === 0, 'Expected 0 conflicts on disjoint edits & additions')
    const merged = res.merged as Array<{ id: string; name: string; filterPriority: string }>
    assert(merged.length === 3, 'Expected all 3 views')
    const v1 = merged.find((v) => v.id === 'v1')!
    assert(v1.name === 'View 1 Local' && v1.filterPriority === 'medium', 'Expected disjoint fields merged')
    console.log('[PASS] 1. Independent additions and disjoint field edits merge')
  }

  // 2. Same-field conflict detected
  {
    const base = { defaultDurationMinutes: 30, bufferMinutes: 5 }
    const local = { defaultDurationMinutes: 45, bufferMinutes: 5 }
    const remote = { defaultDurationMinutes: 60, bufferMinutes: 10 }
    const res = mergeWorkspaceCategory('work_preferences', base, local, remote)
    assert(res.conflicts.length === 1, 'Expected 1 same-field conflict')
    assert(res.conflicts[0].conflictType === 'same-field', 'Expected same-field type')
    assert(res.conflicts[0].entityOrFieldId === 'defaultDurationMinutes', 'Expected field id')
    assert(!res.needsWrite, 'Should not auto-write when conflicts exist')
    console.log('[PASS] 2. Same-field conflict detected')
  }

  // 3. Delete-vs-edit conflict detected
  {
    const base = { templates: [{ id: 't1', name: 'Base' }] }
    const local = { templates: [{ id: 't1', name: 'Edited Locally' }] }
    const remote = { templates: [] }
    const res = mergeWorkspaceCategory('task_templates', base, local, remote)
    assert(res.conflicts.length === 1 && res.conflicts[0].conflictType === 'delete-vs-edit', 'Expected delete-vs-edit')
    console.log('[PASS] 3. Concurrent delete-vs-edit detected')
  }

  // 4. Independent date changes & task estimate conflicts
  {
    const dateRes = mergeWorkspaceCategory(
      'daily_capacities',
      { '2026-12-23': 240 },
      { '2026-12-23': 240, '2026-12-24': 180 },
      { '2026-12-23': 240, '2026-12-25': 300 }
    )
    assert(dateRes.conflicts.length === 0, 'Independent dates should merge')
    const estConflict = mergeWorkspaceCategory('task_estimates', { t1: 30 }, { t1: 45 }, { t1: 60 })
    assert(estConflict.conflicts.length === 1, 'Same task estimate conflict detected')
    console.log('[PASS] 4. Independent dates merge & task estimate conflicts detected')
  }

  // 5. Projects & goals dependency cycle rejection
  {
    const base = { projects: [], goals: [], taskProjectMap: {}, taskDependencies: { a: ['b'] } }
    const local = { projects: [], goals: [], taskProjectMap: { a: 'p1' }, taskDependencies: { a: ['b'], b: ['c'] } }
    const remote = { projects: [], goals: [], taskProjectMap: { d: 'p2' }, taskDependencies: { a: ['b'], c: ['a'] } }
    const res = mergeWorkspaceCategory('projects_goals', base, local, remote)
    assert(res.conflicts.some((c) => c.conflictType === 'dependency-cycle'), 'Expected dependency-cycle conflict')
    console.log('[PASS] 5. Invalid dependency cycle rejected')
  }

  // 6. Category tombstone cannot be silently resurrected
  {
    const res = mergeWorkspaceCategory('home_sections', { recovery: true }, { recovery: false }, {}, { remoteDeletedAt: '2026-12-23T00:00:00Z' })
    assert(res.conflicts.length === 1 && res.conflicts[0].conflictType === 'category-tombstone', 'Expected category-tombstone')
    assert(!res.needsWrite, 'Tombstoned category must not auto-write')
    console.log('[PASS] 6. Tombstone cannot be silently resurrected')
  }

  // 7. PT409 triggers refetch, recomputation, bounded retry, and updates baseSnapshot
  {
    clearWorkspaceVersionCache()
    const uid = 'u-occ-1'
    setWorkspaceVersionMeta(uid, 'work_preferences', { version: 1, schemaVersion: 1, deletedAt: null })
    setWorkspaceBaseSnapshot(uid, 'work_preferences', { defaultDurationMinutes: 30, bufferMinutes: 5 })

    let upsertCalls = 0
    const res = await upsertWorkspaceStateWithMerge(
      uid,
      'work_preferences',
      { defaultDurationMinutes: 45, bufferMinutes: 5 },
      { maxRetries: 2, mutationId: 'mut-1' },
      {
        rpc: async (fn, params) => {
          if (fn === 'upsert_workspace_state') {
            upsertCalls += 1
            if (upsertCalls === 1) {
              return { data: null, error: { code: 'PT409', message: 'Conflict' } }
            }
            return {
              data: {
                category: 'work_preferences',
                data: params?.p_data,
                schema_version: 1,
                version: 3,
                updated_at: '2026-12-23T00:00:00Z',
                deleted_at: null,
              },
              error: null,
            }
          }
          if (fn === 'list_workspace_state') {
            return {
              data: [
                {
                  category: 'work_preferences',
                  data: { defaultDurationMinutes: 30, bufferMinutes: 15 },
                  schema_version: 1,
                  version: 2,
                  updated_at: '2026-12-23T00:00:00Z',
                  deleted_at: null,
                },
              ],
              error: null,
            }
          }
          return { data: null, error: null }
        },
      }
    )
    assert(res.error === null && res.conflicts.length === 0, 'Expected PT409 auto-merge & retry to succeed')
    assert(res.row?.version === 3, 'Expected version 3')
    const snap = getWorkspaceBaseSnapshot(uid, 'work_preferences') as { bufferMinutes?: number; defaultDurationMinutes?: number }
    assert(snap?.bufferMinutes === 15 && snap?.defaultDurationMinutes === 45, 'Base snapshot updated')
    console.log('[PASS] 7. PT409 triggers refetch, recomputation, and updates baseSnapshot')
  }

  // 8. Repeated PT409 stops at maxRetries without infinite loop & account switch isolates cache
  {
    clearWorkspaceVersionCache()
    const uid = 'u-occ-2'
    setWorkspaceVersionMeta(uid, 'home_sections', { version: 1, schemaVersion: 1, deletedAt: null })
    setWorkspaceBaseSnapshot(uid, 'home_sections', { recovery: true })
    let calls = 0
    const bounded = await upsertWorkspaceStateWithMerge(
      uid,
      'home_sections',
      { recovery: false },
      { maxRetries: 1 },
      {
        rpc: async (fn) => {
          if (fn === 'upsert_workspace_state') {
            calls += 1
            return { data: null, error: { code: 'PT409', message: 'Conflict' } }
          }
          return {
            data: [{ category: 'home_sections', data: { recovery: true, habits: false }, schema_version: 1, version: 2, updated_at: '2026-12-23T00:00:00Z', deleted_at: null }],
            error: null,
          }
        },
      }
    )
    assert(calls === 2 && bounded.error?.kind === 'conflict', 'Expected bounded retry (1 initial + 1 retry)')
    clearWorkspaceVersionCache(uid)
    assert(getWorkspaceBaseSnapshot(uid, 'home_sections') === undefined, 'Account switch clears baseSnapshot')
    console.log('[PASS] 8. Bounded PT409 retry & account-switch isolation verified')
  }

  console.log('All 8 workspaceMerge unit tests passed!')
}

runTests().catch((err) => {
  console.error(err)
  throw err
})
