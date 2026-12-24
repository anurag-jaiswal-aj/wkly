import { useMemo, useState } from 'react'
import { format, parseISO } from 'date-fns'
import {
  buildCalendarDaySummaries,
  buildCalendarEvents,
  DEFAULT_CALENDAR_FILTERS,
  formatMinutesClock,
  getCalendarDateRange,
  stepCalendarPeriod,
  validateCalendarTimeBlockPlacement,
  type CalendarEvent,
  type CalendarEventType,
  type CalendarFilters,
  type CalendarViewMode,
  type UnifiedCalendarInput,
} from '@/utils/unifiedCalendar'
import { getDayScheduleForDate } from '@/utils/workPreferences'
import { findNextFreeSlot, type TimeBlock } from '@/utils/timeBlocks'
import { Button, Card } from './ui'

interface UnifiedCalendarViewProps {
  input: UnifiedCalendarInput
  onNavigateRoute: (route: string) => void
  onFocusTask: (taskId: string) => void
  onToggleTask: (taskId: string, completed: boolean) => void
  onRescheduleTask?: (taskId: string, newDate: string) => void
  onCreateTimeBlock?: (taskId: string, date: string, startMinutes: number, durationMinutes: number) => void
  onUpdateTimeBlock?: (blockId: string, patch: Partial<Pick<TimeBlock, 'date' | 'startMinutes' | 'durationMinutes'>>) => void
  onDeleteTimeBlock: (blockId: string) => void
  onOpenTimeline: () => void
}

const EVENT_TYPE_BADGES: Record<CalendarEventType, string> = {
  time_block: 'BLK',
  task: 'TASK',
  habit: 'HAB',
  routine: 'RTN',
  milestone: 'MS',
}

const FILTER_TOGGLES: { key: keyof Omit<CalendarFilters, 'projectId'>; label: string }[] = [
  { key: 'timeBlocks', label: 'Blocks' },
  { key: 'tasks', label: 'Tasks' },
  { key: 'habits', label: 'Habits' },
  { key: 'routines', label: 'Routines' },
  { key: 'milestones', label: 'Milestones' },
  { key: 'completed', label: 'Completed' },
  { key: 'overdue', label: 'Overdue' },
]

const WEEKDAY_HEADERS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

