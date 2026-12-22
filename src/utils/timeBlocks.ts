import { addDays, format, parseISO, startOfWeek } from 'date-fns'
import { Task } from '@/types'
import { FocusSessionRecord } from './focusTimer'
import { TaskEstimateMap } from './timeBudget'

export const TIME_BLOCKS_SCHEMA_VERSION = 1 as const

export interface TimeBlock {
  id: string
  taskId: string
  date: string // 'yyyy-MM-dd' local calendar date
  startMinutes: number // 0..1439
  durationMinutes: number // 5..480
}

interface StoredTimeBlocksV1 {
  version: typeof TIME_BLOCKS_SCHEMA_VERSION
  blocks: TimeBlock[]
}

export interface TimeBlockConflicts {
  overlappingBlockIds: Set<string>
  overCapacity: boolean
  totalScheduledMinutes: number
  pastBlockIds: Set<string>
  deletedTaskBlockIds: Set<string>
  completedTaskBlockIds: Set<string>
}

export interface ScheduleExecutionSummary {
  totalScheduledMinutes: number
  completedScheduledMinutes: number
  actualFocusMinutes: number
  unscheduledEstimatedMinutes: number
}

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/

function isValidCalendarDate(dateStr: string): boolean {
  if (!DATE_REGEX.test(dateStr)) return false
  const [y, m, d] = dateStr.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d))
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d
}

export function getTimeBlocksStorageKey(userId?: string | null): string {
  return `wkly_time_blocks_${userId || 'anon'}`
}

export function generateTimeBlockId(nowMs: number = Date.now()): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `blk-${crypto.randomUUID()}`
  }
  return `blk-${nowMs}-${Math.random().toString(36).slice(2, 8)}`
}

export function sanitizeTimeBlock(raw: unknown): TimeBlock | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const b = raw as Partial<TimeBlock>
  const id = typeof b.id === 'string' ? b.id.trim() : ''
  const taskId = typeof b.taskId === 'string' ? b.taskId.trim() : ''
  const date = typeof b.date === 'string' ? b.date.trim() : ''
  if (!id || !taskId || !isValidCalendarDate(date)) return null
  if (
    typeof b.startMinutes !== 'number' ||
    !Number.isFinite(b.startMinutes) ||
    b.startMinutes < 0 ||
    b.startMinutes > 1439
  ) {
    return null
  }
  if (
    typeof b.durationMinutes !== 'number' ||
    !Number.isFinite(b.durationMinutes) ||
    b.durationMinutes < 5 ||
    b.durationMinutes > 480
  ) {
    return null
  }
  return {
    id,
    taskId,
    date,
    startMinutes: Math.round(b.startMinutes),
    durationMinutes: Math.round(b.durationMinutes),
  }
}

export function loadTimeBlocks(
  storage: Pick<Storage, 'getItem'> | null | undefined,
  key: string
): TimeBlock[] {
  if (!storage) return []
  try {
    const raw = storage.getItem(key)
    if (!raw) return []
    const parsed = JSON.parse(raw) as Partial<StoredTimeBlocksV1>
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      parsed.version !== TIME_BLOCKS_SCHEMA_VERSION ||
      !Array.isArray(parsed.blocks)
    ) {
      return []
    }
    const valid: TimeBlock[] = []
    const seen = new Set<string>()
    for (const item of parsed.blocks) {
      const clean = sanitizeTimeBlock(item)
      if (!clean || seen.has(clean.id)) continue
      seen.add(clean.id)
      valid.push(clean)
    }
    return valid
  } catch {
    return []
  }
}

export function saveTimeBlocks(
  storage: Pick<Storage, 'setItem'> | null | undefined,
  key: string,
  blocks: TimeBlock[]
): boolean {
  if (!storage) return false
  try {
    const payload: StoredTimeBlocksV1 = {
      version: TIME_BLOCKS_SCHEMA_VERSION,
      blocks,
    }
    storage.setItem(key, JSON.stringify(payload))
    return true
  } catch {
    return false
  }
}

export function createTimeBlock(input: {
  taskId: string
  date: string
  startMinutes: number
  durationMinutes: number
}): TimeBlock {
  return {
    id: generateTimeBlockId(),
    taskId: input.taskId,
    date: isValidCalendarDate(input.date) ? input.date : format(new Date(), 'yyyy-MM-dd'),
    startMinutes: Math.max(0, Math.min(1439, Math.round(input.startMinutes))),
    durationMinutes: Math.max(5, Math.min(480, Math.round(input.durationMinutes))),
  }
}

export function stepCalendarDate(dateStr: string, deltaDays: number): string {
  const base = isValidCalendarDate(dateStr) ? parseISO(dateStr) : new Date()
  return format(addDays(base, deltaDays), 'yyyy-MM-dd')
}

