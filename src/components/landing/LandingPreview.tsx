import { useState, useRef, KeyboardEvent } from 'react'
import { motion } from 'framer-motion'

interface MockTask {
  id: string
  title: string
  priority?: 'high' | 'medium' | 'low'
  completed: boolean
  tags?: { name: string; color?: string }[]
  subtasks?: { total: number; completed: number }
  recurrence?: string
}

interface MockDay {
  dayName: string
  dayShort: string
  dateNum: number
  dateStr: string
  isToday?: boolean
  isWeekend?: boolean
  tasks: MockTask[]
}

// Balanced 24-task dataset with 18 completed (75% initial velocity)
const INITIAL_DAYS: MockDay[] = [
  // MONDAY: 3 tasks (3 completed = 100%)
  {
    dayName: 'Monday',
    dayShort: 'MON',
    dateNum: 20,
    dateStr: '2026-10-20',
    tasks: [
      {
        id: 't-1',
        title: 'Weekly roadmap & sprint sync',
        priority: 'high',
        completed: true,
        tags: [{ name: 'Team' }],
        subtasks: { total: 3, completed: 3 },
      },
      {
        id: 't-2',
        title: 'Review Q4 product metrics deck',
        priority: 'medium',
        completed: true,
        tags: [{ name: 'Strategy' }],
      },
      {
        id: 't-3',
        title: 'Inbox zero & customer issue triage',
        priority: 'low',
        completed: true,
        tags: [{ name: 'Ops' }],
      },
    ],
  },
  // TUESDAY: 4 tasks (3 completed, 1 pending)
  {
    dayName: 'Tuesday',
    dayShort: 'TUE',
    dateNum: 21,
    dateStr: '2026-10-21',
    tasks: [
      {
        id: 't-4',
        title: 'Design system token migration',
        priority: 'high',
        completed: true,
        tags: [{ name: 'Design' }],
        subtasks: { total: 4, completed: 4 },
      },
      {
        id: 't-5',
        title: 'Draft real-time collaboration RFC',
        priority: 'medium',
        completed: true,
        tags: [{ name: 'Engineering' }],
      },
      {
        id: 't-6',
        title: '1-on-1 with senior frontend lead',
        priority: 'medium',
        completed: true,
        tags: [{ name: '1-on-1' }],
      },
      {
        id: 't-7',
        title: 'Audit web vital scores on landing',
        priority: 'low',
        completed: false,
        tags: [{ name: 'Performance' }],
      },
    ],
  },
  // WEDNESDAY (Today): 4 tasks (3 completed, 1 pending: PR #148 target)
  {
    dayName: 'Wednesday',
    dayShort: 'WED',
    dateNum: 22,
    dateStr: '2026-10-22',
    isToday: true,
    tasks: [
      {
        id: 't-8',
        title: 'Refactor sortable task lists',
        priority: 'high',
        completed: true,
        tags: [{ name: 'Engineering' }],
        subtasks: { total: 3, completed: 3 },
      },
      {
        id: 't-9',
        title: 'Implement Pomodoro timer widget',
        priority: 'high',
        completed: true,
        tags: [{ name: 'Deep Work' }],
      },
      {
        id: 't-10',
        title: 'User interview: Stripe designer',
        priority: 'medium',
        completed: true,
        tags: [{ name: 'Research' }],
      },
      {
        id: 't-11',
        title: 'Review pull request #148 (keyboard shortcuts)',
        priority: 'low',
        completed: false,
        tags: [{ name: 'Engineering' }],
      },
    ],
  },
  // THURSDAY: 4 tasks (3 completed, 1 pending)
  {
    dayName: 'Thursday',
    dayShort: 'THU',
    dateNum: 23,
    dateStr: '2026-10-23',
    tasks: [
      {
        id: 't-12',
        title: 'Publish technical architecture writeup',
        priority: 'high',
        completed: true,
        tags: [{ name: 'Content' }],
      },
      {
        id: 't-13',
        title: 'Test Supabase migration script',
        priority: 'high',
        completed: true,
        tags: [{ name: 'Database' }],
        subtasks: { total: 2, completed: 2 },
      },
      {
        id: 't-14',
        title: 'Audit accessibility & contrast',
        priority: 'medium',
        completed: true,
        tags: [{ name: 'A11y' }],
      },
      {
        id: 't-15',
        title: 'Q4 infrastructure budget model',
        priority: 'low',
        completed: false,
        tags: [{ name: 'Finance' }],
      },
    ],
  },
  // FRIDAY: 3 tasks (2 completed, 1 pending)
  {
    dayName: 'Friday',
    dayShort: 'FRI',
    dateNum: 24,
    dateStr: '2026-10-24',
    tasks: [
      {
        id: 't-16',
        title: 'Weekly retrospective & demo',
        priority: 'medium',
        completed: true,
        tags: [{ name: 'Team' }],
      },
      {
        id: 't-17',
        title: 'Cut v2.1 beta release candidate',
        priority: 'high',
        completed: true,
        tags: [{ name: 'Release' }],
      },
      {
        id: 't-18',
        title: 'Friday team social sync',
        priority: 'low',
        completed: false,
        tags: [{ name: 'Social' }],
      },
    ],
  },
  // SATURDAY: 3 tasks (2 completed, 1 pending) -> Weekend
  {
    dayName: 'Saturday',
    dayShort: 'SAT',
    dateNum: 25,
    dateStr: '2026-10-25',
    isWeekend: true,
    tasks: [
      {
        id: 't-19',
        title: 'Long trail run (14km) & recovery',
        priority: 'medium',
        completed: true,
        tags: [{ name: 'Health' }],
      },
      {
        id: 't-20',
        title: 'Read: Data-Intensive Applications',
        priority: 'low',
        completed: true,
        tags: [{ name: 'Reading' }],
      },
      {
        id: 't-21',
        title: 'Weekly offsite prep & notes',
        priority: 'low',
        completed: false,
        tags: [{ name: 'Focus' }],
      },
    ],
  },
  // SUNDAY: 3 tasks (2 completed, 1 pending) -> Weekend
  {
    dayName: 'Sunday',
    dayShort: 'SUN',
    dateNum: 26,
    dateStr: '2026-10-26',
    isWeekend: true,
    tasks: [
      {
        id: 't-22',
        title: 'Weekly review & plan upcoming sprint in Wkly',
        priority: 'high',
        completed: true,
        recurrence: 'Weekly',
        tags: [{ name: 'Planning' }],
        subtasks: { total: 3, completed: 3 },
      },
      {
        id: 't-23',
        title: 'Meal prep & weekly grocery planning',
        priority: 'medium',
        completed: true,
        tags: [{ name: 'Home' }],
      },
      {
        id: 't-24',
        title: 'Calendar timeboxing for deep work',
        priority: 'low',
        completed: false,
        tags: [{ name: 'Focus' }],
      },
    ],
  },
]

