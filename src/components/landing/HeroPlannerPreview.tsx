import { useMemo, useState } from 'react'
import {
  addDays,
  addMonths,
  addWeeks,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  getISOWeek,
  isSameDay,
  isSameMonth,
  startOfMonth,
  startOfWeek,
  subDays,
  subMonths,
  subWeeks,
} from 'date-fns'

import { DemoTask, getDemoTasksForDate } from './heroDemoData'

type ViewMode = 'day' | 'week' | 'month'

const DEMO_TODAY_STR = '2026-10-22'
const INITIAL_SELECTED_DATE = new Date(2026, 9, 22) // Oct 22, 2026

export default function HeroPlannerPreview() {
  const [viewMode, setViewMode] = useState<ViewMode>('week')
  const [selectedDate, setSelectedDate] = useState<Date>(INITIAL_SELECTED_DATE)
  const [doneOverrides, setDoneOverrides] = useState<Record<string, boolean>>({})

  const selectedDateStr = format(selectedDate, 'yyyy-MM-dd')

  const getTasksForDate = (dateStr: string): DemoTask[] =>
    getDemoTasksForDate(dateStr).map((t) =>
      t.id in doneOverrides ? { ...t, done: doneOverrides[t.id] } : t
    )

  const weekStart = useMemo(() => startOfWeek(selectedDate, { weekStartsOn: 1 }), [selectedDate])
  const weekEnd = useMemo(() => endOfWeek(selectedDate, { weekStartsOn: 1 }), [selectedDate])
  const weekDays = useMemo(() => eachDayOfInterval({ start: weekStart, end: weekEnd }), [weekStart, weekEnd])

  const monthDays = useMemo(() => {
    const mStart = startOfWeek(startOfMonth(selectedDate), { weekStartsOn: 1 })
    const mEnd = endOfWeek(endOfMonth(selectedDate), { weekStartsOn: 1 })
    return eachDayOfInterval({ start: mStart, end: mEnd })
  }, [selectedDate])

  const selectedTasks = getTasksForDate(selectedDateStr)
  const selectedDoneCount = selectedTasks.filter((t) => t.done).length

  const scopeStats = useMemo(() => {
    const daysInScope =
      viewMode === 'day' ? [selectedDate] : viewMode === 'week' ? weekDays : monthDays
    const scopeTasks = daysInScope.flatMap((d) =>
      getDemoTasksForDate(format(d, 'yyyy-MM-dd')).map((t) =>
        t.id in doneOverrides ? { ...t, done: doneOverrides[t.id] } : t
      )
    )
    const total = scopeTasks.length
    const done = scopeTasks.filter((t) => t.done).length
    const pct = total > 0 ? Math.round((done / total) * 100) : 0
    return { total, done, pct }
  }, [viewMode, selectedDate, weekDays, monthDays, doneOverrides])

  const headerTitle = useMemo(() => {
    if (viewMode === 'day') return format(selectedDate, 'EEE, MMM d, yyyy')
    if (viewMode === 'month') return format(selectedDate, 'MMMM yyyy')
    if (isSameMonth(weekStart, weekEnd)) {
      return `${format(weekStart, 'MMM d')} – ${format(weekEnd, 'MMM d, yyyy')}`
    }
    return `${format(weekStart, 'MMM d')} – ${format(weekEnd, 'MMM d, yyyy')}`
  }, [viewMode, selectedDate, weekStart, weekEnd])

  const handlePrev = () => {
    if (viewMode === 'day') setSelectedDate((d) => subDays(d, 1))
    else if (viewMode === 'week') setSelectedDate((d) => subWeeks(d, 1))
    else setSelectedDate((d) => subMonths(d, 1))
  }

  const handleNext = () => {
    if (viewMode === 'day') setSelectedDate((d) => addDays(d, 1))
    else if (viewMode === 'week') setSelectedDate((d) => addWeeks(d, 1))
    else setSelectedDate((d) => addMonths(d, 1))
  }

  const toggleTask = (id: string, currentDone: boolean) => {
    setDoneOverrides((prev) => ({ ...prev, [id]: !currentDone }))
  }

  return (
    <div className="bg-landing-card border border-landing-border-default rounded-landing-window shadow-landing-elevated overflow-hidden">
      {/* Planner Window Header */}
      <div className="px-3 sm:px-4 py-3 border-b border-landing-border-subtle bg-landing-inset/50 flex flex-col sm:flex-row sm:flex-wrap xl:flex-nowrap sm:items-center sm:justify-between gap-2.5 sm:gap-2">
        <div className="flex items-center justify-between sm:justify-start gap-1.5 min-w-0">
          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={handlePrev}
              aria-label={`Previous ${viewMode}`}
              className="min-w-[36px] min-h-[36px] sm:min-w-0 sm:min-h-0 p-1.5 sm:p-1 inline-flex items-center justify-center rounded hover:bg-landing-inset text-landing-text-secondary hover:text-landing-text-primary transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white"
            >
              <span className="material-symbols-outlined text-base leading-none" aria-hidden="true">
                chevron_left
              </span>
            </button>
            <button
              type="button"
              onClick={handleNext}
              aria-label={`Next ${viewMode}`}
              className="min-w-[36px] min-h-[36px] sm:min-w-0 sm:min-h-0 p-1.5 sm:p-1 inline-flex items-center justify-center rounded hover:bg-landing-inset text-landing-text-secondary hover:text-landing-text-primary transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white"
            >
              <span className="material-symbols-outlined text-base leading-none" aria-hidden="true">
                chevron_right
              </span>
            </button>
          </div>
          <span className="text-xs sm:text-sm font-semibold text-landing-text-primary font-landing-sans whitespace-nowrap truncate">
            {headerTitle}
          </span>
          <span className="text-[11px] font-landing-mono px-1.5 py-0.5 rounded bg-landing-card border border-landing-border-subtle text-landing-text-secondary whitespace-nowrap shrink-0">
            Week {getISOWeek(selectedDate)}
          </span>
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-2 min-w-0">
          <div className="flex items-center gap-1.5 text-[11px] text-landing-text-secondary font-landing-mono whitespace-nowrap">
            <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" aria-hidden="true" />
            <span>
              {scopeStats.done}/{scopeStats.total} <span className="hidden sm:inline">completed </span>· {scopeStats.pct}%
            </span>
          </div>
          <div
            role="group"
            aria-label="Calendar view mode"
            className="flex items-center gap-0.5 p-0.5 rounded-md bg-landing-inset border border-landing-border-subtle text-xs font-medium shrink-0"
          >
            {(['day', 'week', 'month'] as const).map((mode) => {
              const active = viewMode === mode
              return (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setViewMode(mode)}
                  aria-pressed={active}
                  className={`px-2.5 py-1 sm:px-2 sm:py-0.5 rounded capitalize transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white ${
                    active
                      ? 'bg-landing-card text-landing-text-primary shadow-sm'
                      : 'text-landing-text-tertiary hover:text-landing-text-primary'
                  }`}
                >
                  {mode}
                </button>
              )
            })}
          </div>
        </div>
      </div>

      {/* Week View Strip */}
      {viewMode === 'week' && (
        <div className="grid grid-cols-7 divide-x divide-landing-border-subtle border-b border-landing-border-subtle bg-landing-card">
          {weekDays.map((d) => {
            const dStr = format(d, 'yyyy-MM-dd')
            const isSelected = isSameDay(d, selectedDate)
            const isToday = dStr === DEMO_TODAY_STR
            return (
              <button
                key={dStr}
                type="button"
                onClick={() => setSelectedDate(d)}
                aria-pressed={isSelected}
                aria-label={format(d, 'EEEE, MMMM d, yyyy')}
                className={`py-3 px-1 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-black dark:focus-visible:ring-white ${
                  isSelected ? 'bg-landing-inset/70' : 'hover:bg-landing-inset/40'
                }`}
              >
                <div className="text-[11px] font-landing-mono text-landing-text-tertiary uppercase">
                  {format(d, 'EEE')}
                </div>
                <div
                  className={`mt-1.5 mx-auto w-7 h-7 rounded-full flex items-center justify-center text-sm font-semibold ${
                    isSelected
                      ? 'bg-black text-white dark:bg-white dark:text-black'
                      : isToday
                        ? 'ring-1 ring-black dark:ring-white text-landing-text-primary'
                        : 'text-landing-text-primary'
                  }`}
                >
                  {format(d, 'd')}
                </div>
              </button>
            )
          })}
        </div>
      )}

      {/* Month View Grid */}
      {viewMode === 'month' && (
        <div className="border-b border-landing-border-subtle bg-landing-card p-3">
          <div className="grid grid-cols-7 mb-1.5">
            {['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'].map((wd) => (
              <div key={wd} className="text-center text-[10px] font-landing-mono text-landing-text-tertiary py-1">
                {wd}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {monthDays.map((d) => {
              const dStr = format(d, 'yyyy-MM-dd')
              const inMonth = isSameMonth(d, selectedDate)
              const isSelected = isSameDay(d, selectedDate)
              const isToday = dStr === DEMO_TODAY_STR
              const hasTasks = getDemoTasksForDate(dStr).length > 0
              return (
                <button
                  key={dStr}
                  type="button"
                  onClick={() => setSelectedDate(d)}
                  aria-pressed={isSelected}
                  aria-label={format(d, 'EEEE, MMMM d, yyyy')}
                  className={`h-8 rounded-md flex flex-col items-center justify-center text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white ${
                    isSelected
                      ? 'bg-black text-white dark:bg-white dark:text-black font-semibold'
                      : isToday
                        ? 'ring-1 ring-black dark:ring-white text-landing-text-primary font-semibold'
                        : inMonth
                          ? 'text-landing-text-primary hover:bg-landing-inset'
                          : 'text-landing-text-tertiary/60 hover:bg-landing-inset/50'
                  }`}
                >
                  <span>{format(d, 'd')}</span>
                  {hasTasks && (
                    <span
                      className={`w-1 h-1 rounded-full mt-0.5 ${
                        isSelected ? 'bg-white dark:bg-black' : 'bg-landing-text-tertiary'
                      }`}
                      aria-hidden="true"
                    />
                  )}
                </button>
              )
            })}
          </div>
        </div>
      )}

      {/* Selected Day Task List */}
      <div className="p-5 space-y-3 bg-landing-canvas/40">
        <div className="flex items-center justify-between text-xs font-landing-mono text-landing-text-tertiary pb-1">
          <span className="font-semibold text-landing-text-primary uppercase">
            {format(selectedDate, 'EEE d')}
            {selectedDateStr === DEMO_TODAY_STR ? ' · TODAY' : ''}
          </span>
          <span>
            {selectedDoneCount}/{selectedTasks.length} completed
          </span>
        </div>

        {selectedTasks.length === 0 ? (
          <div className="px-4 py-6 rounded-lg bg-landing-card border border-landing-border-subtle text-center text-xs text-landing-text-tertiary">
            No tasks scheduled for {format(selectedDate, 'MMM d')}.
          </div>
        ) : (
          selectedTasks.map((t) => (
            <div
              key={t.id}
              className="flex items-center justify-between gap-3 px-4 py-3 rounded-lg bg-landing-card border border-landing-border-subtle"
            >
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={t.done}
                  aria-label={`Mark "${t.title}" as ${t.done ? 'incomplete' : 'complete'}`}
                  onClick={(e) => {
                    e.stopPropagation()
                    toggleTask(t.id, t.done)
                  }}
                  className={`w-5 h-5 rounded flex items-center justify-center border flex-shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white ${
                    t.done
                      ? 'bg-black border-black text-white dark:bg-white dark:border-white dark:text-black'
                      : 'border-landing-border-strong hover:border-black dark:hover:border-white'
                  }`}
                >
                  {t.done && (
                    <span className="material-symbols-outlined text-[14px] font-bold" aria-hidden="true">
                      check
                    </span>
                  )}
                </button>
                <span
                  className={`text-sm lg:text-[15px] truncate ${
                    t.done ? 'line-through text-landing-text-tertiary' : 'font-medium text-landing-text-primary'
                  }`}
                >
                  {t.title}
                </span>
              </div>
              <div className="flex items-center gap-2 flex-shrink-0">
                {t.subtasks && (
                  <span className="text-[11px] font-landing-mono px-2 py-0.5 rounded bg-landing-inset text-landing-text-secondary">
                    {t.subtasks}
                  </span>
                )}
                <span className="text-[11px] font-medium px-2.5 py-0.5 rounded bg-landing-inset text-landing-text-secondary">
                  {t.tag}
                </span>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  )
}
