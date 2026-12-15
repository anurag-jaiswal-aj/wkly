import { useState, useMemo, useRef, useEffect } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import {
  format,
  startOfWeek,
  endOfWeek,
  addDays,
  addWeeks,
  addMonths,
  startOfMonth,
  endOfMonth,
  eachDayOfInterval,
  isSameMonth,
  getISOWeek,
  isWeekend,
} from 'date-fns'
import { getDemoTasksForDate } from './heroDemoData'

export interface PreviewTask {
  id: string
  title: string
  priority: 'high' | 'medium' | 'low' | 'none'
  completed: boolean
  recurrence?: string
  tags?: { name: string }[]
  subtasks?: { total: number; completed: number }
}

export type PreviewViewMode = 'day' | 'week' | 'month'

const TODAY_STR = '2026-10-22'
const TODAY_DATE = new Date(2026, 9, 22)

const WEEK_43_TASKS: Record<string, PreviewTask[]> = {
  '2026-10-19': [
    { id: 't-1', title: 'Weekly roadmap & sprint sync', priority: 'high', completed: true, tags: [{ name: 'Team' }], subtasks: { total: 3, completed: 3 } },
    { id: 't-2', title: 'Review Q4 product metrics deck', priority: 'medium', completed: true, tags: [{ name: 'Strategy' }] },
    { id: 't-3', title: 'Inbox zero & customer issue triage', priority: 'none', completed: true, tags: [{ name: 'Ops' }] },
  ],
  '2026-10-20': [
    { id: 't-4', title: 'Design system token migration', priority: 'high', completed: true, tags: [{ name: 'Design' }], subtasks: { total: 4, completed: 4 } },
    { id: 't-5', title: 'Draft real-time collaboration RFC', priority: 'medium', completed: true, tags: [{ name: 'Engineering' }] },
    { id: 't-6', title: '1-on-1 with senior frontend lead', priority: 'low', completed: true, tags: [{ name: '1-on-1' }] },
    { id: 't-7', title: 'Audit web vital scores on landing', priority: 'none', completed: false, tags: [{ name: 'Performance' }] },
  ],
  '2026-10-21': [
    { id: 't-8', title: 'Refactor sortable task lists', priority: 'high', completed: true, tags: [{ name: 'Engineering' }], subtasks: { total: 3, completed: 3 } },
    { id: 't-9', title: 'Implement Pomodoro timer widget', priority: 'medium', completed: true, tags: [{ name: 'Deep Work' }] },
    { id: 't-10', title: 'User interview: Stripe designer', priority: 'low', completed: true, tags: [{ name: 'Research' }] },
    { id: 't-11', title: 'Review pull request #148 (keyboard shortcuts)', priority: 'none', completed: false, tags: [{ name: 'Engineering' }] },
  ],
  '2026-10-22': [
    { id: 't-12', title: 'Publish technical architecture writeup', priority: 'high', completed: true, tags: [{ name: 'Content' }] },
    { id: 't-13', title: 'Test Supabase migration script', priority: 'high', completed: true, tags: [{ name: 'Database' }], subtasks: { total: 2, completed: 2 } },
    { id: 't-14', title: 'Audit accessibility & contrast', priority: 'medium', completed: true, tags: [{ name: 'A11y' }] },
    { id: 't-15', title: 'Q4 infrastructure budget model', priority: 'low', completed: false, tags: [{ name: 'Finance' }] },
  ],
  '2026-10-23': [
    { id: 't-16', title: 'Weekly retrospective & demo', priority: 'medium', completed: true, tags: [{ name: 'Team' }] },
    { id: 't-17', title: 'Cut v2.1 beta release candidate', priority: 'high', completed: true, tags: [{ name: 'Release' }] },
    { id: 't-18', title: 'Friday team social sync', priority: 'none', completed: false, tags: [{ name: 'Social' }] },
    { id: 't-25', title: 'Finalize API rate-limiting spec', priority: 'medium', completed: false, tags: [{ name: 'Engineering' }] },
    { id: 't-26', title: 'Review customer onboarding metrics', priority: 'low', completed: false, tags: [{ name: 'Product' }] },
    { id: 't-28', title: 'Prepare release changelog draft', priority: 'none', completed: false, tags: [{ name: 'Release' }] },
  ],
  '2026-10-24': [
    { id: 't-19', title: 'Long trail run (14km) & recovery', priority: 'low', completed: true, tags: [{ name: 'Health' }] },
    { id: 't-20', title: 'Read: Data-Intensive Applications', priority: 'none', completed: true, tags: [{ name: 'Reading' }] },
    { id: 't-21', title: 'Weekly offsite prep & notes', priority: 'none', completed: false, tags: [{ name: 'Focus' }] },
  ],
  '2026-10-25': [
    { id: 't-22', title: 'Weekly review & plan upcoming sprint in Wkly', priority: 'high', completed: true, recurrence: 'Weekly', tags: [{ name: 'Planning' }], subtasks: { total: 3, completed: 3 } },
    { id: 't-23', title: 'Meal prep & weekly grocery planning', priority: 'medium', completed: true, tags: [{ name: 'Home' }] },
    { id: 't-24', title: 'Calendar timeboxing for deep work', priority: 'low', completed: false, tags: [{ name: 'Focus' }] },
    { id: 't-27', title: 'Draft Q4 engineering hiring rubric', priority: 'none', completed: false, tags: [{ name: 'Team' }] },
  ],
}

