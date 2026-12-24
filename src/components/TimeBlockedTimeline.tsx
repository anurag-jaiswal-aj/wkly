import { useEffect, useMemo, useRef, useState } from 'react'
import { format, parseISO } from 'date-fns'
import { useModalFocusTrap } from '@/hooks/useModalFocusTrap'
import { Task } from '@/types'
import { FocusSessionRecord } from '@/utils/focusTimer'
import { TaskEstimateMap } from '@/utils/timeBudget'
import {
  computeScheduleExecutionSummary,
  computeWeeklyScheduleSummary,
  detectTimeBlockConflicts,
  findNextFreeSlot,
  formatMinutesOfDay,
  getWeekDayStrings,
  stepCalendarDate,
  TimeBlock,
} from '@/utils/timeBlocks'

const BASE_DURATION_OPTIONS = [15, 30, 45, 60, 90, 120, 180]

interface TimeBlockedTimelineProps {
  defaultDate: string
  blocks: TimeBlock[]
  tasks: Task[]
  unscheduledCandidates: Task[]
  estimates: TaskEstimateMap
  capacityMinutes: number | null
  focusHistory: FocusSessionRecord[]
  onCreateBlock: (input: { taskId: string; date: string; startMinutes: number; durationMinutes: number }) => void
  onUpdateBlock: (blockId: string, patch: Partial<Pick<TimeBlock, 'date' | 'startMinutes' | 'durationMinutes'>>) => void
  onDeleteBlock: (blockId: string) => void
  onToggleTask?: (taskId: string) => void
  onFocusTask: (taskId: string) => void
  onClose: () => void
}

function parseTimeToMinutes(timeStr: string): number | null {
  if (!timeStr || !timeStr.includes(':')) return null
  const [hh, mm] = timeStr.split(':').map(Number)
  if (!Number.isFinite(hh) || !Number.isFinite(mm)) return null
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return null
  return hh * 60 + mm
}

function getDurationOptions(currentDuration: number): number[] {
  if (BASE_DURATION_OPTIONS.includes(currentDuration)) {
    return BASE_DURATION_OPTIONS
  }
  return [...BASE_DURATION_OPTIONS, currentDuration].sort((a, b) => a - b)
}

