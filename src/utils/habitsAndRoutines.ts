import { addDays, format, parseISO, startOfWeek } from 'date-fns'

export type HabitCategory = 'Health' | 'Learning' | 'Fitness' | 'Personal' | 'Productivity' | 'Other'
export type HabitStatus = 'active' | 'paused' | 'archived'
export type HabitRecordStatus = 'completed' | 'skipped' | 'missed'

export const HABIT_CATEGORIES: HabitCategory[] = [
  'Health',
  'Learning',
  'Fitness',
  'Personal',
  'Productivity',
  'Other',
]

export const WEEKDAY_SHORT_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const

export type HabitFrequency =
  | { type: 'daily' }
  | { type: 'weekdays'; days: number[] } // 0 = Sun ... 6 = Sat
  | { type: 'weekly_target'; targetPerWeek: number } // 1..7

export interface Habit {
  id: string
  name: string
  description: string | null
  category: HabitCategory
  frequency: HabitFrequency
  preferredTime: string | null // HH:mm
  estimatedDurationMinutes: number | null
  status: HabitStatus
  reminderEnabled: boolean
  createdAt: string
  updatedAt: string
}

export interface HabitRecord {
  id: string
  habitId: string
  date: string // YYYY-MM-DD
  status: HabitRecordStatus
  note: string | null
  completedAt: string
}

export interface RoutineStep {
  id: string
  title: string
  durationMinutes: number | null
  habitId: string | null
  orderIndex: number
}

export interface Routine {
  id: string
  name: string
  description: string | null
  category: HabitCategory
  steps: RoutineStep[]
  preferredTime: string | null // HH:mm
  weekdays: number[] // 0 = Sun ... 6 = Sat
  enabled: boolean
  createdAt: string
  updatedAt: string
}

export interface RoutineSession {
  id: string
  routineId: string
  date: string // YYYY-MM-DD
  status: 'in_progress' | 'completed'
  completedStepIds: string[]
  startedAt: string
  completedAt: string | null
}

export interface HabitsRoutinesState {
  schemaVersion: 1
  habits: Habit[]
  records: HabitRecord[]
  routines: Routine[]
  sessions: RoutineSession[]
}

export const HABITS_ROUTINES_SCHEMA_VERSION = 1 as const

const VALID_CATEGORIES = new Set<HabitCategory>(HABIT_CATEGORIES)
const VALID_HABIT_STATUSES = new Set<HabitStatus>(['active', 'paused', 'archived'])
const VALID_RECORD_STATUSES = new Set<HabitRecordStatus>(['completed', 'skipped', 'missed'])
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/
const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype'])

export function getHabitsRoutinesStorageKey(userId: string | null | undefined): string | null {
  if (!userId || !userId.trim()) return null
  return `wkly_habits_routines_${userId.trim()}`
}

export function createEmptyHabitsRoutinesState(): HabitsRoutinesState {
  return {
    schemaVersion: HABITS_ROUTINES_SCHEMA_VERSION,
    habits: [],
    records: [],
    routines: [],
    sessions: [],
  }
}

export function generateHabitEntityId(prefix: 'hab' | 'hrec' | 'rtn' | 'rstp' | 'rses'): string {
  const rand = Math.random().toString(36).slice(2, 8)
  return `${prefix}_${Date.now().toString(36)}_${rand}`
}

function isValidIsoDate(val: unknown): val is string {
  if (typeof val !== 'string' || !DATE_RE.test(val)) return false
  const [y, m, d] = val.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d))
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d
}

function normalizeTime(val: unknown): string | null {
  if (typeof val !== 'string') return null
  const trimmed = val.trim()
  return TIME_RE.test(trimmed) ? trimmed : null
}

function normalizeDuration(val: unknown): number | null {
  if (typeof val !== 'number' || !Number.isFinite(val)) return null
  const rounded = Math.round(val)
  return rounded > 0 && rounded <= 480 ? rounded : null
}

function normalizeWeekdays(raw: unknown): number[] {
  if (!Array.isArray(raw)) return []
  const unique = new Set<number>()
  for (const item of raw) {
    if (typeof item === 'number' && Number.isInteger(item) && item >= 0 && item <= 6) {
      unique.add(item)
    }
  }
  return Array.from(unique).sort((a, b) => a - b)
}

