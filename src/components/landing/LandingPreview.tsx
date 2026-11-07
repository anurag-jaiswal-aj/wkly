import { useState } from 'react'
import { motion } from 'framer-motion'

interface MockTask {
  id: string
  title: string
  priority?: 'high' | 'medium' | 'low'
  completed: boolean
  tags?: { name: string; color: string }[]
  subtasks?: { total: number; completed: number }
  recurrence?: string
  isFocused?: boolean
}

interface MockDay {
  dayName: string
  dayShort: string
  dateNum: number
  dateStr: string
  isToday?: boolean
  tasks: MockTask[]
}

// Balanced 24-task dataset with 18 completed (75% velocity)
// Variance is only 3-4 tasks per day, completely eliminating the 400px weekend void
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
        tags: [{ name: 'Team', color: '#4B5563' }],
        subtasks: { total: 3, completed: 3 },
      },
      {
        id: 't-2',
        title: 'Review Q4 product metrics deck',
        priority: 'medium',
        completed: true,
        tags: [{ name: 'Strategy', color: '#374151' }],
      },
      {
        id: 't-3',
        title: 'Inbox zero & customer issue triage',
        priority: 'low',
        completed: true,
        tags: [{ name: 'Ops', color: '#6B7280' }],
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
        tags: [{ name: 'Design', color: '#374151' }],
        subtasks: { total: 4, completed: 4 },
      },
      {
        id: 't-5',
        title: 'Draft real-time collaboration RFC',
        priority: 'medium',
        completed: true,
        tags: [{ name: 'Engineering', color: '#111827' }],
      },
      {
        id: 't-6',
        title: '1-on-1 with senior frontend lead',
        priority: 'medium',
        completed: true,
        tags: [{ name: '1-on-1', color: '#4B5563' }],
      },
      {
        id: 't-7',
        title: 'Audit web vital scores on landing',
        priority: 'low',
        completed: false,
        tags: [{ name: 'Performance', color: '#6B7280' }],
      },
    ],
  },
  // WEDNESDAY (Today): 4 tasks (3 completed, 1 pending: PR #148) -> Test contract target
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
        tags: [{ name: 'Engineering', color: '#111827' }],
        subtasks: { total: 3, completed: 3 },
      },
      {
        id: 't-9',
        title: 'Implement Pomodoro timer widget',
        priority: 'high',
        completed: true,
        tags: [{ name: 'Deep Work', color: '#111827' }],
      },
      {
        id: 't-10',
        title: 'User interview: Stripe designer',
        priority: 'medium',
        completed: true,
        tags: [{ name: 'Research', color: '#4B5563' }],
      },
      {
        id: 't-11',
        title: 'Review pull request #148 (keyboard shortcuts)',
        priority: 'low',
        completed: false,
        tags: [{ name: 'Engineering', color: '#111827' }],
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
        tags: [{ name: 'Content', color: '#374151' }],
      },
      {
        id: 't-13',
        title: 'Test Supabase migration script',
        priority: 'high',
        completed: true,
        tags: [{ name: 'Database', color: '#111827' }],
        subtasks: { total: 2, completed: 2 },
      },
      {
        id: 't-14',
        title: 'Audit accessibility & contrast',
        priority: 'medium',
        completed: true,
        tags: [{ name: 'A11y', color: '#4B5563' }],
      },
      {
        id: 't-15',
        title: 'Q4 infrastructure budget model',
        priority: 'low',
        completed: false,
        tags: [{ name: 'Finance', color: '#6B7280' }],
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
        tags: [{ name: 'Team', color: '#4B5563' }],
      },
      {
        id: 't-17',
        title: 'Cut v2.1 beta release candidate',
        priority: 'high',
        completed: true,
        tags: [{ name: 'Release', color: '#000000' }],
      },
      {
        id: 't-18',
        title: 'Friday team social sync',
        priority: 'low',
        completed: false,
        tags: [{ name: 'Social', color: '#4B5563' }],
      },
    ],
  },
  // SATURDAY: 3 tasks (2 completed, 1 pending) -> Harmonious weekend balance
  {
    dayName: 'Saturday',
    dayShort: 'SAT',
    dateNum: 25,
    dateStr: '2026-10-25',
    tasks: [
      {
        id: 't-19',
        title: 'Long trail run (14km) & recovery',
        priority: 'medium',
        completed: true,
        tags: [{ name: 'Health', color: '#1F2937' }],
      },
      {
        id: 't-20',
        title: 'Read: Data-Intensive Applications',
        priority: 'low',
        completed: true,
        tags: [{ name: 'Reading', color: '#374151' }],
      },
      {
        id: 't-21',
        title: 'Weekly offsite prep & notes',
        priority: 'low',
        completed: false,
        tags: [{ name: 'Focus', color: '#6B7280' }],
      },
    ],
  },
  // SUNDAY: 3 tasks (2 completed, 1 pending) -> Clean slate rhythm
  {
    dayName: 'Sunday',
    dayShort: 'SUN',
    dateNum: 26,
    dateStr: '2026-10-26',
    tasks: [
      {
        id: 't-22',
        title: 'Weekly review & plan upcoming sprint in Wkly',
        priority: 'high',
        completed: true,
        recurrence: 'Weekly',
        tags: [{ name: 'Planning', color: '#000000' }],
        subtasks: { total: 3, completed: 3 },
      },
      {
        id: 't-23',
        title: 'Meal prep & weekly grocery planning',
        priority: 'medium',
        completed: true,
        tags: [{ name: 'Home', color: '#374151' }],
      },
      {
        id: 't-24',
        title: 'Calendar timeboxing for deep work',
        priority: 'low',
        completed: false,
        tags: [{ name: 'Focus', color: '#6B7280' }],
      },
    ],
  },
]