export default function LandingPreview() {
  const [days, setDays] = useState<MockDay[]>(INITIAL_DAYS)
  const [selectedMobileDay, setSelectedMobileDay] = useState<number>(2) // Wednesday default (Today)
  const [addingDayIdx, setAddingDayIdx] = useState<number | null>(null)
  const [newTaskTitle, setNewTaskTitle] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

  // Calculate live velocity from local state
  const totalTasks = days.reduce((acc, day) => acc + day.tasks.length, 0)
  const completedTasks = days.reduce(
    (acc, day) => acc + day.tasks.filter((t) => t.completed).length,
    0
  )
  const completionPercentage = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0

  // Toggle task completion client-side
  const toggleTask = (dayIndex: number, taskId: string) => {
    setDays((prevDays) =>
      prevDays.map((day, dIdx) => {
        if (dIdx !== dayIndex) return day
        return {
          ...day,
          tasks: day.tasks.map((task) => {
            if (task.id !== taskId) return task
            return { ...task, completed: !task.completed }
          }),
        }
      })
    )
  }

  // Handle adding a sample task interactively
  const handleStartAdd = (dayIdx: number) => {
    setAddingDayIdx(dayIdx)
    setNewTaskTitle('')
    setTimeout(() => inputRef.current?.focus(), 50)
  }

  const handleCommitAdd = (dayIdx: number) => {
    const trimmed = newTaskTitle.trim()
    if (!trimmed) {
      setAddingDayIdx(null)
      return
    }

    setDays((prevDays) =>
      prevDays.map((day, idx) => {
        if (idx !== dayIdx) return day
        const newTask: MockTask = {
          id: `t-user-${Date.now()}`,
          title: trimmed,
          priority: 'medium',
          completed: false,
          tags: [{ name: 'Inbox' }],
        }
        return {
          ...day,
          tasks: [...day.tasks, newTask],
        }
      })
    )
    setNewTaskTitle('')
    setAddingDayIdx(null)
  }

  const handleInputKeyDown = (e: KeyboardEvent<HTMLInputElement>, dayIdx: number) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      handleCommitAdd(dayIdx)
    } else if (e.key === 'Escape') {
      setAddingDayIdx(null)
      setNewTaskTitle('')
    }
  }

  return (
    <section id="preview" className="w-full py-12 sm:py-16 lg:py-20 border-t border-landing-border-subtle bg-landing-canvas transition-colors">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Section Lead Typography */}
        <div className="text-center max-w-3xl mx-auto mb-10 sm:mb-12">
          <p className="text-xs uppercase tracking-widest font-mono text-gray-600 dark:text-gray-400 mb-2">
            Product Visualization
          </p>
          <h2 className="landing-heading-xl font-bold tracking-tight text-landing-text-primary">
            Designed for the rhythm of your week.
          </h2>
          <p className="mt-3 text-sm sm:text-base text-landing-text-secondary max-w-2xl mx-auto leading-relaxed">
            A calm, continuous 7-day grid that puts your commitments into perspective. Click tasks in the interactive preview below to test live completion velocity.
          </p>
        </div>

        {/* Elevated Desktop App Window Container */}
        <div className="rounded-landing-window border border-landing-border-strong bg-landing-card shadow-landing-elevated overflow-hidden transition-colors">
          {/* Window Chrome Header Bar */}
          <div className="px-4 py-3 sm:px-6 border-b border-landing-border-default bg-landing-inset dark:bg-landing-card flex flex-wrap items-center justify-between gap-3">
            {/* Left: Window Dots & Date Range Title */}
            <div className="flex items-center gap-3 sm:gap-4">
              <div className="hidden sm:flex items-center gap-1.5" aria-hidden="true">
                <div className="w-2.5 h-2.5 rounded-full bg-black/20 dark:bg-white/25" />
                <div className="w-2.5 h-2.5 rounded-full bg-black/20 dark:bg-white/25" />
                <div className="w-2.5 h-2.5 rounded-full bg-black/20 dark:bg-white/25" />
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs sm:text-sm font-semibold tracking-tight text-landing-text-primary">
                  Oct 20 – Oct 26, 2026
                </span>
                <span className="text-[10px] font-landing-mono px-1.5 py-0.5 rounded-landing-badge bg-landing-inset border border-landing-border-default text-landing-text-primary font-medium">
                  Week 43
                </span>
              </div>
            </div>

            {/* Center: View Mode Indicator */}
            <div className="hidden lg:inline-flex items-center gap-1.5 px-3 py-1 rounded-landing-control bg-landing-inset border border-landing-border-default text-xs font-medium text-landing-text-primary">
              <span className="material-symbols-outlined text-[15px] leading-none" aria-hidden="true">
                calendar_view_week
              </span>
              <span>7-Day Week View</span>
            </div>

            {/* Right: Live Weekly Velocity Progress Bar */}
            <div className="flex items-center gap-2.5 sm:gap-3">
              <div className="flex items-center gap-1.5 text-xs font-landing-mono font-medium text-landing-text-primary">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" aria-hidden="true" />
                <span>
                  {completedTasks} of {totalTasks} completed • {completionPercentage}%
                </span>
              </div>
              <div className="w-16 sm:w-24 h-1.5 rounded-full bg-landing-border-strong overflow-hidden" aria-hidden="true">
                <motion.div
                  className="h-full bg-black dark:bg-white rounded-full"
                  initial={{ width: '75%' }}
                  animate={{ width: `${completionPercentage}%` }}
                  transition={{ duration: 0.3 }}
                />
              </div>
            </div>
          </div>

          {/* --- Mobile View Tab Strip (< 1024px) --- */}
          <nav aria-label="Select preview day" className="lg:hidden border-b border-landing-border-default bg-landing-inset p-2 sm:p-2.5">
            <div className="grid grid-cols-7 gap-1" role="tablist">
              {days.map((day, idx) => {
                const isSelected = selectedMobileDay === idx
                return (
                  <button
                    key={day.dateStr}
                    type="button"
                    onClick={() => setSelectedMobileDay(idx)}
                    role="tab"
                    aria-selected={isSelected}
                    aria-label={`View ${day.dayName}, Oct ${day.dateNum}`}
                    className={`min-h-[44px] py-1.5 sm:py-2 px-1 flex flex-col items-center justify-center rounded-landing-control transition-all ${
                      isSelected
                        ? 'bg-black text-white dark:bg-white dark:text-black font-semibold shadow-landing-sm'
                        : 'text-landing-text-secondary hover:bg-landing-card hover:text-landing-text-primary'
                    }`}
                  >
                    <span className="text-[10px] uppercase tracking-wider">{day.dayShort}</span>
                    <span className="text-xs">{day.dateNum}</span>
                    {day.isToday && (
                      <span className={`w-1 h-1 rounded-full mt-0.5 ${isSelected ? 'bg-white dark:bg-black' : 'bg-emerald-500'}`} />
                    )}
                  </button>
                )
              })}
            </div>
          </nav>

          {/* --- 7-Day Columns (Mon-Sun on desktop; responsive tab-selected on mobile/tablet) --- */}
          <div data-testid="preview-grid" className="divide-y lg:divide-y-0 lg:grid lg:grid-cols-7 lg:divide-x divide-landing-border-default">
            {days.map((day, dayIndex) => {
              const isSelectedOnMobile = selectedMobileDay === dayIndex

              return (
                <div
                  key={day.dateStr}
                  className={`flex flex-col p-3 sm:p-4 lg:p-1.5 xl:p-2 transition-colors ${
                    !isSelectedOnMobile ? 'hidden lg:flex' : 'flex'
                  } ${
                    day.isToday
                      ? 'bg-black/[0.03] dark:bg-white/[0.03]'
                      : day.isWeekend
                      ? 'bg-black/[0.015] dark:bg-white/[0.015]'
                      : 'bg-landing-card'
                  }`}
                >
                  {/* Column Day Header */}
                  <div className="pb-2.5 mb-2.5 border-b border-landing-border-default flex items-center justify-between h-12 flex-shrink-0">
                    <div className="flex flex-col">
                      <div className="text-[10px] font-mono uppercase tracking-wider text-gray-600 dark:text-gray-400 leading-tight">
                        {day.dayShort}
                      </div>
                      <div className="text-lg font-light text-landing-text-primary flex items-center gap-1.5 leading-tight">
                        <span className={day.isToday ? 'font-semibold' : ''}>{day.dateNum}</span>
                        {day.isToday && (
                          <span className="text-[9px] font-landing-mono px-1.5 py-0.2 rounded-full bg-black text-white dark:bg-white dark:text-black font-normal leading-normal">
                            Today
                          </span>
                        )}
                      </div>
                    </div>
                    <span className="text-[10px] font-landing-mono text-landing-text-tertiary">
                      {day.tasks.filter((t) => t.completed).length}/{day.tasks.length}
                    </span>
                  </div>

                  {/* Tasks in this Day Column */}
                  <div className="flex-1 flex flex-col space-y-2">
                    <div className="space-y-2">
                      {day.tasks.map((task) => {
                        const priorityBorder =
                          task.priority === 'high'
                            ? 'border-l-2 border-l-black dark:border-l-white'
                            : task.priority === 'medium'
                            ? 'border-l-2 border-l-amber-500 dark:border-l-amber-400'
                            : 'border-l-2 border-l-transparent'

                        return (
                          <div
                            key={task.id}
                            className={`group/task relative p-2 rounded-landing-control border border-landing-border-default ${
                              task.completed
                                ? 'bg-landing-inset'
                                : 'bg-landing-card hover:border-landing-border-strong shadow-landing-sm'
                            } ${priorityBorder} transition-all`}
                          >
                            <div className="flex items-start gap-1.5 sm:gap-2 lg:gap-1.5">
                              {/* Functional Accessible Interactive Checkbox Button (40x40px target, compact margins) */}
                              <button
                                type="button"
                                onClick={() => toggleTask(dayIndex, task.id)}
                                aria-label={
                                  task.completed
                                    ? `Mark "${task.title}" as pending`
                                    : `Mark "${task.title}" as completed`
                                }
                                aria-checked={task.completed}
                                role="checkbox"
                                className="relative -m-2 lg:-mr-2.5 p-2 mt-0.5 rounded-landing-badge flex items-center justify-center shrink-0 min-w-[40px] min-h-[40px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white"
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

                              {/* Task Content */}
                              <div className="flex-1 min-w-0">
                                <p
                                  className={`text-xs font-medium leading-snug line-clamp-2 ${
                                    task.completed
                                      ? 'line-through text-landing-text-secondary'
                                      : 'text-landing-text-primary'
                                  }`}
                                >
                                  {task.title}
                                </p>

                                {/* Task Badges */}
                                <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
                                  {task.tags?.map((tag) => (
                                    <span
                                      key={tag.name}
                                      className="text-[9px] font-landing-mono px-1.5 py-0.2 rounded-landing-badge bg-landing-inset text-landing-text-primary border border-landing-border-default font-medium"
                                    >
                                      {tag.name}
                                    </span>
                                  ))}

                                  {task.recurrence && (
                                    <span className="inline-flex items-center gap-0.5 text-[9px] font-landing-mono text-landing-text-secondary font-medium">
                                      <span className="material-symbols-outlined text-[11px]" aria-hidden="true">repeat</span>
                                      {task.recurrence}
                                    </span>
                                  )}

                                  {task.subtasks && (
                                    <span className="inline-flex items-center gap-1 text-[9px] font-landing-mono text-landing-text-secondary font-medium">
                                      <span className="material-symbols-outlined text-[11px]" aria-hidden="true">check_box</span>
                                      {task.subtasks.completed}/{task.subtasks.total}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>
                          </div>
                        )
                      })}
                    </div>

                    {/* Inline Task Creation Form or Trigger */}
                    {addingDayIdx === dayIndex ? (
                      <div className="p-2 rounded-landing-control border border-landing-border-strong bg-landing-card shadow-landing-sm mt-3">
                        <input
                          ref={inputRef}
                          type="text"
                          value={newTaskTitle}
                          onChange={(e) => setNewTaskTitle(e.target.value)}
                          onKeyDown={(e) => handleInputKeyDown(e, dayIndex)}
                          placeholder="Task title..."
                          aria-label="New task title"
                          className="w-full text-xs font-medium bg-transparent text-landing-text-primary placeholder:text-landing-text-tertiary outline-none"
                        />
                        <div className="flex items-center justify-between mt-2 pt-1.5 border-t border-landing-border-default">
                          <span className="text-[9px] font-landing-mono text-landing-text-secondary">Enter ↵</span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setAddingDayIdx(null)}
                              className="px-1.5 py-0.5 text-[10px] text-landing-text-tertiary hover:text-landing-text-primary rounded-landing-badge"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={() => handleCommitAdd(dayIndex)}
                              className="px-2 py-0.5 text-[10px] font-medium bg-black dark:bg-white text-white dark:text-black rounded-landing-badge"
                            >
                              Add
                            </button>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="mt-3">
                        <button
                          type="button"
                          onClick={() => handleStartAdd(dayIndex)}
                          className="text-[10px] font-mono text-gray-600 dark:text-gray-400 hover:text-landing-text-primary transition-colors cursor-pointer w-full py-1.5 px-1 rounded-landing-control border border-dashed border-landing-border-default hover:border-landing-border-strong hover:bg-landing-inset flex items-center justify-center gap-1 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-black dark:focus-visible:ring-white"
                        >
                          + Add task (Ctrl+N / ⌘N)
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              )
            })}
          </div>

          {/* Bottom Disclosure and Shortcut Assist Bar */}
          <div className="px-4 py-2.5 border-t border-landing-border-default bg-landing-inset text-[11px] font-landing-mono text-landing-text-secondary flex items-center justify-between">
            <span className="flex items-center gap-1.5">
              <span className="material-symbols-outlined text-[14px]" aria-hidden="true">touch_app</span>
              <span>Interactive preview with illustrative sample data • Tap checkboxes to test live velocity updates</span>
            </span>
            <span className="hidden sm:inline text-landing-text-secondary font-landing-mono">
              Press / to search • ⌘N / Ctrl+N to add
            </span>
          </div>
        </div>
      </div>
    </section>
  )
}