function sanitizeFrequency(raw: unknown): HabitFrequency {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { type: 'daily' }
  const rec = raw as Record<string, unknown>
  if (rec.type === 'weekdays') {
    const days = normalizeWeekdays(rec.days)
    return days.length > 0 ? { type: 'weekdays', days } : { type: 'daily' }
  }
  if (rec.type === 'weekly_target') {
    const n = typeof rec.targetPerWeek === 'number' && Number.isFinite(rec.targetPerWeek)
      ? Math.min(7, Math.max(1, Math.round(rec.targetPerWeek)))
      : 3
    return { type: 'weekly_target', targetPerWeek: n }
  }
  return { type: 'daily' }
}

export function formatHabitFrequency(freq: HabitFrequency): string {
  if (freq.type === 'daily') return 'Every day'
  if (freq.type === 'weekly_target') {
    return `${freq.targetPerWeek}× / week`
  }
  if (freq.days.length === 7) return 'Every day'
  return freq.days.map((d) => WEEKDAY_SHORT_LABELS[d]).join(', ')
}

export function isHabitScheduledOnDate(habit: Habit, dateStr: string): boolean {
  if (habit.status !== 'active') return false
  if (!isValidIsoDate(dateStr)) return false
  const createdDate = habit.createdAt.slice(0, 10)
  if (isValidIsoDate(createdDate) && dateStr < createdDate) return false
  if (habit.frequency.type === 'daily') return true
  if (habit.frequency.type === 'weekly_target') return true
  const dayOfWeek = parseISO(`${dateStr}T00:00:00`).getDay()
  return habit.frequency.days.includes(dayOfWeek)
}

export function isRoutineScheduledOnDate(routine: Routine, dateStr: string): boolean {
  if (!routine.enabled) return false
  if (!isValidIsoDate(dateStr)) return false
  if (routine.weekdays.length === 0) return true
  const dayOfWeek = parseISO(`${dateStr}T00:00:00`).getDay()
  return routine.weekdays.includes(dayOfWeek)
}

export type EffectiveHabitDayStatus = 'completed' | 'skipped' | 'missed' | 'pending' | 'unscheduled'

export function getHabitStatusForDate(
  records: HabitRecord[],
  habitId: string,
  dateStr: string,
  todayStr: string,
  isScheduled: boolean
): EffectiveHabitDayStatus {
  const rec = records.find((r) => r.habitId === habitId && r.date === dateStr)
  if (rec) return rec.status
  if (!isScheduled) return 'unscheduled'
  if (dateStr < todayStr) return 'missed'
  return 'pending'
}

export function recordHabitCompletion(
  state: HabitsRoutinesState,
  habitId: string,
  dateStr: string,
  status: HabitRecordStatus,
  note: string | null = null,
  nowIso: string = new Date().toISOString()
): HabitsRoutinesState {
  if (!isValidIsoDate(dateStr)) return state
  const existingIdx = state.records.findIndex((r) => r.habitId === habitId && r.date === dateStr)
  const cleanNote = note && note.trim() ? note.trim() : null
  const nextRecords = [...state.records]
  if (existingIdx >= 0) {
    nextRecords[existingIdx] = {
      ...nextRecords[existingIdx],
      status,
      note: cleanNote,
      completedAt: nowIso,
    }
  } else {
    nextRecords.push({
      id: generateHabitEntityId('hrec'),
      habitId,
      date: dateStr,
      status,
      note: cleanNote,
      completedAt: nowIso,
    })
  }
  return { ...state, records: nextRecords }
}

export function removeHabitCompletion(
  state: HabitsRoutinesState,
  habitId: string,
  dateStr: string
): HabitsRoutinesState {
  const nextRecords = state.records.filter((r) => !(r.habitId === habitId && r.date === dateStr))
  if (nextRecords.length === state.records.length) return state
  return { ...state, records: nextRecords }
}

export interface HabitStats {
  habitId: string
  eligibleDays: number
  completedCount: number
  skippedCount: number
  missedCount: number
  consistencyRate: number | null // null when no eligible periods exist
  currentStreak: number
  bestStreak: number
}