export function findNextFreeSlot(
  blocks: TimeBlock[],
  date: string,
  durationMinutes: number,
  preferredStartMinutes = 540,
  excludeBlockId?: string
): number | null {
  const dur = Math.max(5, Math.min(480, Math.round(durationMinutes)))
  const dayBlocks = blocks
    .filter((b) => b.date === date && b.id !== excludeBlockId)
    .sort((a, b) => a.startMinutes - b.startMinutes)

  let candidate = Math.max(0, Math.min(1440 - dur, Math.round(preferredStartMinutes)))
  for (const b of dayBlocks) {
    const bEnd = b.startMinutes + b.durationMinutes
    if (candidate + dur <= b.startMinutes) {
      break
    }
    if (candidate < bEnd) {
      candidate = bEnd
    }
  }
  if (candidate + dur > 1440) {
    return null
  }
  return candidate
}

export function updateTimeBlock(
  blocks: TimeBlock[],
  blockId: string,
  patch: Partial<Pick<TimeBlock, 'date' | 'startMinutes' | 'durationMinutes'>>
): TimeBlock[] {
  return blocks.map((b) => {
    if (b.id !== blockId) return b
    return {
      ...b,
      date: patch.date && isValidCalendarDate(patch.date) ? patch.date : b.date,
      startMinutes:
        typeof patch.startMinutes === 'number' && Number.isFinite(patch.startMinutes)
          ? Math.max(0, Math.min(1439, Math.round(patch.startMinutes)))
          : b.startMinutes,
      durationMinutes:
        typeof patch.durationMinutes === 'number' && Number.isFinite(patch.durationMinutes)
          ? Math.max(5, Math.min(480, Math.round(patch.durationMinutes)))
          : b.durationMinutes,
    }
  })
}

export function deleteTimeBlock(blocks: TimeBlock[], blockId: string): TimeBlock[] {
  return blocks.filter((b) => b.id !== blockId)
}

