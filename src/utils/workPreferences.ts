export const WORK_PREFERENCES_SCHEMA_VERSION = 1 as const

export interface DaySchedule {
  enabled: boolean
  startMinutes: number // 0..1439
  endMinutes: number // 1..1440
}

export interface RecurringBreak {
  id: string
  label: string
  startMinutes: number
  endMinutes: number
}

export interface WorkPreferences {
  schemaVersion: typeof WORK_PREFERENCES_SCHEMA_VERSION
  /** Indexed by JS Date.getDay(): 0=Sun, 1=Mon, ..., 6=Sat */
  days: Record<number, DaySchedule>
  breaks: RecurringBreak[]
  defaultDurationMinutes: number
  minBlockMinutes: number
  bufferMinutes: number
  maxDailyWorkloadMinutes: number | null
  // Notification & reminder preferences (M236)
  notificationsInAppEnabled?: boolean
  notificationsBrowserEnabled?: boolean
  notificationsTaskReminders?: boolean
  notificationsUpcomingDeadlines?: boolean
  notificationsOverdue?: boolean
  notificationsMilestones?: boolean
  notificationsQuietHoursEnabled?: boolean
  notificationsQuietHoursStart?: string // 'HH:mm'
  notificationsQuietHoursEnd?: string // 'HH:mm'
  notificationsRespectFocusMode?: boolean
}

export const WEEKDAY_LABELS: Array<{ dayIndex: number; short: string; full: string }> = [
  { dayIndex: 1, short: 'Mon', full: 'Monday' },
  { dayIndex: 2, short: 'Tue', full: 'Tuesday' },
  { dayIndex: 3, short: 'Wed', full: 'Wednesday' },
  { dayIndex: 4, short: 'Thu', full: 'Thursday' },
  { dayIndex: 5, short: 'Fri', full: 'Friday' },
  { dayIndex: 6, short: 'Sat', full: 'Saturday' },
  { dayIndex: 0, short: 'Sun', full: 'Sunday' },
]

export function getWorkPreferencesStorageKey(userId: string | null | undefined): string | null {
  if (!userId || !userId.trim()) return null
  return `wkly_work_prefs_${userId.trim()}`
}

export function createDefaultWorkPreferences(): WorkPreferences {
  const days: Record<number, DaySchedule> = {
    0: { enabled: false, startMinutes: 10 * 60, endMinutes: 16 * 60 },
    1: { enabled: true, startMinutes: 9 * 60, endMinutes: 17 * 60 },
    2: { enabled: true, startMinutes: 9 * 60, endMinutes: 17 * 60 },
    3: { enabled: true, startMinutes: 9 * 60, endMinutes: 17 * 60 },
    4: { enabled: true, startMinutes: 9 * 60, endMinutes: 17 * 60 },
    5: { enabled: true, startMinutes: 9 * 60, endMinutes: 17 * 60 },
    6: { enabled: false, startMinutes: 10 * 60, endMinutes: 16 * 60 },
  }
  return {
    schemaVersion: WORK_PREFERENCES_SCHEMA_VERSION,
    days,
    breaks: [
      { id: 'brk-lunch', label: 'Lunch', startMinutes: 13 * 60, endMinutes: 14 * 60 },
    ],
    defaultDurationMinutes: 30,
    minBlockMinutes: 15,
    bufferMinutes: 0,
    maxDailyWorkloadMinutes: 360,
    notificationsInAppEnabled: true,
    notificationsBrowserEnabled: false,
    notificationsTaskReminders: true,
    notificationsUpcomingDeadlines: true,
    notificationsOverdue: true,
    notificationsMilestones: true,
    notificationsQuietHoursEnabled: false,
    notificationsQuietHoursStart: '22:00',
    notificationsQuietHoursEnd: '08:00',
    notificationsRespectFocusMode: true,
  }
}