export default function TimeBlockedTimeline({
  defaultDate,
  blocks,
  tasks,
  unscheduledCandidates,
  estimates,
  capacityMinutes,
  focusHistory,
  onCreateBlock,
  onUpdateBlock,
  onDeleteBlock,
  onToggleTask,
  onFocusTask,
  onClose,
}: TimeBlockedTimelineProps) {
  const dialogRef = useRef<HTMLDivElement>(null)
  const closeBtnRef = useRef<HTMLButtonElement>(null)
  const titleRef = useRef<HTMLHeadingElement>(null)
  useModalFocusTrap(true, dialogRef, onClose, closeBtnRef)

  const [viewMode, setViewMode] = useState<'day' | 'week'>('day')
  const [selectedDate, setSelectedDate] = useState(defaultDate)
  const [newStartTime, setNewStartTime] = useState('09:00')
  const [statusAnnouncement, setStatusAnnouncement] = useState('')
  const [nowDate, setNowDate] = useState(() => new Date())

  // Keep current-time indicator and past-block detection fresh every minute
  useEffect(() => {
    const id = window.setInterval(() => {
      setNowDate(new Date())
    }, 60_000)
    return () => window.clearInterval(id)
  }, [])

  const weekDays = useMemo(() => getWeekDayStrings(selectedDate, 1), [selectedDate])
  const weekRangeLabel = useMemo(
    () => `${format(parseISO(weekDays[0]), 'MMM d')} – ${format(parseISO(weekDays[6]), 'MMM d, yyyy')}`,
    [weekDays]
  )
  const isCurrentWeek = weekDays.includes(defaultDate)
  const isToday = selectedDate === defaultDate

  const tasksById = useMemo(() => {
    const map = new Map<string, Task>()
    for (const t of tasks) {
      map.set(t.id, t)
    }
    return map
  }, [tasks])

  const blocksForDate = useMemo(
    () => blocks.filter((b) => b.date === selectedDate).sort((a, b) => a.startMinutes - b.startMinutes),
    [blocks, selectedDate]
  )

  const weeklySummary = useMemo(
    () =>
      viewMode === 'week'
        ? computeWeeklyScheduleSummary(
            weekDays,
            blocks,
            tasksById,
            unscheduledCandidates,
            focusHistory,
            estimates,
            capacityMinutes,
            nowDate
          )
        : null,
    [viewMode, weekDays, blocks, tasksById, unscheduledCandidates, focusHistory, estimates, capacityMinutes, nowDate]
  )

  const scheduledTaskIds = useMemo(
    () =>
      new Set(
        viewMode === 'week' && weeklySummary
          ? weeklySummary.days.flatMap((d) => d.blocks.map((b) => b.taskId))
          : blocksForDate.map((b) => b.taskId)
      ),
    [viewMode, weeklySummary, blocksForDate]
  )

  const unscheduledTasks = useMemo(
    () => unscheduledCandidates.filter((t) => !t.completed && !scheduledTaskIds.has(t.id) && !t.reminder_time),
    [unscheduledCandidates, scheduledTaskIds]
  )

  const conflicts = useMemo(
    () =>
      viewMode === 'day'
        ? detectTimeBlockConflicts(blocksForDate, tasksById, capacityMinutes, nowDate)
        : null,
    [viewMode, blocksForDate, tasksById, capacityMinutes, nowDate]
  )

  const summary = useMemo(
    () =>
      viewMode === 'day'
        ? computeScheduleExecutionSummary(
            blocksForDate,
            tasksById,
            unscheduledTasks,
            focusHistory,
            estimates,
            selectedDate
          )
        : null,
    [viewMode, blocksForDate, tasksById, unscheduledTasks, focusHistory, estimates, selectedDate]
  )

  const currentTimeLabel = formatMinutesOfDay(nowDate.getHours() * 60 + nowDate.getMinutes())

  const announce = (msg: string) => {
    setStatusAnnouncement(msg)
  }

  const handleStepDate = (deltaDays: number, label: string) => {
    const next = stepCalendarDate(selectedDate, deltaDays)
    setSelectedDate(next)
    announce(`Showing ${label}: ${format(parseISO(next), 'EEE, MMM d, yyyy')}`)
  }

  const handleJumpToday = () => {
    setSelectedDate(defaultDate)
    announce(`Jumped to ${viewMode === 'week' ? 'current week' : 'today'}`)
  }

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="time-blocked-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose()
        }
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-3 sm:p-4 overflow-y-auto"
    >
      <div
        className={`w-full ${
          viewMode === 'week' ? 'max-w-6xl' : 'max-w-4xl'
        } rounded-landing-window border border-landing-border-strong bg-landing-card shadow-landing-elevated overflow-hidden flex flex-col max-h-[92dvh]`}
      >
        {/* Persistent screen-reader live region */}
        <div role="status" aria-live="polite" className="sr-only">
          {statusAnnouncement}
        </div>

        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-5 py-3 sm:py-4 border-b border-landing-border-subtle">
          <div>
            <h2
              ref={titleRef}
              tabIndex={-1}
              id="time-blocked-title"
              className="text-lg font-semibold text-gray-900 dark:text-gray-100 focus:outline-none"
            >
              {viewMode === 'week' ? 'Weekly Time-Blocked Schedule' : 'Daily Time-Blocked Schedule'}
            </h2>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              Schedule tasks into time slots, track planned vs actual, and spot conflicts. Now: {currentTimeLabel}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {/* Day / Week toggle */}
            <div className="inline-flex rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 p-0.5">
              <button
                type="button"
                aria-pressed={viewMode === 'day'}
                onClick={() => {
                  setViewMode('day')
                  announce('Switched to Day view')
                }}
                className={`min-h-[36px] sm:min-h-[30px] px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                  viewMode === 'day'
                    ? 'bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100 shadow-sm'
                    : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-200'
                }`}
              >
                Day
              </button>
              <button
                type="button"
                aria-pressed={viewMode === 'week'}
                onClick={() => {
                  setViewMode('week')
                  announce('Switched to Week view')
                }}
                className={`min-h-[36px] sm:min-h-[30px] px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                  viewMode === 'week'
                    ? 'bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100 shadow-sm'
                    : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-200'
                }`}
              >
                Week
              </button>
            </div>

            {viewMode === 'week' ? (
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  aria-label="Previous week"
                  onClick={() => handleStepDate(-7, 'previous week')}
                  className="min-h-[36px] sm:min-h-[30px] px-2.5 py-1 text-xs rounded-lg border border-gray-300 dark:border-gray-700 text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800"
                >
                  Prev
                </button>
                <button
                  type="button"
                  aria-label="Jump to current week"
                  aria-current={isCurrentWeek ? 'date' : undefined}
                  onClick={handleJumpToday}
                  className={`min-h-[36px] sm:min-h-[30px] px-2.5 py-1 text-xs rounded-lg border ${
                    isCurrentWeek
                      ? 'border-black dark:border-white bg-black dark:bg-white text-white dark:text-black font-medium'
                      : 'border-gray-300 dark:border-gray-700 text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800'
                  }`}
                >
                  Today
                </button>
                <button
                  type="button"
                  aria-label="Next week"
                  onClick={() => handleStepDate(7, 'next week')}
                  className="min-h-[36px] sm:min-h-[30px] px-2.5 py-1 text-xs rounded-lg border border-gray-300 dark:border-gray-700 text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800"
                >
                  Next
                </button>
                <span
                  aria-live="polite"
                  className="ml-1 text-xs font-medium text-gray-700 dark:text-gray-300 whitespace-nowrap"
                >
                  {weekRangeLabel}
                </span>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  aria-label="Previous day"
                  onClick={() => handleStepDate(-1, 'previous day')}
                  className="min-h-[36px] sm:min-h-[30px] px-2.5 py-1 text-xs rounded-lg border border-gray-300 dark:border-gray-700 text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800"
                >
                  Prev
                </button>
                <button
                  type="button"
                  aria-label="Jump to today"
                  aria-current={isToday ? 'date' : undefined}
                  onClick={handleJumpToday}
                  className={`min-h-[36px] sm:min-h-[30px] px-2.5 py-1 text-xs rounded-lg border ${
                    isToday
                      ? 'border-black dark:border-white bg-black dark:bg-white text-white dark:text-black font-medium'
                      : 'border-gray-300 dark:border-gray-700 text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800'
                  }`}
                >
                  Today
                </button>
                <button
                  type="button"
                  aria-label="Next day"
                  onClick={() => handleStepDate(1, 'next day')}
                  className="min-h-[36px] sm:min-h-[30px] px-2.5 py-1 text-xs rounded-lg border border-gray-300 dark:border-gray-700 text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800"
                >
                  Next
                </button>
                <label htmlFor="timeline-date" className="sr-only">
                  Schedule date
                </label>
                <input
                  id="timeline-date"
                  type="date"
                  value={selectedDate}
                  onChange={(e) => {
                    if (e.target.value) {
                      setSelectedDate(e.target.value)
                      announce(`Showing ${format(parseISO(e.target.value), 'EEE, MMM d, yyyy')}`)
                    }
                  }}
                  aria-label="Schedule date"
                  className="min-h-[36px] sm:min-h-[30px] px-2.5 py-1 text-xs rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100"
                />
              </div>
            )}

            <button
              ref={closeBtnRef}
              type="button"
              onClick={onClose}
              aria-label="Close time-blocked schedule"
              className="min-h-[36px] min-w-[36px] sm:min-h-[32px] sm:min-w-[32px] p-1.5 rounded-landing-control text-landing-text-secondary hover:text-landing-text-primary hover:bg-landing-inset transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white"
            >
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">close</span>
            </button>
          </div>
        </div>

        {/* Summary Bar */}
        <div className="flex flex-wrap items-center gap-3 px-4 sm:px-5 py-2.5 bg-landing-inset border-b border-landing-border-subtle text-xs">
          {viewMode === 'day' && summary && conflicts ? (
            <>
              <span className="text-gray-700 dark:text-gray-300">
                Scheduled: <strong className="font-semibold">{summary.totalScheduledMinutes}m</strong>
              </span>
              <span className="text-gray-700 dark:text-gray-300">
                Completed: <strong className="font-semibold">{summary.completedScheduledMinutes}m</strong>
              </span>
              <span className="text-gray-700 dark:text-gray-300">
                Actual focus: <strong className="font-semibold">{summary.actualFocusMinutes}m</strong>
              </span>
              <span className="text-gray-700 dark:text-gray-300">
                Unscheduled est: <strong className="font-semibold">{summary.unscheduledEstimatedMinutes}m</strong>
              </span>
              {conflicts.overCapacity && (
                <span
                  role="status"
                  className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200 font-medium"
                >
                  Over capacity ({conflicts.totalScheduledMinutes}m / {capacityMinutes}m)
                </span>
              )}
            </>
          ) : weeklySummary ? (
            <>
              <span className="text-gray-700 dark:text-gray-300">
                Scheduled: <strong className="font-semibold">{weeklySummary.totalScheduledMinutes}m</strong>
              </span>
              <span className="text-gray-700 dark:text-gray-300">
                Completed: <strong className="font-semibold">{weeklySummary.completedScheduledMinutes}m</strong>
              </span>
              <span className="text-gray-700 dark:text-gray-300">
                Actual focus: <strong className="font-semibold">{weeklySummary.actualFocusMinutes}m</strong>
              </span>
              <span className="text-gray-700 dark:text-gray-300">
                Unscheduled est: <strong className="font-semibold">{weeklySummary.unscheduledEstimatedMinutes}m</strong>
              </span>
              {weeklySummary.totalCapacityMinutes !== null && (
                <span className="text-gray-700 dark:text-gray-300">
                  Capacity: <strong className="font-semibold">{weeklySummary.totalCapacityMinutes}m</strong>
                </span>
              )}
              {weeklySummary.overloadedDaysCount > 0 && (
                <span
                  role="status"
                  className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200 font-medium"
                >
                  Overloaded days: {weeklySummary.overloadedDaysCount}
                </span>
              )}
              {weeklySummary.underutilizedDaysCount > 0 && (
                <span className="px-2 py-0.5 rounded-landing-badge bg-landing-accent-muted text-landing-accent-text border border-landing-accent-border font-medium">
                  Underutilized: {weeklySummary.underutilizedDaysCount}
                </span>
              )}
            </>
          ) : null}
        </div>

        {/* Body */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 p-3 sm:p-5 overflow-y-auto flex-1">
          {viewMode === 'week' && weeklySummary ? (
            <div className="lg:col-span-12 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-2.5">
                {weeklySummary.days.map((day) => {
                  const dayLabel = format(parseISO(day.date), 'EEE d')
                  const fullDayLabel = format(parseISO(day.date), 'EEEE, MMM d')
                  const isSelectedDay = day.date === selectedDate
                  return (
                    <section
                      key={day.date}
                      aria-label={`Schedule for ${fullDayLabel}`}
                      className={`rounded-landing-control border p-2.5 flex flex-col gap-2 min-h-[150px] ${
                        day.conflicts.overCapacity
                          ? 'border-amber-300 dark:border-amber-700 bg-amber-50/40 dark:bg-amber-900/10'
                          : isSelectedDay
                          ? 'border-landing-accent-border bg-landing-accent-muted/40'
                          : 'border-landing-border-subtle bg-landing-inset/60'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1 border-b border-landing-border-subtle pb-1.5">
                        <button
                          type="button"
                          aria-pressed={isSelectedDay}
                          onClick={() => {
                            setSelectedDate(day.date)
                            announce(`Selected ${fullDayLabel}`)
                          }}
                          className={`min-h-[28px] px-1 text-xs font-semibold text-left hover:underline ${
                            isSelectedDay ? 'text-landing-accent-text' : 'text-landing-text-primary'
                          }`}
                        >
                          {dayLabel}
                        </button>
                        <span className="text-[11px] text-gray-500 dark:text-gray-400">
                          {day.scheduledMinutes}m
                        </span>
                      </div>
                      {day.conflicts.overCapacity && (
                        <span className="text-[10px] font-medium text-amber-700 dark:text-amber-300">
                          Overload
                        </span>
                      )}
                      {day.blocks.length === 0 ? (
                        <p className="text-[11px] text-gray-400 dark:text-gray-500 italic">No blocks</p>
                      ) : (
                        <ul className="space-y-1.5">
                          {day.blocks.map((block) => {
                            const task = tasksById.get(block.taskId)
                            const isOverlap = day.conflicts.overlappingBlockIds.has(block.id)
                            const isCompleted = day.conflicts.completedTaskBlockIds.has(block.id)
                            const isDeleted = day.conflicts.deletedTaskBlockIds.has(block.id)
                            const isPast = day.conflicts.pastBlockIds.has(block.id)
                            const taskTitle = task ? task.title : 'Deleted task'
                            return (
                              <li
                                key={block.id}
                                className={`rounded border p-2 text-xs space-y-1 ${
                                  isOverlap
                                    ? 'border-amber-400 bg-amber-50 dark:bg-amber-900/20'
                                    : 'border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900'
                                } ${isCompleted ? 'opacity-65' : ''}`}
                              >
                                <div
                                  className={`font-medium truncate ${
                                    isCompleted
                                      ? 'line-through text-gray-500 dark:text-gray-400'
                                      : 'text-gray-900 dark:text-gray-100'
                                  }`}
                                >
                                  {taskTitle}
                                </div>
                                <div className="text-[11px] text-gray-500 dark:text-gray-400">
                                  {formatMinutesOfDay(block.startMinutes)} ({block.durationMinutes}m)
                                </div>
                                {(isOverlap || isCompleted || isDeleted || isPast) && (
                                  <div className="flex flex-wrap gap-1">
                                    {isOverlap && (
                                      <span className="px-1 py-0.5 rounded bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200 text-[10px] font-medium">
                                        Overlap
                                      </span>
                                    )}
                                    {isCompleted && (
                                      <span className="px-1 py-0.5 rounded bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-200 text-[10px] font-medium">
                                        Done
                                      </span>
                                    )}
                                    {isDeleted && (
                                      <span className="px-1 py-0.5 rounded bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-200 text-[10px] font-medium">
                                        Deleted
                                      </span>
                                    )}
                                    {isPast && !isCompleted && (
                                      <span className="px-1 py-0.5 rounded bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400 text-[10px]">
                                        Past
                                      </span>
                                    )}
                                  </div>
                                )}
                                <select
                                  aria-label={`Move ${taskTitle} to day`}
                                  value={block.date}
                                  onChange={(e) => {
                                    onUpdateBlock(block.id, { date: e.target.value })
                                    announce(`Moved ${taskTitle} to ${format(parseISO(e.target.value), 'EEE, MMM d')}`)
                                    titleRef.current?.focus()
                                  }}
                                  className="w-full min-h-[32px] px-1.5 py-1 text-[11px] rounded border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-200"
                                >
                                  {weekDays.map((d) => (
                                    <option key={d} value={d}>
                                      {format(parseISO(d), 'EEE M/d')}
                                    </option>
                                  ))}
                                </select>
                                <div className="flex flex-wrap items-center gap-1 pt-0.5">
                                  {task && !task.completed && (
                                    <button
                                      type="button"
                                      aria-label={`Focus on ${task.title}`}
                                      onClick={() => {
                                        onFocusTask(task.id)
                                        onClose()
                                      }}
                                      className="min-h-[30px] px-2 py-0.5 text-[11px] rounded bg-black dark:bg-white text-white dark:text-black hover:opacity-90"
                                    >
                                      Focus
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    aria-label={`Remove block for ${taskTitle}`}
                                    onClick={() => {
                                      onDeleteBlock(block.id)
                                      announce(`Removed ${taskTitle} from schedule`)
                                      titleRef.current?.focus()
                                    }}
                                    className="min-h-[30px] px-2 py-0.5 text-[11px] rounded border border-gray-300 dark:border-gray-700 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800"
                                  >
                                    Remove
                                  </button>
                                </div>
                              </li>
                            )
                          })}
                        </ul>
                      )}
                    </section>
                  )
                })}
              </div>
            </div>
          ) : (
            /* Daily Timeline Column */
            <div className="lg:col-span-7 space-y-2.5 overflow-y-auto pr-1">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">
                Scheduled Blocks ({blocksForDate.length})
              </h3>
              {blocksForDate.length === 0 ? (
                <div className="rounded-lg border border-dashed border-gray-300 dark:border-gray-700 p-6 text-center text-sm text-gray-500 dark:text-gray-400">
                  No time blocks scheduled for {format(parseISO(selectedDate), 'EEE, MMM d')}. Pick a task on the right to schedule it.
                </div>
              ) : (
                <ul className="space-y-2">
                  {blocksForDate.map((block) => {
                    const task = tasksById.get(block.taskId)
                    const isOverlap = conflicts?.overlappingBlockIds.has(block.id) ?? false
                    const isCompleted = conflicts?.completedTaskBlockIds.has(block.id) ?? false
                    const isDeleted = conflicts?.deletedTaskBlockIds.has(block.id) ?? false
                    const isPast = conflicts?.pastBlockIds.has(block.id) ?? false
                    const endMinutes = block.startMinutes + block.durationMinutes
                    const endLabel =
                      endMinutes >= 1440 ? '24:00' : formatMinutesOfDay(endMinutes)
                    const taskTitle = task ? task.title : 'Deleted task'
                    const durationOptions = getDurationOptions(block.durationMinutes)

                    return (
                      <li
                        key={block.id}
                        className={`rounded-lg border p-3 transition-colors ${
                          isOverlap
                            ? 'border-amber-400 bg-amber-50/70 dark:bg-amber-900/20'
                            : 'border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800/60'
                        } ${isCompleted ? 'opacity-65' : ''}`}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              {task && onToggleTask && (
                                <span className="inline-flex min-h-[28px] min-w-[28px] items-center justify-center">
                                  <input
                                    type="checkbox"
                                    checked={task.completed}
                                    onChange={() => {
                                      onToggleTask(task.id)
                                    }}
                                    aria-label={`Mark ${task.title} ${task.completed ? 'incomplete' : 'complete'}`}
                                    className="h-4 w-4 rounded border-landing-border-strong accent-emerald-600 dark:accent-emerald-400 focus:ring-black dark:focus:ring-white"
                                  />
                                </span>
                              )}
                              <span
                                className={`text-sm font-medium truncate ${
                                  isCompleted
                                    ? 'line-through text-gray-500 dark:text-gray-400'
                                    : 'text-gray-900 dark:text-gray-100'
                                }`}
                              >
                                {taskTitle}
                              </span>
                            </div>
                            <div className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                              {formatMinutesOfDay(block.startMinutes)} – {endLabel} ({block.durationMinutes}m)
                              {task?.priority ? ` • ${task.priority}` : ''}
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {isOverlap && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200 text-[11px] font-medium">
                                Overlap
                              </span>
                            )}
                            {isCompleted && (
                              <span className="px-1.5 py-0.5 rounded bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-200 text-[11px] font-medium">
                                Completed
                              </span>
                            )}
                            {isDeleted && (
                              <span className="px-1.5 py-0.5 rounded bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-200 text-[11px] font-medium">
                                Deleted task
                              </span>
                            )}
                            {isPast && !isCompleted && (
                              <span className="px-1.5 py-0.5 rounded bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400 text-[11px]">
                                Past
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 mt-2.5 pt-2 border-t border-gray-100 dark:border-gray-700/60">
                          <label className="text-[11px] text-gray-500 dark:text-gray-400 flex items-center gap-1">
                            Start
                            <input
                              type="time"
                              value={formatMinutesOfDay(block.startMinutes)}
                              onChange={(e) => {
                                const parsed = parseTimeToMinutes(e.target.value)
                                if (parsed !== null) {
                                  onUpdateBlock(block.id, { startMinutes: parsed })
                                }
                              }}
                              aria-label={`Start time for ${taskTitle}`}
                              className="min-h-[32px] px-1.5 py-0.5 text-xs rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100"
                            />
                          </label>
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              aria-label={`Move ${taskTitle} 15 minutes earlier`}
                              onClick={() =>
                                onUpdateBlock(block.id, { startMinutes: Math.max(0, block.startMinutes - 15) })
                              }
                              className="min-h-[32px] px-2 py-0.5 text-[11px] rounded border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700"
                            >
                              -15m
                            </button>
                            <button
                              type="button"
                              aria-label={`Move ${taskTitle} 15 minutes later`}
                              onClick={() =>
                                onUpdateBlock(block.id, { startMinutes: Math.min(1439, block.startMinutes + 15) })
                              }
                              className="min-h-[32px] px-2 py-0.5 text-[11px] rounded border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700"
                            >
                              +15m
                            </button>
                          </div>
                          <label className="text-[11px] text-gray-500 dark:text-gray-400 flex items-center gap-1">
                            Duration
                            <select
                              value={block.durationMinutes}
                              onChange={(e) => onUpdateBlock(block.id, { durationMinutes: Number(e.target.value) })}
                              aria-label={`Duration for ${taskTitle}`}
                              className="min-h-[32px] px-1.5 py-0.5 text-xs rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100"
                            >
                              {durationOptions.map((mins) => (
                                <option key={mins} value={mins}>
                                  {mins}m
                                </option>
                              ))}
                            </select>
                          </label>

                          {isOverlap && (
                            <button
                              type="button"
                              onClick={() => {
                                const nextFree = findNextFreeSlot(
                                  blocks,
                                  block.date,
                                  block.durationMinutes,
                                  block.startMinutes,
                                  block.id
                                )
                                if (nextFree === null) {
                                  announce(`No free slot available for ${taskTitle} (${block.durationMinutes}m) on this day`)
                                  return
                                }
                                onUpdateBlock(block.id, { startMinutes: nextFree })
                                announce(`Moved ${taskTitle} to ${formatMinutesOfDay(nextFree)}`)
                                titleRef.current?.focus()
                              }}
                              className="min-h-[32px] px-2.5 py-1 text-xs font-medium rounded border border-amber-400 text-amber-800 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-900/40"
                            >
                              Next free slot
                            </button>
                          )}

                          <div className="ml-auto flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              aria-label={`Move ${taskTitle} to tomorrow`}
                              onClick={() => {
                                const tomorrow = stepCalendarDate(block.date, 1)
                                onUpdateBlock(block.id, { date: tomorrow })
                                announce(`Moved ${taskTitle} to ${format(parseISO(tomorrow), 'EEE, MMM d')}`)
                                titleRef.current?.focus()
                              }}
                              className="min-h-[32px] px-2 py-1 text-xs rounded border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700"
                            >
                              +1d
                            </button>
                            {task && !task.completed && (
                              <button
                                type="button"
                                aria-label={`Focus on ${task.title}`}
                                onClick={() => {
                                  onFocusTask(task.id)
                                  onClose()
                                }}
                                className="min-h-[32px] px-2.5 py-1 text-xs font-medium rounded bg-black dark:bg-white text-white dark:text-black hover:opacity-90"
                              >
                                Focus
                              </button>
                            )}
                            <button
                              type="button"
                              aria-label={`Remove block for ${taskTitle}`}
                              onClick={() => {
                                onDeleteBlock(block.id)
                                announce(`Removed ${taskTitle} from schedule`)
                                titleRef.current?.focus()
                              }}
                              className="min-h-[32px] px-2 py-1 text-xs rounded border border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700"
                            >
                              Remove
                            </button>
                          </div>
                        </div>
                      </li>
                    )
                  })}
                </ul>
              )}
            </div>
          )}

          {/* Unscheduled Tasks Column */}
          <div className={`${viewMode === 'week' ? 'lg:col-span-12' : 'lg:col-span-5'} space-y-2.5 overflow-y-auto`}>
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">
                Unscheduled Tasks ({unscheduledTasks.length})
              </h3>
              <label className="text-[11px] text-gray-500 dark:text-gray-400 flex items-center gap-1">
                Start:
                <input
                  id="new-block-start"
                  type="time"
                  value={newStartTime}
                  onChange={(e) => {
                    if (e.target.value) setNewStartTime(e.target.value)
                  }}
                  aria-label="Default start time for new blocks"
                  className="min-h-[32px] px-1.5 py-0.5 text-xs rounded border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100"
                />
              </label>
            </div>
            {unscheduledTasks.length === 0 ? (
              <p className="text-xs text-gray-500 dark:text-gray-400 py-4">
                All suggested tasks are scheduled for {viewMode === 'week' ? 'this week' : 'this date'}.
              </p>
            ) : (
              <ul className={`space-y-1.5 ${viewMode === 'week' ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 space-y-0' : ''}`}>
                {unscheduledTasks.map((task) => {
                  const est = estimates[task.id]
                  const initialDuration =
                    typeof est === 'number' && est > 0 ? Math.min(480, Math.max(5, est)) : 30
                  return (
                    <li
                      key={task.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-gray-200 dark:border-gray-800 p-2.5 bg-white dark:bg-gray-900"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-medium text-gray-900 dark:text-gray-100 truncate">
                          {task.title}
                        </div>
                        <div className="text-[11px] text-gray-500 dark:text-gray-400">
                          {task.priority ?? 'normal'}
                          {typeof est === 'number' && est > 0 ? ` • est ${est}m` : ' • 30m default'}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const startMins = parseTimeToMinutes(newStartTime) ?? 9 * 60
                          onCreateBlock({
                            taskId: task.id,
                            date: selectedDate,
                            startMinutes: startMins,
                            durationMinutes: initialDuration,
                          })
                          announce(`Scheduled ${task.title} at ${formatMinutesOfDay(startMins)}`)
                          titleRef.current?.focus()
                        }}
                        aria-label={`Schedule ${task.title}`}
                        className="shrink-0 min-h-[34px] px-3 py-1 text-xs font-medium rounded-lg bg-gray-900 dark:bg-gray-100 text-white dark:text-gray-900 hover:opacity-90"
                      >
                        Schedule
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