export function computeHabitStats(
  habit: Habit,
  records: HabitRecord[],
  todayStr: string,
  lookbackDays = 28
): HabitStats {
  const recMap = new Map<string, HabitRecordStatus>()
  for (const r of records) {
    if (r.habitId === habit.id) recMap.set(r.date, r.status)
  }

  const todayDate = parseISO(`${todayStr}T00:00:00`)
  const createdDateStr = isValidIsoDate(habit.createdAt.slice(0, 10)) ? habit.createdAt.slice(0, 10) : todayStr
  const daysBack = Math.max(1, lookbackDays)

  let eligibleDays = 0
  let completedCount = 0
  let skippedCount = 0
  let missedCount = 0
  let bestStreak = 0
  let runningStreak = 0

  for (let offset = daysBack - 1; offset >= 0; offset--) {
    const dStr = format(addDays(todayDate, -offset), 'yyyy-MM-dd')
    if (dStr < createdDateStr) continue
    const scheduled =
      habit.frequency.type === 'daily' ||
      habit.frequency.type === 'weekly_target' ||
      habit.frequency.days.includes(addDays(todayDate, -offset).getDay())
    if (!scheduled) continue

    const rec = recMap.get(dStr)
    if (rec === 'completed') {
      eligibleDays++
      completedCount++
      runningStreak++
      if (runningStreak > bestStreak) bestStreak = runningStreak
    } else if (rec === 'skipped') {
      skippedCount++
      // Deliberate skip neither counts as missed nor breaks streak
    } else if (dStr < todayStr) {
      eligibleDays++
      missedCount++
      runningStreak = 0
    } else if (dStr === todayStr) {
      eligibleDays++
    }
  }

  // Current streak walks backward from today (skipping today if still pending)
  let currentStreak = 0
  for (let offset = 0; offset < daysBack; offset++) {
    const d = addDays(todayDate, -offset)
    const dStr = format(d, 'yyyy-MM-dd')
    if (dStr < createdDateStr) break
    const scheduled =
      habit.frequency.type === 'daily' ||
      habit.frequency.type === 'weekly_target' ||
      habit.frequency.days.includes(d.getDay())
    if (!scheduled) continue
    const rec = recMap.get(dStr)
    if (rec === 'completed') {
      currentStreak++
    } else if (rec === 'skipped') {
      continue
    } else if (offset === 0) {
      // Today is still in progress
      continue
    } else {
      break
    }
  }

  const consistencyRate =
    eligibleDays > 0 ? Math.round((completedCount / eligibleDays) * 100) : null

  return {
    habitId: habit.id,
    eligibleDays,
    completedCount,
    skippedCount,
    missedCount,
    consistencyRate,
    currentStreak,
    bestStreak,
  }
}

export interface WeeklyHabitInsightSummary {
  activeHabitCount: number
  weeklyScheduledCount: number
  weeklyCompletedCount: number
  weeklyCompletionRate: number | null
  weeklyRoutineSessions: number
  observations: string[]
}