export default function LandingPreview() {
  const [days, setDays] = useState<MockDay[]>(INITIAL_DAYS)
  const [selectedMobileDay, setSelectedMobileDay] = useState<number>(2) // Wednesday default (Today)

  // Calculate live velocity from state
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

  return (
    <section id="preview" className="w-full py-12 sm:py-16 lg:py-20 border-t border-gray-200/80 dark:border-white/[0.08] bg-gray-50/50 dark:bg-black/40 transition-colors">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Section Lead Typography */}
        <div className="text-center max-w-3xl mx-auto mb-10 sm:mb-12">
          <p className="text-xs uppercase tracking-widest font-mono text-gray-600 dark:text-gray-400 mb-2">
            Product Visualization
          </p>
          <h2 className="text-2xl sm:text-4xl font-bold tracking-tight text-gray-950 dark:text-white">
            Designed for the rhythm of your week.
          </h2>
          <p className="mt-3 text-sm sm:text-base text-gray-600 dark:text-gray-400 max-w-2xl mx-auto leading-relaxed">
            A calm, continuous 7-day grid that puts your commitments into perspective. Click tasks in the interactive preview below to test live completion velocity.
          </p>
        </div>

        {/* Elevated Desktop App Window Container */}
        <div className="rounded-2xl border border-gray-200 dark:border-white/[0.1] bg-white dark:bg-[#0E1015] shadow-xl overflow-hidden transition-colors">
          {/* Window Chrome Header Bar */}
          <div className="px-4 py-3 sm:px-6 border-b border-gray-200 dark:border-white/[0.08] bg-white dark:bg-[#090A0C] flex flex-wrap items-center justify-between gap-3">
            {/* Left: Window Dots & Date Range Title */}
            <div className="flex items-center gap-3 sm:gap-4">
              <div className="hidden sm:flex items-center gap-1.5" aria-hidden="true">
                <div className="w-2.5 h-2.5 rounded-full bg-black/15 dark:bg-white/20" />
                <div className="w-2.5 h-2.5 rounded-full bg-black/15 dark:bg-white/20" />
                <div className="w-2.5 h-2.5 rounded-full bg-black/15 dark:bg-white/20" />
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs sm:text-sm font-semibold tracking-tight text-gray-900 dark:text-white">
                  Oct 20 – Oct 26, 2026
                </span>
                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-gray-100 dark:bg-white/[0.06] border border-gray-200 dark:border-white/[0.08] text-gray-600 dark:text-gray-400">
                  Week 43
                </span>
              </div>
            </div>

            {/* Center: Truthful View Mode Badge */}
            <div className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-gray-100 dark:bg-white/[0.06] border border-gray-200/80 dark:border-white/[0.08] text-xs font-medium text-gray-700 dark:text-gray-300">
              <span className="material-symbols-outlined text-[15px] leading-none" aria-hidden="true">
                calendar_view_week
              </span>
              <span>7-Day Week View</span>
            </div>

            {/* Right: Live Weekly Velocity Progress Bar */}
            <div className="flex items-center gap-2.5 sm:gap-3">
              <div className="flex items-center gap-1.5 text-xs font-mono font-medium text-gray-700 dark:text-gray-300">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" aria-hidden="true" />
                <span>
                  {completedTasks} of {totalTasks} completed • {completionPercentage}%
                </span>
              </div>
              <div className="w-16 sm:w-24 h-1.5 rounded-full bg-gray-200 dark:bg-white/[0.1] overflow-hidden" aria-hidden="true">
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
          <nav aria-label="Select preview day" className="lg:hidden border-b border-gray-200 dark:border-white/[0.08] bg-gray-50/70 dark:bg-white/[0.02] p-2">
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
                    className={`min-h-[44px] py-1.5 flex flex-col items-center justify-center rounded-lg transition-all ${
                      isSelected
                        ? 'bg-black text-white dark:bg-white dark:text-black font-semibold shadow-xs'
                        : 'text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-white/[0.06]'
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

          {/* --- 7-Day Columns (Mon-Sun on desktop; responsive tab-selected on mobile) --- */}
          <div data-testid="preview-grid" className="divide-y lg:divide-y-0 lg:grid lg:grid-cols-7 lg:divide-x divide-gray-200/80 dark:divide-white/[0.08]">
            {days.map((day, dayIndex) => {
              const isSelectedOnMobile = selectedMobileDay === dayIndex

              return (
                <div
                  key={day.dateStr}
                  className={`flex flex-col p-2 xl:p-2.5 transition-colors ${
                    !isSelectedOnMobile ? 'hidden lg:flex' : 'flex'
                  } ${
                    day.isToday
                      ? 'bg-gray-50/80 dark:bg-white/[0.03]'
                      : 'bg-white dark:bg-[#0E1015]'
                  }`}
                >
                  {/* Column Day Header: Guaranteed identical 48px height across all 7 columns */}
                  <div className="pb-2.5 mb-2.5 border-b border-gray-100 dark:border-white/[0.06] flex items-center justify-between h-12 flex-shrink-0">
                    <div className="flex flex-col">
                      <div className="text-[10px] font-mono uppercase tracking-wider text-gray-600 dark:text-gray-400 leading-tight">
                        {day.dayShort}
                      </div>
                      <div className="text-lg font-light text-gray-950 dark:text-gray-100 flex items-center gap-1.5 leading-tight">
                        <span className={day.isToday ? 'font-semibold' : ''}>{day.dateNum}</span>
                        {day.isToday && (
                          <span className="text-[9px] font-mono px-1.5 py-0.2 rounded-full bg-black text-white dark:bg-white dark:text-black font-normal leading-normal">
                            Today
                          </span>
                        )}
                      </div>
                    </div>
                    <span className="text-[10px] font-mono text-gray-600 dark:text-gray-400">
                      {day.tasks.filter((t) => t.completed).length}/{day.tasks.length}
                    </span>
                  </div>

                  {/* Tasks in this Day Column */}
                  <div className="space-y-2 overflow-y-auto">
                    {day.tasks.map((task) => {
                      const priorityBorder =
                        task.priority === 'high'
                          ? 'border-l-2 border-l-black dark:border-l-white'
                          : task.priority === 'medium'
                          ? 'border-l-2 border-l-gray-400 dark:border-l-gray-500'
                          : 'border-l-2 border-l-transparent'

                      return (
                        <div
                          key={task.id}
                          className={`group/task relative p-2 rounded-lg border border-gray-200/90 dark:border-white/[0.08] ${
                            task.completed
                              ? 'bg-gray-50/50 dark:bg-white/[0.02] opacity-75'
                              : 'bg-white dark:bg-[#15171E] shadow-2xs hover:border-gray-400 dark:hover:border-white/[0.2]'
                          } ${priorityBorder} transition-all`}
                        >
                          <div className="flex items-start gap-2">
                            {/* Functional Accessible Interactive Checkbox Button (44x44px target) */}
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
                              className="relative -m-2.5 p-2.5 mt-0.5 rounded flex items-center justify-center shrink-0 min-w-[44px] min-h-[44px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white"
                            >
                              <span
                                aria-hidden="true"
                                className={`w-4 h-4 rounded border flex items-center justify-center transition-colors ${
                                  task.completed
                                    ? 'bg-black dark:bg-white border-black dark:border-white'
                                    : 'border-gray-400 dark:border-gray-500 hover:border-black dark:hover:border-white'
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
                                    ? 'line-through text-gray-600 dark:text-gray-400'
                                    : 'text-gray-950 dark:text-gray-100'
                                }`}
                              >
                                {task.title}
                              </p>

                              {/* Task Badges */}
                              <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
                                {task.tags?.map((tag) => (
                                  <span
                                    key={tag.name}
                                    className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-gray-100 dark:bg-white/[0.06] text-gray-600 dark:text-gray-300 border border-gray-200/80 dark:border-white/[0.08]"
                                  >
                                    {tag.name}
                                  </span>
                                ))}

                                {task.recurrence && (
                                  <span className="inline-flex items-center gap-0.5 text-[9px] font-mono text-gray-600 dark:text-gray-400">
                                    <span className="material-symbols-outlined text-[11px]" aria-hidden="true">repeat</span>
                                    {task.recurrence}
                                  </span>
                                )}

                                {task.subtasks && (
                                  <span className="inline-flex items-center gap-1 text-[9px] font-mono text-gray-600 dark:text-gray-400">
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

                    {/* Compact + Add Task Placeholder */}
                    <div className="pt-2 text-center">
                      <div className="text-[10px] font-mono text-gray-600 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200 transition-colors cursor-default">
                        + Add task (Ctrl+N / ⌘N)
                      </div>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>

          {/* Subdued Bottom Assist Note */}
          <div className="px-4 py-2 border-t border-gray-200/80 dark:border-white/[0.08] bg-gray-50/50 dark:bg-[#090A0C] text-[11px] font-mono text-gray-600 dark:text-gray-400 flex items-center justify-between">
            <span className="flex items-center gap-1.5">
              <span className="material-symbols-outlined text-[14px]" aria-hidden="true">touch_app</span>
              <span>Interactive preview with illustrative sample data • Tap checkboxes to test live velocity updates</span>
            </span>
            <span className="hidden sm:inline text-gray-600 dark:text-gray-400">Press / to search • ⌘N / Ctrl+N to add</span>
          </div>
        </div>
      </div>
    </section>
  )
}