export function minutesToTimeInput(minutes: number): string {
  const clamped = Math.max(0, Math.min(1439, Math.round(minutes)))
  const h = Math.floor(clamped / 60)
  const m = clamped % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

export function timeInputToMinutes(value: string): number | null {
  if (!/^\d{2}:\d{2}$/.test(value)) return null
  const [h, m] = value.split(':').map(Number)
  if (h < 0 || h > 23 || m < 0 || m > 59) return null
  return h * 60 + m
}

function clampInt(val: unknown, fallback: number, min: number, max: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback
  return Math.max(min, Math.min(max, Math.round(val)))
}

export function sanitizeWorkPreferences(raw: unknown): WorkPreferences {
  const defaults = createDefaultWorkPreferences()
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return defaults
  const obj = raw as Partial<WorkPreferences>

  const days: Record<number, DaySchedule> = { ...defaults.days }
  if (obj.days && typeof obj.days === 'object') {
    for (let i = 0; i <= 6; i++) {
      const candidate = (obj.days as Record<string, Partial<DaySchedule>>)[i]
      if (!candidate || typeof candidate !== 'object') continue
      const startMinutes = clampInt(candidate.startMinutes, defaults.days[i].startMinutes, 0, 1438)
      const endMinutes = clampInt(candidate.endMinutes, defaults.days[i].endMinutes, startMinutes + 15, 1440)
      days[i] = {
        enabled: typeof candidate.enabled === 'boolean' ? candidate.enabled : defaults.days[i].enabled,
        startMinutes,
        endMinutes,
      }
    }
  }

  const breaks: RecurringBreak[] = []
  if (Array.isArray(obj.breaks)) {
    const seen = new Set<string>()
    for (const b of obj.breaks) {
      if (!b || typeof b !== 'object') continue
      const item = b as Partial<RecurringBreak>
      const id = typeof item.id === 'string' && item.id.trim() ? item.id.trim() : ''
      const label = typeof item.label === 'string' && item.label.trim() ? item.label.trim() : 'Break'
      if (!id || seen.has(id)) continue
      const startMinutes = clampInt(item.startMinutes, -1, 0, 1438)
      const endMinutes = clampInt(item.endMinutes, -1, 1, 1440)
      if (startMinutes < 0 || endMinutes <= startMinutes) continue
      seen.add(id)
      breaks.push({ id, label, startMinutes, endMinutes })
    }
  } else {
    breaks.push(...defaults.breaks)
  }

  const maxDaily =
    obj.maxDailyWorkloadMinutes === null
      ? null
      : typeof obj.maxDailyWorkloadMinutes === 'number' && Number.isFinite(obj.maxDailyWorkloadMinutes) && obj.maxDailyWorkloadMinutes > 0
        ? Math.min(1440, Math.round(obj.maxDailyWorkloadMinutes))
        : defaults.maxDailyWorkloadMinutes

  return {
    schemaVersion: WORK_PREFERENCES_SCHEMA_VERSION,
    days,
    breaks: breaks.sort((a, b) => a.startMinutes - b.startMinutes),
    defaultDurationMinutes: clampInt(obj.defaultDurationMinutes, defaults.defaultDurationMinutes, 10, 240),
    minBlockMinutes: clampInt(obj.minBlockMinutes, defaults.minBlockMinutes, 5, 120),
    bufferMinutes: clampInt(obj.bufferMinutes, defaults.bufferMinutes, 0, 60),
    maxDailyWorkloadMinutes: maxDaily,
    notificationsInAppEnabled: typeof obj.notificationsInAppEnabled === 'boolean' ? obj.notificationsInAppEnabled : defaults.notificationsInAppEnabled,
    notificationsBrowserEnabled: typeof obj.notificationsBrowserEnabled === 'boolean' ? obj.notificationsBrowserEnabled : defaults.notificationsBrowserEnabled,
    notificationsTaskReminders: typeof obj.notificationsTaskReminders === 'boolean' ? obj.notificationsTaskReminders : defaults.notificationsTaskReminders,
    notificationsUpcomingDeadlines: typeof obj.notificationsUpcomingDeadlines === 'boolean' ? obj.notificationsUpcomingDeadlines : defaults.notificationsUpcomingDeadlines,
    notificationsOverdue: typeof obj.notificationsOverdue === 'boolean' ? obj.notificationsOverdue : defaults.notificationsOverdue,
    notificationsMilestones: typeof obj.notificationsMilestones === 'boolean' ? obj.notificationsMilestones : defaults.notificationsMilestones,
    notificationsQuietHoursEnabled: typeof obj.notificationsQuietHoursEnabled === 'boolean' ? obj.notificationsQuietHoursEnabled : defaults.notificationsQuietHoursEnabled,
    notificationsQuietHoursStart: typeof obj.notificationsQuietHoursStart === 'string' && /^\d{2}:\d{2}$/.test(obj.notificationsQuietHoursStart) ? obj.notificationsQuietHoursStart : defaults.notificationsQuietHoursStart,
    notificationsQuietHoursEnd: typeof obj.notificationsQuietHoursEnd === 'string' && /^\d{2}:\d{2}$/.test(obj.notificationsQuietHoursEnd) ? obj.notificationsQuietHoursEnd : defaults.notificationsQuietHoursEnd,
    notificationsRespectFocusMode: typeof obj.notificationsRespectFocusMode === 'boolean' ? obj.notificationsRespectFocusMode : defaults.notificationsRespectFocusMode,
  }
}

export function loadWorkPreferences(
  storage: Pick<Storage, 'getItem'> | null | undefined,
  key: string | null
): WorkPreferences {
  if (!storage || !key) return createDefaultWorkPreferences()
  try {
    const raw = storage.getItem(key)
    if (!raw) return createDefaultWorkPreferences()
    return sanitizeWorkPreferences(JSON.parse(raw))
  } catch {
    return createDefaultWorkPreferences()
  }
}

export function saveWorkPreferences(
  storage: Pick<Storage, 'setItem'> | null | undefined,
  key: string | null,
  prefs: WorkPreferences
): void {
  if (!storage || !key) return
  try {
    storage.setItem(key, JSON.stringify(prefs))
  } catch {
    // Ignore storage quota / private-mode errors safely
  }
}

export function getDayIndexFromIso(isoDate: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return null
  const [y, m, d] = isoDate.split('-').map(Number)
  const dt = new Date(y, m - 1, d)
  if (Number.isNaN(dt.getTime())) return null
  return dt.getDay()
}

export function getDayScheduleForDate(prefs: WorkPreferences, isoDate: string): DaySchedule | null {
  const idx = getDayIndexFromIso(isoDate)
  if (idx === null) return null
  return prefs.days[idx] ?? null
}

/**
 * Returns total available working minutes on `isoDate`, subtracting overlapping break intervals.
 */
export function getAvailableWorkingMinutes(prefs: WorkPreferences, isoDate: string): number {
  const sched = getDayScheduleForDate(prefs, isoDate)
  if (!sched || !sched.enabled || sched.endMinutes <= sched.startMinutes) return 0
  let total = sched.endMinutes - sched.startMinutes
  for (const brk of prefs.breaks) {
    const overlapStart = Math.max(sched.startMinutes, brk.startMinutes)
    const overlapEnd = Math.min(sched.endMinutes, brk.endMinutes)
    if (overlapEnd > overlapStart) {
      total -= overlapEnd - overlapStart
    }
  }
  return Math.max(0, total)
}