export function computeWeeklyHabitInsights(
  state: HabitsRoutinesState,
  weekStartStr: string,
  todayStr: string
): WeeklyHabitInsightSummary {
  const activeHabits = state.habits.filter((h) => h.status === 'active')
  const start = startOfWeek(parseISO(`${weekStartStr}T00:00:00`), { weekStartsOn: 1 })
  const weekDates: string[] = []
  for (let i = 0; i < 7; i++) {
    const dStr = format(addDays(start, i), 'yyyy-MM-dd')
    if (dStr <= todayStr) weekDates.push(dStr)
  }

  let weeklyScheduledCount = 0
  let weeklyCompletedCount = 0
  const observations: string[] = []
  const skippedLeaders: { name: string; skips: number }[] = []

  for (const habit of activeHabits) {
    let scheduled = 0
    let completed = 0
    let skipped = 0
    for (const dStr of weekDates) {
      if (!isHabitScheduledOnDate(habit, dStr)) continue
      const rec = state.records.find((r) => r.habitId === habit.id && r.date === dStr)
      if (rec?.status === 'skipped') {
        skipped++
        continue
      }
      if (habit.frequency.type === 'weekly_target') {
        if (rec?.status === 'completed') completed++
      } else {
        scheduled++
        if (rec?.status === 'completed') completed++
      }
    }
    if (habit.frequency.type === 'weekly_target') {
      scheduled = habit.frequency.targetPerWeek
      completed = Math.min(completed, scheduled)
    }
    weeklyScheduledCount += scheduled
    weeklyCompletedCount += completed
    if (scheduled > 0 && completed > 0 && observations.length < 2) {
      observations.push(`You completed ${habit.name} on ${completed} of its ${scheduled} scheduled days this week.`)
    }
    if (skipped >= 2) skippedLeaders.push({ name: habit.name, skips: skipped })
  }

  const weekSet = new Set(weekDates)
  const weeklyRoutineSessions = state.sessions.filter(
    (s) => s.status === 'completed' && weekSet.has(s.date)
  ).length

  if (weeklyRoutineSessions > 0) {
    const noun = weeklyRoutineSessions === 1 ? 'time' : 'times'
    observations.push(`You completed ${weeklyRoutineSessions} routine ${weeklyRoutineSessions === 1 ? 'session' : 'sessions'} (${weeklyRoutineSessions} ${noun}) this week.`)
  } else if (skippedLeaders.length > 0) {
    const top = skippedLeaders.sort((a, b) => b.skips - a.skips)[0]
    observations.push(`${top.name} was skipped ${top.skips} times this week.`)
  }

  const weeklyCompletionRate =
    weeklyScheduledCount > 0
      ? Math.round((weeklyCompletedCount / weeklyScheduledCount) * 100)
      : null

  return {
    activeHabitCount: activeHabits.length,
    weeklyScheduledCount,
    weeklyCompletedCount,
    weeklyCompletionRate,
    weeklyRoutineSessions,
    observations: observations.slice(0, 3),
  }
}

export function getRoutineEstimatedMinutes(routine: Routine): number {
  return routine.steps.reduce((sum, step) => sum + (step.durationMinutes ?? 0), 0)
}

