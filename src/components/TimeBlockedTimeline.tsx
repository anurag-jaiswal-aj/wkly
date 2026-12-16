import { useRef, useState } from 'react'
import { addDays, format, parseISO } from 'date-fns'
import { useModalFocusTrap } from '@/hooks/useModalFocusTrap'
import { Task } from '@/types'
import { FocusSessionRecord } from '@/utils/focusTimer'
import { TaskEstimateMap } from '@/utils/timeBudget'
import {
  computeScheduleExecutionSummary,
  computeWeeklyScheduleSummary,
  detectTimeBlockConflicts,
  formatMinutesOfDay,
  getWeekDayStrings,
  TimeBlock,
} from '@/utils/timeBlocks'

const DURATION_OPTIONS = [15, 30, 45, 60, 90, 120, 180]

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
  onFocusTask: (taskId: string) => void
  onClose: () => void
}

function parseTimeToMinutes(timeStr: string): number {
  const [hh, mm] = timeStr.split(':').map(Number)
  if (!Number.isFinite(hh) || !Number.isFinite(mm)) return 9 * 60
  return Math.max(0, Math.min(1439, hh * 60 + mm))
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
  onFocusTask,
  onClose,
}: TimeBlockedTimelineProps) {
  const dialogRef = useRef<HTMLDivElement>(null)
  const closeBtnRef = useRef<HTMLButtonElement>(null)
  useModalFocusTrap(true, dialogRef, onClose, closeBtnRef)

  const [viewMode, setViewMode] = useState<'day' | 'week'>('day')
  const [selectedDate, setSelectedDate] = useState(defaultDate)
  const [newStartTime, setNewStartTime] = useState('09:00')

  const weekDays = getWeekDayStrings(selectedDate, 1)
  const weekRangeLabel = `${format(parseISO(weekDays[0]), 'MMM d')} – ${format(parseISO(weekDays[6]), 'MMM d, yyyy')}`

  const tasksById = new Map(tasks.map((t) => [t.id, t]))
  const blocksForDate = blocks
    .filter((b) => b.date === selectedDate)
    .sort((a, b) => a.startMinutes - b.startMinutes)

  const weeklySummary = computeWeeklyScheduleSummary(
    weekDays,
    blocks,
    tasksById,
    unscheduledCandidates,
    focusHistory,
    estimates,
    capacityMinutes
  )

  const scheduledTaskIds = new Set(
    viewMode === 'week'
      ? weeklySummary.days.flatMap((d) => d.blocks.map((b) => b.taskId))
      : blocksForDate.map((b) => b.taskId)
  )
  const unscheduledTasks = unscheduledCandidates.filter(
    (t) => !t.completed && !scheduledTaskIds.has(t.id)
  )

  const conflicts = detectTimeBlockConflicts(blocksForDate, tasksById, capacityMinutes)
  const summary = computeScheduleExecutionSummary(
    blocksForDate,
    tasksById,
    unscheduledTasks,
    focusHistory,
    estimates,
    selectedDate
  )

  const now = new Date()
  const currentTimeLabel = formatMinutesOfDay(now.getHours() * 60 + now.getMinutes())

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="time-blocked-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto"
    >
      <div
        className={`w-full ${
          viewMode === 'week' ? 'max-w-6xl' : 'max-w-4xl'
        } bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-xl shadow-xl overflow-hidden flex flex-col max-h-[90vh]`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-gray-200 dark:border-gray-800">
          <div>
            <h2 id="time-blocked-title" className="text-base font-semibold text-gray-900 dark:text-white">
              {viewMode === 'week' ? 'Weekly Time-Blocked Schedule' : 'Daily Time-Blocked Schedule'}
            </h2>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              Time blocks are saved locally in this browser for your account. Now: {currentTimeLabel}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div role="group" aria-label="Schedule view" className="inline-flex rounded-lg border border-gray-300 dark:border-gray-700 overflow-hidden text-xs">
              <button
                type="button"
                aria-pressed={viewMode === 'day'}
                onClick={() => setViewMode('day')}
                className={`px-2.5 py-1 font-medium ${
                  viewMode === 'day'
                    ? 'bg-black text-white dark:bg-white dark:text-black'
                    : 'bg-white text-gray-700 dark:bg-gray-900 dark:text-gray-300'
                }`}
              >
                Day
              </button>
              <button
                type="button"
                aria-pressed={viewMode === 'week'}
                onClick={() => setViewMode('week')}
                className={`px-2.5 py-1 font-medium ${
                  viewMode === 'week'
                    ? 'bg-black text-white dark:bg-white dark:text-black'
                    : 'bg-white text-gray-700 dark:bg-gray-900 dark:text-gray-300'
                }`}
              >
                Week
              </button>
            </div>

            {viewMode === 'week' ? (
              <div role="group" aria-label="Week navigation" className="flex items-center gap-1 text-xs">
                <button
                  type="button"
                  aria-label="Previous week"
                  onClick={() => setSelectedDate(format(addDays(parseISO(selectedDate), -7), 'yyyy-MM-dd'))}
                  className="px-2 py-1 rounded border border-gray-300 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-800"
                >
                  Prev
                </button>
                <button
                  type="button"
                  aria-label="Jump to current week"
                  onClick={() => setSelectedDate(defaultDate)}
                  className="px-2 py-1 rounded border border-gray-300 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-800"
                >
                  Today
                </button>
                <button
                  type="button"
                  aria-label="Next week"
                  onClick={() => setSelectedDate(format(addDays(parseISO(selectedDate), 7), 'yyyy-MM-dd'))}
                  className="px-2 py-1 rounded border border-gray-300 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-800"
                >
                  Next
                </button>
                <span aria-live="polite" className="ml-1 font-medium text-gray-700 dark:text-gray-300 tabular-nums">
                  {weekRangeLabel}
                </span>
              </div>
            ) : (
              <>
                <label htmlFor="timeline-date" className="sr-only">
                  Schedule date
                </label>
                <input
                  id="timeline-date"
                  type="date"
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  className="rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 px-2.5 py-1 text-xs text-gray-900 dark:text-white"
                />
              </>
            )}
            <button
              ref={closeBtnRef}
              type="button"
              onClick={onClose}
              aria-label="Close time-blocked schedule"
              className="p-1.5 rounded-lg text-gray-500 hover:text-black dark:hover:text-white hover:bg-gray-100 dark:hover:bg-gray-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white"
            >
              <span className="material-symbols-outlined text-lg" aria-hidden="true">
                close
              </span>
            </button>
          </div>
        </div>

        {/* Planned vs Actual Summary */}
        <div className="px-5 py-2.5 border-b border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900/50 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs tabular-nums">
          <span className="text-gray-700 dark:text-gray-300">
            Scheduled: <strong>{viewMode === 'week' ? weeklySummary.totalScheduledMinutes : summary.totalScheduledMinutes}m</strong>
          </span>
          <span className="text-gray-700 dark:text-gray-300">
            Completed: <strong>{viewMode === 'week' ? weeklySummary.completedScheduledMinutes : summary.completedScheduledMinutes}m</strong>
          </span>
          <span className="text-gray-700 dark:text-gray-300">
            Actual focus: <strong>{viewMode === 'week' ? weeklySummary.actualFocusMinutes : summary.actualFocusMinutes}m</strong>
          </span>
          <span className="text-gray-500 dark:text-gray-400">
            Unscheduled est: {viewMode === 'week' ? weeklySummary.unscheduledEstimatedMinutes : summary.unscheduledEstimatedMinutes}m
          </span>
          {viewMode === 'week' && weeklySummary.totalCapacityMinutes !== null && (
            <span className="text-gray-600 dark:text-gray-400">
              Capacity: {weeklySummary.totalCapacityMinutes}m · Overloaded days: {weeklySummary.overloadedDaysCount} · Underutilized: {weeklySummary.underutilizedDaysCount}
            </span>
          )}
          {viewMode === 'day' && conflicts.overCapacity && capacityMinutes !== null && (
            <span
              role="status"
              className="px-2 py-0.5 rounded bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300 font-medium"
            >
              Over capacity ({summary.totalScheduledMinutes}m / {capacityMinutes}m)
            </span>
          )}
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-gray-200 dark:divide-gray-800">
          {/* Left: Scheduled Timeline */}
          <div className="lg:col-span-7 p-4 space-y-2 overflow-y-auto">
            {viewMode === 'week' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-7 gap-2">
                {weeklySummary.days.map((day) => (
                  <section
                    key={day.date}
                    aria-label={`Schedule for ${day.date}`}
                    className="rounded-lg border border-gray-200 dark:border-gray-800 p-2 bg-gray-50/50 dark:bg-gray-900/30 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-1 text-[11px]">
                      <span className="font-semibold text-gray-900 dark:text-gray-100">
                        {format(parseISO(day.date), 'EEE d')}
                      </span>
                      <span className="text-gray-500 dark:text-gray-400 tabular-nums">
                        {day.scheduledMinutes}m
                      </span>
                    </div>
                    {day.conflicts.overCapacity && (
                      <div className="text-[10px] px-1.5 py-0.5 rounded bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300 font-medium">
                        Overload
                      </div>
                    )}
                    {day.blocks.length === 0 ? (
                      <p className="text-[10px] text-gray-400 py-2">No blocks</p>
                    ) : (
                      <ul className="space-y-1.5">
                        {day.blocks.map((block) => {
                          const task = tasksById.get(block.taskId)
                          const hasOverlap = day.conflicts.overlappingBlockIds.has(block.id)
                          return (
                            <li
                              key={block.id}
                              className={`rounded border p-1.5 text-[11px] space-y-1 bg-white dark:bg-gray-900 ${
                                hasOverlap ? 'border-amber-400 dark:border-amber-600' : 'border-gray-200 dark:border-gray-800'
                              }`}
                            >
                              <div className="font-medium text-gray-900 dark:text-gray-100 truncate">
                                {task ? task.title : 'Deleted task'}
                              </div>
                              <div className="text-[10px] text-gray-500 dark:text-gray-400 tabular-nums">
                                {formatMinutesOfDay(block.startMinutes)} ({block.durationMinutes}m)
                              </div>
                              <select
                                aria-label={`Move ${task?.title ?? 'block'} to day`}
                                value={block.date}
                                onChange={(e) => onUpdateBlock(block.id, { date: e.target.value })}
                                className="w-full rounded border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-950 px-1 py-0.5 text-[10px]"
                              >
                                {weekDays.map((d) => (
                                  <option key={d} value={d}>
                                    {format(parseISO(d), 'EEE M/d')}
                                  </option>
                                ))}
                              </select>
                              <div className="flex items-center gap-1">
                                {task && !task.completed && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onFocusTask(task.id)
                                      onClose()
                                    }}
                                    className="px-1.5 py-0.5 rounded bg-black dark:bg-white text-white dark:text-black text-[10px]"
                                  >
                                    Focus
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => onDeleteBlock(block.id)}
                                  aria-label={`Remove ${task?.title ?? 'block'}`}
                                  className="px-1.5 py-0.5 rounded border border-gray-300 dark:border-gray-700 text-[10px]"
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
                ))}
              </div>
            ) : (
              <>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">
              Scheduled Blocks ({blocksForDate.length})
            </h3>
            {blocksForDate.length === 0 ? (
              <p className="text-xs text-gray-500 dark:text-gray-400 py-8 text-center">
                No time blocks scheduled for {selectedDate}. Schedule a task from the right panel.
              </p>
            ) : (
              <ul className="space-y-2">
                {blocksForDate.map((block) => {
                  const task = tasksById.get(block.taskId)
                  const hasOverlap = conflicts.overlappingBlockIds.has(block.id)
                  const isPast = conflicts.pastBlockIds.has(block.id)
                  const isDeleted = conflicts.deletedTaskBlockIds.has(block.id)
                  const isCompleted = conflicts.completedTaskBlockIds.has(block.id)
                  const endStr = formatMinutesOfDay(block.startMinutes + block.durationMinutes)

                  return (
                    <li
                      key={block.id}
                      className={`rounded-lg border p-3 text-xs space-y-2 ${
                        hasOverlap
                          ? 'border-amber-400 dark:border-amber-600 bg-amber-50/50 dark:bg-amber-950/20'
                          : 'border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-medium text-gray-900 dark:text-gray-100 truncate">
                            {task ? task.title : 'Deleted task'}
                          </div>
                          <div className="text-[11px] text-gray-500 dark:text-gray-400 tabular-nums">
                            {formatMinutesOfDay(block.startMinutes)} – {endStr} ({block.durationMinutes}m)
                            {task?.priority ? ` · ${task.priority}` : ''}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1">
                          {hasOverlap && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300 text-[10px] font-medium">
                              Overlap
                            </span>
                          )}
                          {isCompleted && (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300 text-[10px] font-medium">
                              Completed
                            </span>
                          )}
                          {isDeleted && (
                            <span className="px-1.5 py-0.5 rounded bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300 text-[10px] font-medium">
                              Deleted task
                            </span>
                          )}
                          {isPast && !isCompleted && (
                            <span className="px-1.5 py-0.5 rounded bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400 text-[10px]">
                              Past
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <input
                          type="time"
                          aria-label={`Start time for ${task?.title ?? 'block'}`}
                          value={formatMinutesOfDay(block.startMinutes)}
                          onChange={(e) =>
                            onUpdateBlock(block.id, {
                              startMinutes: parseTimeToMinutes(e.target.value),
                            })
                          }
                          className="rounded border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-950 px-2 py-0.5 text-[11px]"
                        />
                        <select
                          aria-label={`Duration for ${task?.title ?? 'block'}`}
                          value={block.durationMinutes}
                          onChange={(e) =>
                            onUpdateBlock(block.id, {
                              durationMinutes: Number(e.target.value),
                            })
                          }
                          className="rounded border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-950 px-2 py-0.5 text-[11px]"
                        >
                          {DURATION_OPTIONS.map((m) => (
                            <option key={m} value={m}>
                              {m}m
                            </option>
                          ))}
                        </select>
                        {task && !task.completed && (
                          <button
                            type="button"
                            onClick={() => {
                              onFocusTask(task.id)
                              onClose()
                            }}
                            className="px-2 py-0.5 rounded bg-black dark:bg-white text-white dark:text-black font-medium hover:opacity-90"
                          >
                            Focus
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onDeleteBlock(block.id)}
                          aria-label={`Remove block for ${task?.title ?? 'task'}`}
                          className="px-2 py-0.5 rounded border border-gray-300 dark:border-gray-700 text-gray-600 dark:text-gray-400 hover:text-red-600"
                        >
                          Remove
                        </button>
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
              </>
            )}
          </div>

          {/* Right: Unscheduled Tasks */}
          <div className="lg:col-span-5 p-4 space-y-3 overflow-y-auto">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">
                Unscheduled Tasks ({unscheduledTasks.length})
              </h3>
              <div className="flex items-center gap-1.5 text-xs">
                <label htmlFor="new-block-start" className="text-gray-500 dark:text-gray-400">
                  Start:
                </label>
                <input
                  id="new-block-start"
                  type="time"
                  value={newStartTime}
                  onChange={(e) => setNewStartTime(e.target.value)}
                  className="rounded border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 px-2 py-0.5 text-[11px]"
                />
              </div>
            </div>

            {unscheduledTasks.length === 0 ? (
              <p className="text-xs text-gray-500 dark:text-gray-400 py-6 text-center">
                All eligible tasks are scheduled.
              </p>
            ) : (
              <ul className="space-y-1.5">
                {unscheduledTasks.map((task) => {
                  const est = estimates[task.id]
                  const initialDuration = typeof est === 'number' && est > 0 ? Math.min(480, Math.max(5, est)) : 30
                  return (
                    <li
                      key={task.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-gray-200 dark:border-gray-800 px-3 py-2 text-xs bg-white dark:bg-gray-900"
                    >
                      <div className="min-w-0">
                        <div className="font-medium text-gray-900 dark:text-gray-100 truncate">
                          {task.title}
                        </div>
                        <div className="text-[11px] text-gray-500 dark:text-gray-400 tabular-nums">
                          {initialDuration}m{task.priority ? ` · ${task.priority}` : ''}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          onCreateBlock({
                            taskId: task.id,
                            date: selectedDate,
                            startMinutes: parseTimeToMinutes(newStartTime),
                            durationMinutes: initialDuration,
                          })
                        }
                        aria-label={`Schedule ${task.title}`}
                        className="px-2.5 py-1 rounded border border-gray-300 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-800 font-medium flex-shrink-0"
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