export function formatMinutesOfDay(minutes: number): string {
  const clamped = Math.max(0, Math.min(1439, Math.round(minutes)))
  const hh = Math.floor(clamped / 60)
  const mm = clamped % 60
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`
}

export function detectTimeBlockConflicts(
  blocksForDate: TimeBlock[],
  tasksById: Map<string, Pick<Task, 'id' | 'completed'>>,
  capacityMinutes: number | null,
  nowDate: Date = new Date()
): TimeBlockConflicts {
  const overlappingBlockIds = new Set<string>()
  const pastBlockIds = new Set<string>()
  const deletedTaskBlockIds = new Set<string>()
  const completedTaskBlockIds = new Set<string>()

  const todayStr = format(nowDate, 'yyyy-MM-dd')
  const nowMinutes = nowDate.getHours() * 60 + nowDate.getMinutes()

  let totalScheduledMinutes = 0
  const sorted = [...blocksForDate].sort((a, b) => a.startMinutes - b.startMinutes)

  for (let i = 0; i < sorted.length; i++) {
    const a = sorted[i]
    totalScheduledMinutes += a.durationMinutes

    const task = tasksById.get(a.taskId)
    if (!task) {
      deletedTaskBlockIds.add(a.id)
    } else if (task.completed) {
      completedTaskBlockIds.add(a.id)
    }

    if (a.date < todayStr || (a.date === todayStr && a.startMinutes + a.durationMinutes <= nowMinutes)) {
      pastBlockIds.add(a.id)
    }

    const aEnd = a.startMinutes + a.durationMinutes
    for (let j = i + 1; j < sorted.length; j++) {
      const b = sorted[j]
      if (b.startMinutes < aEnd) {
        overlappingBlockIds.add(a.id)
        overlappingBlockIds.add(b.id)
      } else {
        break
      }
    }
  }

  return {
    overlappingBlockIds,
    overCapacity: capacityMinutes !== null && totalScheduledMinutes > capacityMinutes,
    totalScheduledMinutes,
    pastBlockIds,
    deletedTaskBlockIds,
    completedTaskBlockIds,
  }
}

export function computeScheduleExecutionSummary(
  blocksForDate: TimeBlock[],
  tasksById: Map<string, Pick<Task, 'id' | 'completed'>>,
  unscheduledTasks: Pick<Task, 'id' | 'completed'>[],
  focusHistory: FocusSessionRecord[],
  estimates: TaskEstimateMap,
  dateStr: string
): ScheduleExecutionSummary {
  let totalScheduledMinutes = 0
  let completedScheduledMinutes = 0
  const scheduledTaskIds = new Set<string>()

  for (const b of blocksForDate) {
    totalScheduledMinutes += b.durationMinutes
    scheduledTaskIds.add(b.taskId)
    const task = tasksById.get(b.taskId)
    if (task?.completed) {
      completedScheduledMinutes += b.durationMinutes
    }
  }

  let actualSeconds = 0
  for (const rec of focusHistory) {
    if (rec.date === dateStr && rec.durationSeconds > 0) {
      actualSeconds += rec.durationSeconds
    }
  }

  let unscheduledEstimatedMinutes = 0
  for (const t of unscheduledTasks) {
    if (!t.completed && !scheduledTaskIds.has(t.id)) {
      const est = estimates[t.id]
      if (typeof est === 'number' && est > 0) {
        unscheduledEstimatedMinutes += est
      }
    }
  }

  return {
    totalScheduledMinutes,
    completedScheduledMinutes,
    actualFocusMinutes: Math.round(actualSeconds / 60),
    unscheduledEstimatedMinutes,
  }
}

export interface WeeklyDaySummary {
  date: string
  blocks: TimeBlock[]
  scheduledMinutes: number
  conflicts: TimeBlockConflicts
}

export interface WeeklyScheduleSummary {
  days: WeeklyDaySummary[]
  totalScheduledMinutes: number
  totalCapacityMinutes: number | null
  overloadedDaysCount: number
  underutilizedDaysCount: number
  completedScheduledMinutes: number
  actualFocusMinutes: number
  unscheduledEstimatedMinutes: number
}

export function getWeekDayStrings(
  anchorDateStr: string,
  weekStartsOn: 0 | 1 = 1
): string[] {
  const anchor = isValidCalendarDate(anchorDateStr) ? parseISO(anchorDateStr) : new Date()
  const start = startOfWeek(anchor, { weekStartsOn })
  const days: string[] = []
  for (let i = 0; i < 7; i++) {
    days.push(format(addDays(start, i), 'yyyy-MM-dd'))
  }
  return days
}

export function computeWeeklyScheduleSummary(
  weekDays: string[],
  allBlocks: TimeBlock[],
  tasksById: Map<string, Pick<Task, 'id' | 'completed'>>,
  unscheduledCandidates: Pick<Task, 'id' | 'completed'>[],
  focusHistory: FocusSessionRecord[],
  estimates: TaskEstimateMap,
  dailyCapacityMinutes: number | null,
  nowDate: Date = new Date()
): WeeklyScheduleSummary {
  const weekSet = new Set(weekDays)
  const scheduledInWeekTaskIds = new Set<string>()
  let totalScheduledMinutes = 0
  let completedScheduledMinutes = 0
  let overloadedDaysCount = 0
  let underutilizedDaysCount = 0

  const days: WeeklyDaySummary[] = weekDays.map((date) => {
    const dayBlocks = allBlocks
      .filter((b) => b.date === date)
      .sort((a, b) => a.startMinutes - b.startMinutes)
    const conflicts = detectTimeBlockConflicts(dayBlocks, tasksById, dailyCapacityMinutes, nowDate)
    const scheduledMinutes = conflicts.totalScheduledMinutes

    totalScheduledMinutes += scheduledMinutes
    for (const b of dayBlocks) {
      scheduledInWeekTaskIds.add(b.taskId)
      if (tasksById.get(b.taskId)?.completed) {
        completedScheduledMinutes += b.durationMinutes
      }
    }

    if (dailyCapacityMinutes !== null) {
      if (scheduledMinutes > dailyCapacityMinutes) {
        overloadedDaysCount++
      } else if (scheduledMinutes < dailyCapacityMinutes) {
        underutilizedDaysCount++
      }
    }

    return { date, blocks: dayBlocks, scheduledMinutes, conflicts }
  })

  let actualSeconds = 0
  for (const rec of focusHistory) {
    if (weekSet.has(rec.date) && rec.durationSeconds > 0) {
      actualSeconds += rec.durationSeconds
    }
  }

  let unscheduledEstimatedMinutes = 0
  for (const t of unscheduledCandidates) {
    if (!t.completed && !scheduledInWeekTaskIds.has(t.id)) {
      const est = estimates[t.id]
      if (typeof est === 'number' && est > 0) {
        unscheduledEstimatedMinutes += est
      }
    }
  }

  return {
    days,
    totalScheduledMinutes,
    totalCapacityMinutes: dailyCapacityMinutes !== null ? dailyCapacityMinutes * weekDays.length : null,
    overloadedDaysCount,
    underutilizedDaysCount,
    completedScheduledMinutes,
    actualFocusMinutes: Math.round(actualSeconds / 60),
    unscheduledEstimatedMinutes,
  }
}