function getDeterministicPriority(id: string): PreviewTask['priority'] {
  let hash = 0
  for (let i = 0; i < id.length; i++) {
    hash = (hash * 31 + id.charCodeAt(i)) >>> 0
  }
  const bucket = hash % 10
  if (bucket < 3) return 'none'
  if (bucket < 5) return 'high'
  if (bucket < 8) return 'medium'
  return 'low'
}

export default function LandingPreview() {
  const shouldReduceMotion = useReducedMotion()
  const [viewMode, setViewMode] = useState<PreviewViewMode>('week')
  const [selectedDate, setSelectedDate] = useState<Date>(TODAY_DATE)
  const [completionOverrides, setCompletionOverrides] = useState<Record<string, boolean>>({})
  const [addedTasks, setAddedTasks] = useState<Record<string, PreviewTask[]>>({})
  const [addingDateStr, setAddingDateStr] = useState<string | null>(null)
  const [newTaskTitle, setNewTaskTitle] = useState('')
  const addInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (addingDateStr && addInputRef.current) {
      addInputRef.current.focus()
    }
  }, [addingDateStr])

  const getTasksForDate = (date: Date): PreviewTask[] => {
    const dateStr = format(date, 'yyyy-MM-dd')
    const base: PreviewTask[] = WEEK_43_TASKS[dateStr]
      ? WEEK_43_TASKS[dateStr]
      : getDemoTasksForDate(dateStr).map((t) => {
          const parts = t.subtasks ? t.subtasks.split('/').map(Number) : null
          return {
            id: t.id,
            title: t.title,
            priority: getDeterministicPriority(t.id),
            completed: t.done,
            tags: [{ name: t.tag }],
            subtasks:
              parts && parts.length === 2 && !Number.isNaN(parts[0]) && !Number.isNaN(parts[1])
                ? { completed: parts[0], total: parts[1] }
                : undefined,
          }
        })

    const extras = addedTasks[dateStr] || []
    return [...base, ...extras]
      .map((t) =>
        completionOverrides[t.id] !== undefined
          ? { ...t, completed: completionOverrides[t.id] }
          : t
      )
      .sort((a, b) => Number(b.completed) - Number(a.completed))
  }

  const toggleTask = (taskId: string, currentCompleted: boolean) => {
    setCompletionOverrides((prev) => ({
      ...prev,
      [taskId]: !currentCompleted,
    }))
  }

  const handleAddTaskSubmit = (e: React.FormEvent, dateStr: string) => {
    e.preventDefault()
    const trimmed = newTaskTitle.trim()
    if (!trimmed) {
      setAddingDateStr(null)
      return
    }
    const newTask: PreviewTask = {
      id: `custom-${Date.now()}`,
      title: trimmed,
      priority: 'medium',
      completed: false,
      tags: [{ name: 'New' }],
    }
    setAddedTasks((prev) => ({
      ...prev,
      [dateStr]: [...(prev[dateStr] || []), newTask],
    }))
    setNewTaskTitle('')
    setAddingDateStr(null)
  }

  const weekStart = useMemo(() => startOfWeek(selectedDate, { weekStartsOn: 1 }), [selectedDate])
  const weekDays = useMemo(
    () => Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)),
    [weekStart]
  )

  const monthGridDays = useMemo(() => {
    const mStart = startOfMonth(selectedDate)
    const mEnd = endOfMonth(selectedDate)
    const gStart = startOfWeek(mStart, { weekStartsOn: 1 })
    const gEnd = endOfWeek(mEnd, { weekStartsOn: 1 })
    return eachDayOfInterval({ start: gStart, end: gEnd })
  }, [selectedDate])

  const selectedDateStr = format(selectedDate, 'yyyy-MM-dd')

  const scopeStats = useMemo(() => {
    const dates =
      viewMode === 'day'
        ? [selectedDate]
        : viewMode === 'week'
        ? weekDays
        : monthGridDays.filter((d) => isSameMonth(d, selectedDate))
    let total = 0
    let done = 0
    for (const d of dates) {
      const tasks = getTasksForDate(d)
      total += tasks.length
      done += tasks.filter((t) => t.completed).length
    }
    const pct = total > 0 ? Math.round((done / total) * 100) : 0
    return { total, done, pct }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewMode, selectedDate, weekDays, monthGridDays, completionOverrides, addedTasks])

  const handlePrev = () => {
    if (viewMode === 'day') setSelectedDate((d) => addDays(d, -1))
    else if (viewMode === 'week') setSelectedDate((d) => addWeeks(d, -1))
    else setSelectedDate((d) => addMonths(d, -1))
  }

  const handleNext = () => {
    if (viewMode === 'day') setSelectedDate((d) => addDays(d, 1))
    else if (viewMode === 'week') setSelectedDate((d) => addWeeks(d, 1))
    else setSelectedDate((d) => addMonths(d, 1))
  }

  const headerTitle = useMemo(() => {
    if (viewMode === 'day') return format(selectedDate, 'EEE, MMM d, yyyy')
    if (viewMode === 'week') {
      const wEnd = addDays(weekStart, 6)
      return `${format(weekStart, 'MMM d')} – ${format(wEnd, 'MMM d, yyyy')}`
    }
    return format(selectedDate, 'MMMM yyyy')
  }, [viewMode, selectedDate, weekStart])

  const renderTaskCard = (task: PreviewTask, compact = false) => {
    const borderAccent =
      task.priority === 'high'
        ? 'border-l-[3px] border-l-red-500 dark:border-l-red-400'
        : task.priority === 'medium'
        ? 'border-l-[3px] border-l-amber-500 dark:border-l-amber-400'
        : task.priority === 'low'
        ? 'border-l-[3px] border-l-emerald-500 dark:border-l-emerald-400'
        : ''

    return (
      <motion.div
        key={task.id}
        layout={shouldReduceMotion ? false : 'position'}
        transition={
          shouldReduceMotion
            ? { duration: 0 }
            : { type: 'spring', stiffness: 420, damping: 36, mass: 0.8 }
        }
        className={`group rounded-landing-control border p-2.5 transition-colors duration-150 ${
          task.completed
            ? 'bg-landing-inset/50 border-landing-border-subtle'
            : 'bg-landing-card border-landing-border-default hover:border-landing-border-strong shadow-landing-sm'
        } ${borderAccent}`}
      >
        <div className="flex items-start gap-2">
          <button
            type="button"
            onClick={() => toggleTask(task.id, task.completed)}
            aria-label={task.completed ? `Mark "${task.title}" as pending` : `Mark "${task.title}" as completed`}
            aria-checked={task.completed}
            role="checkbox"
            className="relative -m-2 p-2 mt-0.5 rounded-landing-badge flex items-center justify-center shrink-0 min-w-[40px] min-h-[40px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white"
          >
            <span
              aria-hidden="true"
              className={`w-4 h-4 rounded-landing-badge border flex items-center justify-center transition-colors ${
                task.completed
                  ? 'bg-black dark:bg-white border-black dark:border-white'
                  : 'border-landing-border-strong hover:border-black dark:hover:border-white bg-landing-card'
              }`}
            >
              {task.completed && (
                <span className="material-symbols-outlined text-white dark:text-black text-[13px] font-bold leading-none select-none">
                  check
                </span>
              )}
            </span>
          </button>

          <div className="flex-1 min-w-0">
            <p
              className={`${compact ? 'text-[13px] lg:text-xs' : 'text-sm'} font-medium leading-snug line-clamp-2 ${
                task.completed
                  ? 'line-through decoration-landing-text-tertiary/50 text-landing-text-tertiary'
                  : 'text-landing-text-primary'
              }`}
            >
              {task.title}
            </p>
            <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
              {task.tags?.map((tag) => (
                <span
                  key={tag.name}
                  className="text-[10px] font-landing-mono px-1.5 py-0.5 rounded-landing-badge bg-landing-inset text-landing-text-primary border border-landing-border-default font-medium"
                >
                  {tag.name}
                </span>
              ))}
              {task.recurrence && (
                <span className="inline-flex items-center gap-0.5 text-[10px] font-landing-mono text-landing-text-secondary font-medium">
                  <span className="material-symbols-outlined text-[11px]" aria-hidden="true">repeat</span>
                  {task.recurrence}
                </span>
              )}
              {task.subtasks && (
                <span className="inline-flex items-center gap-1 text-[10px] font-landing-mono text-landing-text-secondary font-medium">
                  <span className="material-symbols-outlined text-[11px]" aria-hidden="true">check_box</span>
                  {task.subtasks.completed}/{task.subtasks.total}
                </span>
              )}
            </div>
          </div>
        </div>
      </motion.div>
    )
  }

  const renderAddTaskControl = (dateStr: string) => {
    if (addingDateStr === dateStr) {
      return (
        <form
          onSubmit={(e) => handleAddTaskSubmit(e, dateStr)}
          className="mt-2 p-2 rounded-landing-control border border-landing-border-strong bg-landing-card shadow-landing-sm"
        >
          <input
            ref={addInputRef}
            type="text"
            value={newTaskTitle}
            onChange={(e) => setNewTaskTitle(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setAddingDateStr(null)
                setNewTaskTitle('')
              }
            }}
            placeholder="Task title..."
            aria-label="New task title"
            className="w-full text-base lg:text-xs bg-transparent border-none outline-none text-landing-text-primary placeholder:text-landing-text-tertiary"
          />
          <div className="flex items-center justify-end gap-1.5 mt-2">
            <button
              type="button"
              onClick={() => {
                setAddingDateStr(null)
                setNewTaskTitle('')
              }}
              className="px-2 py-1 text-[11px] font-medium text-landing-text-secondary hover:text-landing-text-primary"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-2.5 py-1 rounded-landing-badge bg-black dark:bg-white text-white dark:text-black text-[11px] font-medium"
            >
              Add
            </button>
          </div>
        </form>
      )
    }

    return (
      <button
        type="button"
        onClick={() => {
          setAddingDateStr(dateStr)
          setNewTaskTitle('')
        }}
        className="mt-2 w-full py-1.5 px-2 rounded-landing-control border border-dashed border-landing-border-default text-[11px] font-landing-mono text-landing-text-tertiary hover:text-landing-text-primary hover:border-landing-border-strong transition-colors text-center"
      >
        + Add task <span className="hidden lg:inline">(Ctrl+N / ⌘N)</span>
      </button>
    )
  }

  return (
    <section
      id="preview"
      className="w-full py-12 sm:py-16 lg:py-20 border-t border-landing-border-subtle bg-landing-canvas transition-colors scroll-mt-12"
    >
      <div className="max-w-[1440px] 2xl:max-w-[1520px] mx-auto px-4 sm:px-6 lg:px-8 xl:px-10">
        {/* Section Lead Typography */}
        <div className="text-center max-w-3xl mx-auto mb-10 sm:mb-12">
          <p className="text-xs uppercase tracking-widest font-landing-mono text-landing-text-tertiary mb-2">
            Product Visualization
          </p>
          <h2 className="landing-heading-xl text-3xl sm:text-4xl lg:text-[2.75rem] font-bold tracking-tight text-landing-text-primary">
            Designed for the rhythm of your week.
          </h2>
          <p className="mt-3 text-sm sm:text-base text-landing-text-secondary max-w-2xl mx-auto leading-relaxed">
            A calm, continuous planner that puts your commitments into perspective. Switch between Day, Week, and Month views or click tasks below to test live completion velocity.
          </p>
        </div>

        {/* Elevated App Window Container */}
        <div className="rounded-landing-window border border-landing-border-strong bg-landing-card shadow-landing-elevated overflow-hidden transition-colors">
          {/* Unified Calendar Toolbar */}
          <div className="px-4 py-3 sm:px-6 border-b border-landing-border-default bg-landing-inset dark:bg-landing-card flex flex-wrap lg:grid lg:grid-cols-[1fr_auto_1fr] items-center justify-between gap-3">
            {/* Left: Prev/Today/Next + Date Range + Week Badge */}
            <div className="flex items-center gap-2.5 flex-wrap">
              <div className="inline-flex items-center gap-0.5 rounded-landing-control bg-landing-card border border-landing-border-default p-0.5">
                <button
                  type="button"
                  onClick={handlePrev}
                  aria-label={`Previous ${viewMode}`}
                  className="w-7 h-7 inline-flex items-center justify-center rounded-landing-badge hover:bg-landing-inset text-landing-text-secondary hover:text-landing-text-primary transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white"
                >
                  <span className="material-symbols-outlined text-[16px] leading-none" aria-hidden="true">chevron_left</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedDate(TODAY_DATE)}
                  className="h-7 px-2.5 inline-flex items-center justify-center rounded-landing-badge text-xs font-medium text-landing-text-secondary hover:text-landing-text-primary hover:bg-landing-inset transition-colors"
                >
                  Today
                </button>
                <button
                  type="button"
                  onClick={handleNext}
                  aria-label={`Next ${viewMode}`}
                  className="w-7 h-7 inline-flex items-center justify-center rounded-landing-badge hover:bg-landing-inset text-landing-text-secondary hover:text-landing-text-primary transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white"
                >
                  <span className="material-symbols-outlined text-[16px] leading-none" aria-hidden="true">chevron_right</span>
                </button>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs sm:text-sm font-semibold tracking-tight text-landing-text-primary leading-none">
                  {headerTitle}
                </span>
                <span className="text-[10px] font-landing-mono px-1.5 py-0.5 rounded-landing-badge bg-landing-card border border-landing-border-default text-landing-text-primary font-medium leading-none">
                  Week {getISOWeek(selectedDate)}
                </span>
              </div>
            </div>

            {/* Center: Interactive Day / Week / Month Switcher */}
            <div
              role="group"
              aria-label="Calendar view mode"
              className="inline-flex items-center gap-0.5 p-0.5 rounded-landing-control bg-landing-card border border-landing-border-default text-xs font-medium lg:justify-self-center"
            >
              {(['day', 'week', 'month'] as const).map((mode) => {
                const active = viewMode === mode
                return (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setViewMode(mode)}
                    aria-pressed={active}
                    className={`px-3 py-1 rounded-landing-badge capitalize transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white ${
                      active
                        ? 'bg-black dark:bg-white text-white dark:text-black shadow-landing-sm'
                        : 'text-landing-text-secondary hover:text-landing-text-primary'
                    }`}
                  >
                    {mode}
                  </button>
                )
              })}
            </div>

            {/* Right: Live Velocity Progress Bar */}
            <div className="flex items-center gap-2.5 sm:gap-3 lg:justify-self-end">
              <div className="flex items-center gap-1.5 text-xs font-landing-mono font-medium text-landing-text-primary">
                <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" aria-hidden="true" />
                <span>
                  {scopeStats.done} of {scopeStats.total} completed · {scopeStats.pct}%
                </span>
              </div>
              <div className="hidden sm:block w-20 h-1.5 rounded-full bg-landing-border-default overflow-hidden">
                <div
                  className="h-full bg-black dark:bg-white rounded-full transition-all duration-300"
                  style={{ width: `${scopeStats.pct}%` }}
                />
              </div>
            </div>
          </div>

          {/* VIEW 1: WEEK VIEW */}
          {viewMode === 'week' && (
            <>
              {/* Mobile Day Selector Strip (< lg) */}
              <div className="lg:hidden border-b border-landing-border-subtle bg-landing-inset/40 px-3 py-2.5">
                <div className="grid grid-cols-7 gap-1">
                  {weekDays.map((d) => {
                    const dStr = format(d, 'yyyy-MM-dd')
                    const isSelected = dStr === selectedDateStr
                    const isToday = dStr === TODAY_STR
                    return (
                      <button
                        key={dStr}
                        type="button"
                        onClick={() => setSelectedDate(d)}
                        className={`min-h-[44px] py-1.5 rounded-landing-control flex flex-col items-center justify-center transition-colors ${
                          isSelected
                            ? 'bg-black dark:bg-white text-white dark:text-black'
                            : 'text-landing-text-secondary hover:bg-landing-card'
                        }`}
                      >
                        <span className="text-[10px] font-landing-mono uppercase">{format(d, 'EEE')}</span>
                        <span className="text-xs font-semibold tabular-nums">{format(d, 'd')}</span>
                        {isToday && (
                          <span
                            className={`w-1 h-1 rounded-full mt-0.5 ${
                              isSelected ? 'bg-white dark:bg-black' : 'bg-emerald-500'
                            }`}
                          />
                        )}
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Mobile Selected-Day Agenda (< lg) */}
              <div className="lg:hidden p-4 space-y-2.5">
                <div className="flex items-center justify-between pb-2 border-b border-landing-border-subtle">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-landing-text-primary">
                      {format(selectedDate, 'EEEE, MMM d')}
                    </span>
                    {selectedDateStr === TODAY_STR && (
                      <span className="text-[10px] font-landing-mono px-1.5 py-0.5 rounded-landing-badge bg-black dark:bg-white text-white dark:text-black">
                        Today
                      </span>
                    )}
                  </div>
                  <span className="text-xs font-landing-mono text-landing-text-tertiary">
                    {getTasksForDate(selectedDate).filter((t) => t.completed).length}/
                    {getTasksForDate(selectedDate).length}
                  </span>
                </div>
                <div className="space-y-2">
                  {getTasksForDate(selectedDate).map((task) => renderTaskCard(task, true))}
                </div>
                {renderAddTaskControl(selectedDateStr)}
              </div>

              {/* Desktop 7-Column Grid (lg+) */}
              <div className="hidden lg:grid lg:grid-cols-7 divide-x divide-landing-border-subtle">
                {weekDays.map((d) => {
                  const dStr = format(d, 'yyyy-MM-dd')
                  const tasks = getTasksForDate(d)
                  const done = tasks.filter((t) => t.completed).length
                  const isToday = dStr === TODAY_STR
                  const weekend = isWeekend(d)

                  return (
                    <div
                      key={dStr}
                      className={`p-2.5 flex flex-col min-h-[340px] ${
                        weekend ? 'bg-landing-inset/30' : ''
                      }`}
                    >
                      <div className="flex items-baseline justify-between mb-3 pb-2 border-b border-landing-border-subtle">
                        <div className="flex items-center gap-1.5">
                          <div>
                            <span className="block text-[10px] font-landing-mono uppercase text-landing-text-tertiary">
                              {format(d, 'EEE')}
                            </span>
                            <span className="text-base font-semibold text-landing-text-primary tabular-nums">
                              {format(d, 'd')}
                            </span>
                          </div>
                          {isToday && (
                            <span className="text-[10px] font-landing-mono px-1.5 py-0.5 rounded-landing-badge bg-black dark:bg-white text-white dark:text-black font-medium">
                              Today
                            </span>
                          )}
                        </div>
                        <span className="text-[11px] font-landing-mono text-landing-text-tertiary tabular-nums">
                          {done}/{tasks.length}
                        </span>
                      </div>

                      <div className="space-y-2 flex-1">
                        {tasks.map((task) => renderTaskCard(task, true))}
                      </div>
                      {renderAddTaskControl(dStr)}
                    </div>
                  )
                })}
              </div>
            </>
          )}

          {/* VIEW 2: DAY VIEW — Daily Overview + Task Agenda */}
          {viewMode === 'day' && (
            <div className="p-4 sm:p-6 lg:p-8 grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10">
              {/* Left: Daily Overview */}
              <div className="lg:col-span-4 lg:border-r lg:border-landing-border-subtle lg:pr-8 space-y-4">
                <div>
                  <div className="flex items-center gap-2 flex-wrap mb-1">
                    <span className="text-[11px] font-landing-mono uppercase tracking-widest text-landing-text-tertiary">
                      {format(selectedDate, 'EEEE')}
                    </span>
                    {selectedDateStr === TODAY_STR && (
                      <span className="text-[10px] font-landing-mono px-1.5 py-0.5 rounded-landing-badge bg-black dark:bg-white text-white dark:text-black font-medium">
                        Today
                      </span>
                    )}
                  </div>
                  <h3 className="text-lg sm:text-xl font-semibold text-landing-text-primary tracking-tight">
                    {format(selectedDate, 'MMMM d, yyyy')}
                  </h3>
                </div>

                <div className="pt-3 border-t border-landing-border-subtle space-y-2">
                  <div className="flex items-center justify-between text-xs font-landing-mono">
                    <span className="text-landing-text-secondary">
                      {scopeStats.done} of {scopeStats.total} completed
                    </span>
                    <span className="text-landing-text-primary font-semibold">{scopeStats.pct}%</span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-landing-border-default overflow-hidden">
                    <div
                      className="h-full bg-black dark:bg-white rounded-full transition-all duration-300"
                      style={{ width: `${scopeStats.pct}%` }}
                    />
                  </div>
                </div>

                {getTasksForDate(selectedDate).length > 0 && (
                  <div className="pt-3 border-t border-landing-border-subtle flex flex-wrap gap-3 text-[11px] font-landing-mono text-landing-text-secondary">
                    {(['high', 'medium', 'low'] as const).map((p) => {
                      const count = getTasksForDate(selectedDate).filter((t) => t.priority === p).length
                      if (count === 0) return null
                      const dotClass =
                        p === 'high'
                          ? 'bg-red-500'
                          : p === 'medium'
                          ? 'bg-amber-500'
                          : 'bg-emerald-500'
                      return (
                        <span key={p} className="inline-flex items-center gap-1.5 capitalize">
                          <span className={`w-1.5 h-1.5 rounded-full ${dotClass}`} aria-hidden="true" />
                          {count} {p}
                        </span>
                      )
                    })}
                  </div>
                )}
              </div>

              {/* Right: Daily Task Agenda */}
              <div className="lg:col-span-8 flex flex-col">
                <div className="flex items-center justify-between pb-3 mb-3 border-b border-landing-border-subtle">
                  <span className="text-[11px] font-landing-mono uppercase tracking-widest text-landing-text-tertiary">
                    Daily Agenda
                  </span>
                  <span className="text-xs font-landing-mono text-landing-text-tertiary">
                    {getTasksForDate(selectedDate).length} {getTasksForDate(selectedDate).length === 1 ? 'task' : 'tasks'}
                  </span>
                </div>

                {getTasksForDate(selectedDate).length === 0 ? (
                  <p className="text-sm text-landing-text-tertiary py-8 text-center">
                    No tasks scheduled for this day.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {getTasksForDate(selectedDate).map((task) => renderTaskCard(task, false))}
                  </div>
                )}
                <div className="mt-3 max-w-xs">{renderAddTaskControl(selectedDateStr)}</div>
              </div>
            </div>
          )}

          {/* VIEW 3: MONTH VIEW */}
          {viewMode === 'month' && (
            <div className="p-3 sm:p-5">
              {/* Weekday Headers */}
              <div className="grid grid-cols-7 gap-1 mb-1.5 text-center">
                {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((wd) => (
                  <div
                    key={wd}
                    className="text-[11px] font-landing-mono uppercase text-landing-text-tertiary py-1"
                  >
                    {wd}
                  </div>
                ))}
              </div>

              {/* Month Grid */}
              <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
                {monthGridDays.map((d) => {
                  const dStr = format(d, 'yyyy-MM-dd')
                  const inMonth = isSameMonth(d, selectedDate)
                  const isSelected = dStr === selectedDateStr
                  const isToday = dStr === TODAY_STR
                  const tasks = getTasksForDate(d)
                  const done = tasks.filter((t) => t.completed).length

                  return (
                    <button
                      key={dStr}
                      type="button"
                      onClick={() => setSelectedDate(d)}
                      className={`min-h-[54px] sm:min-h-[68px] p-1.5 sm:p-2 rounded-landing-control border text-left flex flex-col justify-between transition-colors ${
                        isSelected
                          ? 'border-black dark:border-white bg-landing-inset ring-1 ring-black dark:ring-white'
                          : 'border-landing-border-subtle bg-landing-card hover:border-landing-border-strong'
                      } ${!inMonth ? 'opacity-45' : ''}`}
                    >
                      <div className="flex items-center justify-between w-full">
                        <span
                          className={`text-xs sm:text-sm font-semibold tabular-nums ${
                            isToday
                              ? 'px-1.5 py-0.5 rounded bg-black dark:bg-white text-white dark:text-black text-[11px]'
                              : 'text-landing-text-primary'
                          }`}
                        >
                          {format(d, 'd')}
                        </span>
                        {tasks.length > 0 && (
                          <span className="hidden sm:inline text-[10px] font-landing-mono text-landing-text-tertiary tabular-nums">
                            {done}/{tasks.length}
                          </span>
                        )}
                      </div>

                      {tasks.length > 0 && (
                        <div className="flex items-center gap-1 mt-1">
                          {Array.from({ length: Math.min(tasks.length, 4) }).map((_, idx) => (
                            <span
                              key={idx}
                              className={`w-1.5 h-1.5 rounded-full ${
                                idx < done ? 'bg-emerald-500' : 'bg-landing-text-tertiary/50'
                              }`}
                            />
                          ))}
                        </div>
                      )}
                    </button>
                  )
                })}
              </div>

              {/* Selected-Day Agenda Below Month Grid */}
              <div className="mt-5 pt-4 border-t border-landing-border-subtle">
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-semibold text-landing-text-primary">
                      {format(selectedDate, 'EEEE, MMM d, yyyy')}
                    </h3>
                    {selectedDateStr === TODAY_STR && (
                      <span className="text-[10px] font-landing-mono px-1.5 py-0.5 rounded-landing-badge bg-black dark:bg-white text-white dark:text-black">
                        Today
                      </span>
                    )}
                  </div>
                  <span className="text-xs font-landing-mono text-landing-text-tertiary">
                    {getTasksForDate(selectedDate).filter((t) => t.completed).length}/
                    {getTasksForDate(selectedDate).length} completed
                  </span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  {getTasksForDate(selectedDate).map((task) => renderTaskCard(task, true))}
                </div>
                <div className="mt-2 max-w-sm">{renderAddTaskControl(selectedDateStr)}</div>
              </div>
            </div>
          )}

          {/* Window Footer */}
          <div className="px-4 py-2.5 sm:px-6 border-t border-landing-border-default bg-landing-inset dark:bg-landing-card flex flex-wrap items-center justify-between gap-2 text-[11px] font-landing-mono text-landing-text-tertiary">
            <span className="flex items-center gap-1.5">
              <span className="material-symbols-outlined text-[14px]" aria-hidden="true">touch_app</span>
              Interactive preview · Switch Day / Week / Month or toggle tasks to test live velocity
            </span>
            <span className="hidden lg:inline">Shared state across all views</span>
          </div>
        </div>
      </div>
    </section>
  )
}
