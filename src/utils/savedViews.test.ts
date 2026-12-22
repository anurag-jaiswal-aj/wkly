import {
  DEFAULT_SAVED_VIEWS,
  deleteSavedView,
  getSavedViewsStorageKey,
  loadSavedViews,
  saveSavedViews,
  upsertSavedView,
} from './savedViews'

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg)
}

console.log('=== Saved Views Unit Tests ===')

// 1. User-scoped key & defaults
{
  assert(getSavedViewsStorageKey(null) === null, 'null userId returns null key')
  assert(getSavedViewsStorageKey('u1') === 'wkly_saved_views_v1_u1', 'user-scoped key')
  const defaults = loadSavedViews(null, null)
  assert(defaults.length === DEFAULT_SAVED_VIEWS.length, 'returns default views')
  console.log('[PASS] 1. User-scoped key & defaults')
}

// 2. Upsert, delete, and storage roundtrip
{
  const store = new Map<string, string>()
  const mockStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, v) },
  } as unknown as Storage

  const key = getSavedViewsStorageKey('u1')
  const custom = upsertSavedView(DEFAULT_SAVED_VIEWS, {
    id: 'sv_custom',
    name: 'Work High',
    filterPriority: 'high',
    filterStatus: 'pending',
    showTodayOnly: false,
    showOverdueOnly: false,
    filterProject: 'proj_1',
  })
  saveSavedViews(mockStorage, key, custom)
  const loaded = loadSavedViews(mockStorage, key)
  assert(loaded.some((v) => v.id === 'sv_custom' && v.name === 'Work High'), 'persists custom view')
  const afterDelete = deleteSavedView(loaded, 'sv_custom')
  assert(afterDelete.length === DEFAULT_SAVED_VIEWS.length, 'deletes custom view')
  console.log('[PASS] 2. Upsert, delete, and storage roundtrip')
}

console.log('All Saved Views unit tests passed!')