export default function UnifiedCalendarView({
  input,
  onNavigateRoute,
  onFocusTask,
  onToggleTask,
  onRescheduleTask,
  onCreateTimeBlock,
  onUpdateTimeBlock,
  onDeleteTimeBlock,
  onOpenTimeline,
}: UnifiedCalendarViewProps) {
  const [view, setView] = useState<CalendarViewMode>('week')
  const [anchorDate, setAnchorDate] = useState<string>(input.todayStr)
  const [selectedDate, setSelectedDate] = useState<string>(input.todayStr)
  const [filters, setFilters] = useState<CalendarFilters>(DEFAULT_CALENDAR_FILTERS)
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null)
  const [scheduleError, setScheduleError] = useState<string | null>(null)
  const [editDate, setEditDate] = useState('')
  const [editStartTime, setEditStartTime] = useState('09:00')
  const [editDuration, setEditDuration] = useState('30')
  const [editError, setEditError] = useState<string | null>(null)

  const range = useMemo(() => getCalendarDateRange(anchorDate, view), [anchorDate, view])

  const events = useMemo(
    () => buildCalendarEvents(input, range.dates, filters),
    [input, range.dates, filters]
  )

  const summaries = useMemo(
    () => buildCalendarDaySummaries(input, range.dates, events),
    [input, range.dates, events]
  )

  const eventsByDate = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>()
    for (const ev of events) {
      const list = map.get(ev.date) ?? []
      list.push(ev)
      map.set(ev.date, list)
    }
    return map
  }, [events])

  const selectedEvent = useMemo(
    () => events.find((e) => e.id === selectedEventId) ?? null,
    [events, selectedEventId]
  )

  const periodLabel = useMemo(() => {
    const d = parseISO(`${anchorDate}T00:00:00`)
    if (view === 'day') return format(d, 'EEEE, MMM d, yyyy')
    if (view === 'month') return format(d, 'MMMM yyyy')
    const s = parseISO(`${range.startDateStr}T00:00:00`)
    const e = parseISO(`${range.endDateStr}T00:00:00`)
    return `${format(s, 'MMM d')} – ${format(e, 'MMM d, yyyy')}`
  }, [anchorDate, view, range.startDateStr, range.endDateStr])

  const daySchedule = input.workPreferences
    ? getDayScheduleForDate(input.workPreferences, selectedDate)
    : null

  const selectedDayEvents = eventsByDate.get(selectedDate) ?? []
  const selectedDaySummary = summaries.get(selectedDate)

  const toggleFilter = (key: keyof Omit<CalendarFilters, 'projectId'>) => {
    setFilters((prev) => ({ ...prev, [key]: !prev[key] }))
  }

  const selectEvent = (ev: CalendarEvent) => {
    setSelectedEventId(ev.id)
    setEditError(null)
    setEditDate(ev.date)
    setEditStartTime(formatMinutesClock(ev.startMinutes ?? 9 * 60))
    setEditDuration(String(ev.durationMinutes ?? 30))
  }

  const handleSaveTimeBlockEdit = (blockId: string) => {
    if (!onUpdateTimeBlock) return
    const [hh, mm] = editStartTime.split(':').map(Number)
    const startMinutes = Number.isFinite(hh) && Number.isFinite(mm) ? hh * 60 + mm : -1
    const durationMinutes = Number(editDuration)
    const check = validateCalendarTimeBlockPlacement({
      date: editDate,
      startMinutes,
      durationMinutes,
      existingBlocks: input.timeBlocks,
      excludeBlockId: blockId,
      workPreferences: input.workPreferences,
    })
    if (!check.ok) {
      setEditError(check.reason)
      return
    }
    setEditError(null)
    onUpdateTimeBlock(blockId, { date: editDate, startMinutes, durationMinutes })
    setSelectedDate(editDate)
  }

  return (
    <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-6 lg:px-8">
      <div className="max-w-5xl mx-auto space-y-4">
        {/* Header & Navigation */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-landing-text-primary">
              Calendar
            </h1>
            <p className="text-xs text-landing-text-secondary mt-0.5">
              Unified view of tasks, time blocks, habits, routines, and milestones.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="sm" onClick={onOpenTimeline}>
              Time-Block Schedule
            </Button>
          </div>
        </div>

        {/* Controls Bar */}
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center rounded-landing-control border border-landing-border-subtle bg-landing-card overflow-hidden">
              <button
                type="button"
                aria-label="Previous period"
                onClick={() => {
                  const next = stepCalendarPeriod(anchorDate, view, -1)
                  setAnchorDate(next)
                  setSelectedDate(next)
                }}
                className="px-2.5 py-1.5 text-xs hover:bg-landing-inset transition-colors"
              >
                ←
              </button>
              <span className="px-3 py-1.5 text-xs font-medium font-landing-mono text-landing-text-primary whitespace-nowrap">
                {periodLabel}
              </span>
              <button
                type="button"
                aria-label="Next period"
                onClick={() => {
                  const next = stepCalendarPeriod(anchorDate, view, 1)
                  setAnchorDate(next)
                  setSelectedDate(next)
                }}
                className="px-2.5 py-1.5 text-xs hover:bg-landing-inset transition-colors"
              >
                →
              </button>
            </div>
            <Button
              variant="outline"
              size="xs"
              onClick={() => {
                setAnchorDate(input.todayStr)
                setSelectedDate(input.todayStr)
              }}
            >
              Today
            </Button>
          </div>

          <div role="tablist" aria-label="Calendar view mode" className="inline-flex rounded-landing-control border border-landing-border-subtle bg-landing-inset p-0.5 self-start md:self-auto">
            {(['day', 'week', 'month'] as CalendarViewMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                role="tab"
                aria-selected={view === mode}
                onClick={() => setView(mode)}
                className={`px-3 py-1 rounded text-xs font-medium capitalize transition-colors ${
                  view === mode
                    ? 'bg-black text-white dark:bg-white dark:text-black'
                    : 'text-landing-text-secondary hover:text-landing-text-primary'
                }`}
              >
                {mode}
              </button>
            ))}
          </div>
        </div>

        {/* Filter Pills */}
        <div className="flex flex-wrap items-center gap-1.5">
          {FILTER_TOGGLES.map((item) => {
            const active = filters[item.key]
            return (
              <button
                key={item.key}
                type="button"
                aria-pressed={active}
                onClick={() => toggleFilter(item.key)}
                className={`px-2.5 py-1 rounded-full text-[11px] font-medium border transition-colors ${
                  active
                    ? 'bg-black text-white border-black dark:bg-white dark:text-black dark:border-white'
                    : 'border-landing-border-subtle text-landing-text-secondary hover:text-landing-text-primary'
                }`}
              >
                {item.label}
              </button>
            )
          })}
          {input.projectsGoals.projects.length > 0 && (
            <select
              aria-label="Filter calendar by project"
              value={filters.projectId ?? ''}
              onChange={(e) => setFilters((prev) => ({ ...prev, projectId: e.target.value || null }))}
              className="px-2.5 py-1 rounded-full text-[11px] border border-landing-border-subtle bg-white dark:bg-zinc-950 text-landing-text-secondary"
            >
              <option value="">All projects</option>
              {input.projectsGoals.projects.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          )}
        </div>

        {/* Selected Event Detail Card */}
        {selectedEvent && (
          <Card padding="md" className="border-landing-border-strong space-y-2.5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-landing-mono uppercase px-1.5 py-0.5 rounded bg-landing-inset border border-landing-border-subtle text-landing-text-secondary">
                    {EVENT_TYPE_BADGES[selectedEvent.type]}
                  </span>
                  <span className="text-xs font-landing-mono tabular-nums text-landing-text-tertiary">
                    {selectedEvent.date}
                  </span>
                  {selectedEvent.type === 'task' && selectedEvent.startMinutes === null && (
                    <span className="text-[10px] font-landing-mono uppercase tracking-wider px-1.5 py-0.5 rounded border border-landing-border-subtle text-landing-text-tertiary">
                      Unscheduled
                    </span>
                  )}
                </div>
                <h2 className="text-sm font-semibold text-landing-text-primary mt-1">
                  {selectedEvent.title}
                </h2>
                <p className="text-xs text-landing-text-secondary">{selectedEvent.subtitle}</p>
              </div>
              <button
                type="button"
                aria-label="Close event details"
                onClick={() => setSelectedEventId(null)}
                className="text-xs text-landing-text-tertiary hover:text-landing-text-primary px-1.5 py-0.5"
              >
                ×
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {selectedEvent.taskId && !selectedEvent.completed && (
                <Button variant="primary" size="xs" onClick={() => onFocusTask(selectedEvent.taskId!)}>
                  Start Focus
                </Button>
              )}
              {selectedEvent.type === 'task' &&
                selectedEvent.taskId &&
                selectedEvent.startMinutes === null &&
                !selectedEvent.completed &&
                onCreateTimeBlock && (() => {
                  const desiredDuration = selectedEvent.durationMinutes ?? 30
                  const daySched = input.workPreferences
                    ? getDayScheduleForDate(input.workPreferences, selectedEvent.date)
                    : null
                  const slotStart = findNextFreeSlot(
                    input.timeBlocks,
                    selectedEvent.date,
                    desiredDuration,
                    daySched?.startMinutes
                  )
                  if (slotStart === null) {
                    return (
                      <span className="text-[11px] text-landing-text-tertiary">
                        No free slot on {selectedEvent.date}
                      </span>
                    )
                  }
                  return (
                    <Button
                      variant="secondary"
                      size="xs"
                      onClick={() => {
                        const check = validateCalendarTimeBlockPlacement({
                          date: selectedEvent.date,
                          startMinutes: slotStart,
                          durationMinutes: desiredDuration,
                          existingBlocks: input.timeBlocks,
                          workPreferences: input.workPreferences,
                        })
                        if (!check.ok) {
                          setScheduleError(check.reason ?? 'Cannot schedule block here.')
                          return
                        }
                        setScheduleError(null)
                        onCreateTimeBlock(
                          selectedEvent.taskId!,
                          selectedEvent.date,
                          slotStart,
                          desiredDuration
                        )
                      }}
                    >
                      Schedule {formatMinutesClock(slotStart)} ({desiredDuration}m)
                    </Button>
                  )
                })()}
              {selectedEvent.type === 'task' && selectedEvent.taskId && (
                <Button
                  variant="outline"
                  size="xs"
                  onClick={() => onToggleTask(selectedEvent.taskId!, !selectedEvent.completed)}
                >
                  {selectedEvent.completed ? 'Mark Incomplete' : 'Mark Complete'}
                </Button>
              )}
              {selectedEvent.type === 'time_block' && selectedEvent.timeBlockId && (
                <Button
                  variant="outline"
                  size="xs"
                  onClick={() => {
                    onDeleteTimeBlock(selectedEvent.timeBlockId!)
                    setSelectedEventId(null)
                  }}
                >
                  Delete Block
                </Button>
              )}
              <Button variant="ghost" size="xs" onClick={() => onNavigateRoute(selectedEvent.route)}>
                Open
              </Button>
            </div>
            {scheduleError && (
              <p role="alert" className="text-xs text-red-600 dark:text-red-400">
                {scheduleError}
              </p>
            )}
            {selectedEvent.type === 'task' && selectedEvent.taskId && !selectedEvent.completed && onRescheduleTask && (
              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-landing-border-subtle text-xs">
                <label htmlFor="cal-reschedule-date" className="text-landing-text-secondary">
                  Move to date:
                </label>
                <input
                  id="cal-reschedule-date"
                  type="date"
                  value={editDate}
                  onChange={(e) => setEditDate(e.target.value)}
                  className="px-2 py-1 rounded border border-landing-border-subtle bg-white dark:bg-zinc-950 font-landing-mono"
                />
                <Button
                  variant="secondary"
                  size="xs"
                  onClick={() => {
                    if (/^\d{4}-\d{2}-\d{2}$/.test(editDate)) {
                      onRescheduleTask(selectedEvent.taskId!, editDate)
                      setSelectedDate(editDate)
                    }
                  }}
                >
                  Reschedule
                </Button>
              </div>
            )}
            {selectedEvent.type === 'time_block' && selectedEvent.timeBlockId && onUpdateTimeBlock && (
              <div className="space-y-2 pt-2 border-t border-landing-border-subtle text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    aria-label="Time block date"
                    type="date"
                    value={editDate}
                    onChange={(e) => {
                      setEditDate(e.target.value)
                      setEditError(null)
                    }}
                    className="px-2 py-1 rounded border border-landing-border-subtle bg-white dark:bg-zinc-950 font-landing-mono"
                  />
                  <input
                    aria-label="Time block start time"
                    type="time"
                    value={editStartTime}
                    onChange={(e) => {
                      setEditStartTime(e.target.value)
                      setEditError(null)
                    }}
                    className="px-2 py-1 rounded border border-landing-border-subtle bg-white dark:bg-zinc-950 font-landing-mono"
                  />
                  <input
                    aria-label="Time block duration minutes"
                    type="number"
                    min={5}
                    max={480}
                    value={editDuration}
                    onChange={(e) => {
                      setEditDuration(e.target.value)
                      setEditError(null)
                    }}
                    className="w-20 px-2 py-1 rounded border border-landing-border-subtle bg-white dark:bg-zinc-950 font-landing-mono"
                  />
                  <Button
                    variant="secondary"
                    size="xs"
                    onClick={() => handleSaveTimeBlockEdit(selectedEvent.timeBlockId!)}
                  >
                    Save Block
                  </Button>
                </div>
                {editError && (
                  <p role="alert" className="text-[11px] text-rose-700 dark:text-rose-300">
                    {editError}
                  </p>
                )}
              </div>
            )}
          </Card>
        )}

        {/* DAY VIEW */}
        {view === 'day' && (
          <Card padding="md" className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="font-semibold text-landing-text-primary">
                {selectedDate === input.todayStr ? 'Today' : selectedDate}
                {daySchedule && !daySchedule.enabled && (
                  <span className="ml-2 text-[10px] font-landing-mono uppercase px-1.5 py-0.5 rounded bg-landing-inset border border-landing-border-subtle text-landing-text-tertiary">
                    Non-working day
                  </span>
                )}
              </div>
              <div className="font-landing-mono tabular-nums text-landing-text-tertiary">
                {selectedDaySummary
                  ? `${selectedDaySummary.plannedMinutes}m planned${selectedDaySummary.capacityMinutes ? ` / ${selectedDaySummary.capacityMinutes}m capacity` : ''}`
                  : null}
                {daySchedule && daySchedule.enabled && (
                  <span className="ml-2">
                    · {formatMinutesClock(daySchedule.startMinutes)}–{formatMinutesClock(daySchedule.endMinutes)}
                  </span>
                )}
              </div>
            </div>
            {input.workPreferences && input.workPreferences.breaks.length > 0 && (
              <div className="text-[11px] font-landing-mono text-landing-text-tertiary">
                Breaks: {input.workPreferences.breaks.map((b) => `${b.label} (${formatMinutesClock(b.startMinutes)}–${formatMinutesClock(b.endMinutes)})`).join(', ')}
              </div>
            )}
            {selectedDayEvents.length === 0 ? (
              <p className="text-xs text-landing-text-secondary py-6 text-center">
                No items match your active filters for this day.
              </p>
            ) : (
              <ul className="space-y-1.5">
                {selectedDayEvents.map((ev) => (
                  <li key={ev.id}>
                    <button
                      type="button"
                      onClick={() => selectEvent(ev)}
                      className="w-full text-left flex items-center justify-between gap-2 px-3 py-2 rounded-landing-control bg-landing-inset border border-landing-border-subtle hover:border-landing-border-strong transition-colors text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="shrink-0 text-[10px] font-landing-mono px-1.5 py-0.5 rounded border border-landing-border-subtle bg-white dark:bg-zinc-950 text-landing-text-secondary">
                          {EVENT_TYPE_BADGES[ev.type]}
                        </span>
                        <span className={`truncate font-medium ${ev.completed ? 'line-through text-landing-text-tertiary' : 'text-landing-text-primary'}`}>
                          {ev.title}
                        </span>
                      </div>
                      <span className="shrink-0 text-[11px] font-landing-mono tabular-nums text-landing-text-tertiary">
                        {ev.subtitle}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        )}

        {/* WEEK VIEW */}
        {view === 'week' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-2">
            {range.dates.map((dStr) => {
              const summary = summaries.get(dStr)
              const dayItems = eventsByDate.get(dStr) ?? []
              const isToday = dStr === input.todayStr
              const isSelected = dStr === selectedDate
              return (
                <div
                  key={dStr}
                  className={`rounded-landing-control border p-2.5 space-y-2 bg-landing-card min-h-[120px] ${
                    isSelected
                      ? 'border-landing-border-strong'
                      : 'border-landing-border-subtle'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedDate(dStr)}
                    className="w-full flex items-center justify-between gap-1 text-left"
                  >
                    <span className="text-[11px] font-landing-mono uppercase text-landing-text-tertiary">
                      {format(parseISO(`${dStr}T00:00:00`), 'EEE')}
                      <span className={`ml-1 font-semibold ${isToday ? 'px-1.5 py-0.5 rounded-full bg-black text-white dark:bg-white dark:text-black' : 'text-landing-text-primary'}`}>
                        {dStr.slice(8)}
                      </span>
                    </span>
                    {summary?.isOverloaded ? (
                      <span className="text-[9px] font-landing-mono uppercase px-1 rounded bg-black text-white dark:bg-white dark:text-black">
                        Over
                      </span>
                    ) : summary && !summary.isWorkingDay ? (
                      <span className="text-[9px] font-landing-mono uppercase text-landing-text-tertiary">
                        Off
                      </span>
                    ) : null}
                  </button>
                  {summary && summary.plannedMinutes > 0 && (
                    <div className="text-[10px] font-landing-mono tabular-nums text-landing-text-tertiary">
                      {summary.plannedMinutes}m{summary.capacityMinutes ? ` / ${summary.capacityMinutes}m` : ''}
                    </div>
                  )}
                  <ul className="space-y-1">
                    {dayItems.slice(0, 5).map((ev) => (
                      <li key={ev.id}>
                        <button
                          type="button"
                          onClick={() => selectEvent(ev)}
                          className="w-full text-left px-1.5 py-1 rounded bg-landing-inset border border-landing-border-subtle hover:border-landing-border-strong text-[11px] flex items-center gap-1 min-w-0"
                        >
                          <span className="text-[9px] font-landing-mono text-landing-text-tertiary shrink-0">
                            {EVENT_TYPE_BADGES[ev.type]}
                          </span>
                          <span className={`truncate ${ev.completed ? 'line-through text-landing-text-tertiary' : 'text-landing-text-primary'}`}>
                            {ev.title}
                          </span>
                        </button>
                      </li>
                    ))}
                    {dayItems.length > 5 && (
                      <li className="text-[10px] font-landing-mono text-landing-text-tertiary px-1">
                        +{dayItems.length - 5} more
                      </li>
                    )}
                  </ul>
                </div>
              )
            })}
          </div>
        )}

        {/* MONTH VIEW */}
        {view === 'month' && (
          <div className="space-y-3">
            <div className="overflow-x-auto">
              <div className="grid grid-cols-7 gap-1 min-w-[280px]">
                {WEEKDAY_HEADERS.map((h) => (
                  <div key={h} className="text-center text-[10px] font-landing-mono uppercase text-landing-text-tertiary py-1">
                    {h}
                  </div>
                ))}
                {range.dates.map((dStr) => {
                  const inMonth = dStr.slice(0, 7) === anchorDate.slice(0, 7)
                  const dayItems = eventsByDate.get(dStr) ?? []
                  const summary = summaries.get(dStr)
                  const isToday = dStr === input.todayStr
                  const isSelected = dStr === selectedDate
                  return (
                    <button
                      key={dStr}
                      type="button"
                      onClick={() => setSelectedDate(dStr)}
                      className={`p-1.5 sm:p-2 rounded border text-left min-h-[56px] sm:min-h-[72px] flex flex-col justify-between transition-colors ${
                        isSelected
                          ? 'border-landing-border-strong bg-landing-inset'
                          : 'border-landing-border-subtle bg-landing-card hover:bg-landing-inset/50'
                      } ${!inMonth ? 'opacity-45' : ''}`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className={`text-[11px] font-landing-mono tabular-nums ${isToday ? 'px-1 rounded bg-black text-white dark:bg-white dark:text-black font-semibold' : 'text-landing-text-primary'}`}>
                          {dStr.slice(8)}
                        </span>
                        {summary?.isOverloaded && (
                          <span className="w-1.5 h-1.5 rounded-full bg-black dark:bg-white" title="Over capacity" />
                        )}
                      </div>
                      {dayItems.length > 0 && (
                        <div className="text-[10px] font-landing-mono tabular-nums text-landing-text-tertiary">
                          {dayItems.length} {dayItems.length === 1 ? 'item' : 'items'}
                        </div>
                      )}
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Selected day detail panel */}
            <Card padding="md" className="space-y-2">
              <div className="flex items-center justify-between gap-2 text-xs">
                <h2 className="font-semibold text-landing-text-primary">
                  {selectedDate === input.todayStr ? 'Today' : selectedDate} ({selectedDayEvents.length})
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    setAnchorDate(selectedDate)
                    setView('day')
                  }}
                  className="text-landing-text-secondary hover:text-landing-text-primary hover:underline"
                >
                  Open Day view
                </button>
              </div>
              {selectedDayEvents.length === 0 ? (
                <p className="text-xs text-landing-text-secondary">No items on this date.</p>
              ) : (
                <ul className="space-y-1">
                  {selectedDayEvents.map((ev) => (
                    <li key={ev.id}>
                      <button
                        type="button"
                        onClick={() => selectEvent(ev)}
                        className="w-full text-left flex items-center justify-between gap-2 px-2.5 py-1.5 rounded bg-landing-inset border border-landing-border-subtle text-xs"
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <span className="text-[9px] font-landing-mono text-landing-text-tertiary shrink-0">
                            {EVENT_TYPE_BADGES[ev.type]}
                          </span>
                          <span className={`truncate ${ev.completed ? 'line-through text-landing-text-tertiary' : 'text-landing-text-primary font-medium'}`}>
                            {ev.title}
                          </span>
                        </span>
                        <span className="text-[10px] font-landing-mono text-landing-text-tertiary shrink-0">
                          {ev.subtitle}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        )}
      </div>
    </div>
  )
}