export function sanitizeHabitsRoutinesState(raw: unknown): {
  state: HabitsRoutinesState
  invalidRecordCount: number
} {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { state: createEmptyHabitsRoutinesState(), invalidRecordCount: raw !== undefined ? 1 : 0 }
  }
  const parsed = raw as Partial<HabitsRoutinesState>
  let invalidRecordCount = 0

  const habits: Habit[] = []
  const seenHabitIds = new Set<string>()
  if (Array.isArray(parsed.habits)) {
    for (const item of parsed.habits) {
      if (!item || typeof item !== 'object') {
        invalidRecordCount++
        continue
      }
      const h = item as Partial<Habit>
      if (
        typeof h.id !== 'string' ||
        !h.id.trim() ||
        UNSAFE_KEYS.has(h.id) ||
        seenHabitIds.has(h.id) ||
        typeof h.name !== 'string' ||
        !h.name.trim()
      ) {
        invalidRecordCount++
        continue
      }
      seenHabitIds.add(h.id)
      const nowIso = new Date().toISOString()
      habits.push({
        id: h.id,
        name: h.name.trim(),
        description: typeof h.description === 'string' && h.description.trim() ? h.description.trim() : null,
        category: h.category && VALID_CATEGORIES.has(h.category) ? h.category : 'Personal',
        frequency: sanitizeFrequency(h.frequency),
        preferredTime: normalizeTime(h.preferredTime),
        estimatedDurationMinutes: normalizeDuration(h.estimatedDurationMinutes),
        status: h.status && VALID_HABIT_STATUSES.has(h.status) ? h.status : 'active',
        reminderEnabled: Boolean(h.reminderEnabled),
        createdAt: typeof h.createdAt === 'string' ? h.createdAt : nowIso,
        updatedAt: typeof h.updatedAt === 'string' ? h.updatedAt : nowIso,
      })
    }
  } else if (parsed.habits !== undefined) {
    invalidRecordCount++
  }

  const records: HabitRecord[] = []
  const seenRecordKeys = new Set<string>()
  if (Array.isArray(parsed.records)) {
    for (const item of parsed.records) {
      if (!item || typeof item !== 'object') {
        invalidRecordCount++
        continue
      }
      const r = item as Partial<HabitRecord>
      if (
        typeof r.habitId !== 'string' ||
        !seenHabitIds.has(r.habitId) ||
        !isValidIsoDate(r.date) ||
        !r.status ||
        !VALID_RECORD_STATUSES.has(r.status)
      ) {
        invalidRecordCount++
        continue
      }
      const dedupKey = `${r.habitId}::${r.date}`
      if (seenRecordKeys.has(dedupKey)) {
        invalidRecordCount++
        continue
      }
      seenRecordKeys.add(dedupKey)
      records.push({
        id: typeof r.id === 'string' && r.id.trim() ? r.id : generateHabitEntityId('hrec'),
        habitId: r.habitId,
        date: r.date,
        status: r.status,
        note: typeof r.note === 'string' && r.note.trim() ? r.note.trim() : null,
        completedAt: typeof r.completedAt === 'string' ? r.completedAt : new Date().toISOString(),
      })
    }
  } else if (parsed.records !== undefined) {
    invalidRecordCount++
  }

  const routines: Routine[] = []
  const seenRoutineIds = new Set<string>()
  if (Array.isArray(parsed.routines)) {
    for (const item of parsed.routines) {
      if (!item || typeof item !== 'object') {
        invalidRecordCount++
        continue
      }
      const rt = item as Partial<Routine>
      if (
        typeof rt.id !== 'string' ||
        !rt.id.trim() ||
        UNSAFE_KEYS.has(rt.id) ||
        seenRoutineIds.has(rt.id) ||
        typeof rt.name !== 'string' ||
        !rt.name.trim()
      ) {
        invalidRecordCount++
        continue
      }
      seenRoutineIds.add(rt.id)
      const steps: RoutineStep[] = []
      const seenStepIds = new Set<string>()
      if (Array.isArray(rt.steps)) {
        for (let i = 0; i < rt.steps.length; i++) {
          const st = rt.steps[i] as Partial<RoutineStep>
          if (
            !st ||
            typeof st !== 'object' ||
            typeof st.id !== 'string' ||
            !st.id.trim() ||
            seenStepIds.has(st.id) ||
            typeof st.title !== 'string' ||
            !st.title.trim()
          ) {
            invalidRecordCount++
            continue
          }
          seenStepIds.add(st.id)
          steps.push({
            id: st.id,
            title: st.title.trim(),
            durationMinutes: normalizeDuration(st.durationMinutes),
            habitId: typeof st.habitId === 'string' && seenHabitIds.has(st.habitId) ? st.habitId : null,
            orderIndex: typeof st.orderIndex === 'number' && Number.isFinite(st.orderIndex) ? st.orderIndex : i,
          })
        }
      }
      const nowIso = new Date().toISOString()
      routines.push({
        id: rt.id,
        name: rt.name.trim(),
        description: typeof rt.description === 'string' && rt.description.trim() ? rt.description.trim() : null,
        category: rt.category && VALID_CATEGORIES.has(rt.category) ? rt.category : 'Productivity',
        steps: steps.sort((a, b) => a.orderIndex - b.orderIndex),
        preferredTime: normalizeTime(rt.preferredTime),
        weekdays: normalizeWeekdays(rt.weekdays),
        enabled: rt.enabled !== false,
        createdAt: typeof rt.createdAt === 'string' ? rt.createdAt : nowIso,
        updatedAt: typeof rt.updatedAt === 'string' ? rt.updatedAt : nowIso,
      })
    }
  } else if (parsed.routines !== undefined) {
    invalidRecordCount++
  }

  const sessions: RoutineSession[] = []
  const seenSessionIds = new Set<string>()
  if (Array.isArray(parsed.sessions)) {
    for (const item of parsed.sessions) {
      if (!item || typeof item !== 'object') {
        invalidRecordCount++
        continue
      }
      const s = item as Partial<RoutineSession>
      if (
        typeof s.id !== 'string' ||
        !s.id.trim() ||
        seenSessionIds.has(s.id) ||
        typeof s.routineId !== 'string' ||
        !seenRoutineIds.has(s.routineId) ||
        !isValidIsoDate(s.date) ||
        (s.status !== 'in_progress' && s.status !== 'completed')
      ) {
        invalidRecordCount++
        continue
      }
      seenSessionIds.add(s.id)
      const completedStepIds = Array.isArray(s.completedStepIds)
        ? Array.from(new Set(s.completedStepIds.filter((id): id is string => typeof id === 'string' && id.length > 0)))
        : []
      sessions.push({
        id: s.id,
        routineId: s.routineId,
        date: s.date,
        status: s.status,
        completedStepIds,
        startedAt: typeof s.startedAt === 'string' ? s.startedAt : new Date().toISOString(),
        completedAt: typeof s.completedAt === 'string' ? s.completedAt : null,
      })
    }
  } else if (parsed.sessions !== undefined) {
    invalidRecordCount++
  }

  return {
    state: {
      schemaVersion: HABITS_ROUTINES_SCHEMA_VERSION,
      habits,
      records,
      routines,
      sessions,
    },
    invalidRecordCount,
  }
}

