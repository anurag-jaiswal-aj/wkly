import type { TaskPriority } from './priorityUtils'

export interface SavedView {
  id: string
  name: string
  filterPriority: 'all' | TaskPriority
  filterStatus: 'all' | 'pending' | 'completed'
  showTodayOnly: boolean
  showOverdueOnly: boolean
  filterProject: string
  filterTag?: string | null
  showCompleted?: boolean
  sortByPriority?: boolean
  viewMode?: 'day' | 'week' | 'month'
}

export const DEFAULT_SAVED_VIEWS: SavedView[] = [
  {
    id: 'sv_priorities',
    name: 'My Priorities',
    filterPriority: 'high',
    filterStatus: 'pending',
    showTodayOnly: false,
    showOverdueOnly: false,
    filterProject: 'all',
  },
  {
    id: 'sv_today',
    name: 'Due Today',
    filterPriority: 'all',
    filterStatus: 'pending',
    showTodayOnly: true,
    showOverdueOnly: false,
    filterProject: 'all',
  },
  {
    id: 'sv_overdue',
    name: 'Overdue',
    filterPriority: 'all',
    filterStatus: 'pending',
    showTodayOnly: false,
    showOverdueOnly: true,
    filterProject: 'all',
  },
]

export function getSavedViewsStorageKey(userId: string | null | undefined): string | null {
  if (!userId) return null
  return `wkly_saved_views_v1_${userId}`
}

export function loadSavedViews(storage: Storage | null, key: string | null): SavedView[] {
  if (!storage || !key) return [...DEFAULT_SAVED_VIEWS]
  try {
    const raw = storage.getItem(key)
    if (!raw) return [...DEFAULT_SAVED_VIEWS]
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return [...DEFAULT_SAVED_VIEWS]
    const valid = parsed.filter(
      (v): v is SavedView =>
        Boolean(v) &&
        typeof v === 'object' &&
        typeof v.id === 'string' &&
        typeof v.name === 'string'
    )
    return valid.length > 0 ? valid : [...DEFAULT_SAVED_VIEWS]
  } catch {
    return [...DEFAULT_SAVED_VIEWS]
  }
}

export function saveSavedViews(storage: Storage | null, key: string | null, views: SavedView[]): void {
  if (!storage || !key) return
  try {
    storage.setItem(key, JSON.stringify(views))
  } catch {
    // ignore storage quota errors
  }
}

export function upsertSavedView(views: SavedView[], view: SavedView): SavedView[] {
  const idx = views.findIndex((v) => v.id === view.id)
  if (idx >= 0) {
    const next = [...views]
    next[idx] = view
    return next
  }
  return [...views, view]
}

export function deleteSavedView(views: SavedView[], id: string): SavedView[] {
  return views.filter((v) => v.id !== id)
}