export function loadHabitsRoutinesState(
  storage: Pick<Storage, 'getItem'> | null,
  storageKey: string | null
): HabitsRoutinesState {
  if (!storage || !storageKey) return createEmptyHabitsRoutinesState()
  try {
    const raw = storage.getItem(storageKey)
    if (!raw) return createEmptyHabitsRoutinesState()
    return sanitizeHabitsRoutinesState(JSON.parse(raw)).state
  } catch {
    return createEmptyHabitsRoutinesState()
  }
}

export function saveHabitsRoutinesState(
  storage: Pick<Storage, 'setItem'> | null,
  storageKey: string | null,
  state: HabitsRoutinesState
): void {
  if (!storage || !storageKey) return
  try {
    storage.setItem(storageKey, JSON.stringify(state))
  } catch {
    // Ignore storage quota or private-mode errors safely
  }
}

export interface RoutineTemplate {
  id: string
  name: string
  description: string
  category: HabitCategory
  preferredTime: string
  weekdays: number[]
  steps: { title: string; durationMinutes: number }[]
}

export const DEFAULT_ROUTINE_TEMPLATES: RoutineTemplate[] = [
  {
    id: 'tpl-morning',
    name: 'Morning Routine',
    description: 'Start the day grounded before checking messages.',
    category: 'Personal',
    preferredTime: '07:00',
    weekdays: [0, 1, 2, 3, 4, 5, 6],
    steps: [
      { title: 'Hydrate & stretch', durationMinutes: 10 },
      { title: 'Review today’s priorities', durationMinutes: 10 },
      { title: 'First deep focus block', durationMinutes: 25 },
    ],
  },
  {
    id: 'tpl-study',
    name: 'Study Routine',
    description: 'Structured active-recall session.',
    category: 'Learning',
    preferredTime: '18:00',
    weekdays: [1, 2, 3, 4, 5],
    steps: [
      { title: 'Review notes', durationMinutes: 15 },
      { title: 'Solve practice questions', durationMinutes: 30 },
      { title: 'Revise mistakes', durationMinutes: 15 },
    ],
  },
  {
    id: 'tpl-work-startup',
    name: 'Work Startup Routine',
    description: 'Organize tasks and time blocks before deep work.',
    category: 'Productivity',
    preferredTime: '09:00',
    weekdays: [1, 2, 3, 4, 5],
    steps: [
      { title: 'Process Inbox', durationMinutes: 10 },
      { title: 'Time-block top 3 tasks', durationMinutes: 10 },
      { title: 'Clear quick replies', durationMinutes: 10 },
    ],
  },
  {
    id: 'tpl-evening',
    name: 'Evening Wind-Down',
    description: 'Close loops and prepare for tomorrow.',
    category: 'Health',
    preferredTime: '21:00',
    weekdays: [0, 1, 2, 3, 4, 5, 6],
    steps: [
      { title: 'Log completed habits', durationMinutes: 5 },
      { title: 'Plan tomorrow’s first task', durationMinutes: 10 },
      { title: 'Read offline', durationMinutes: 20 },
    ],
  },
]

export function instantiateRoutineTemplate(template: RoutineTemplate): Routine {
  const nowIso = new Date().toISOString()
  return {
    id: generateHabitEntityId('rtn'),
    name: template.name,
    description: template.description,
    category: template.category,
    preferredTime: template.preferredTime,
    weekdays: [...template.weekdays],
    enabled: true,
    steps: template.steps.map((step, i) => ({
      id: generateHabitEntityId('rstp'),
      title: step.title,
      durationMinutes: step.durationMinutes,
      habitId: null,
      orderIndex: i,
    })),
    createdAt: nowIso,
    updatedAt: nowIso,
  }
}
