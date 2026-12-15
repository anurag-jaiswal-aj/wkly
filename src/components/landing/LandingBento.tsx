import { useState, useEffect, useRef } from 'react'
import { Badge } from '@/components/landing/ui/Badge'
import { Kbd } from '@/components/landing/ui/Kbd'

const QUICK_ADD_EXAMPLES = [
  {
    priority: 'High Priority',
    variant: 'danger' as const,
    examples: [
      { prompt: 'Team sync Friday 2pm urgent', dateLabel: 'Friday, 2:00 PM' },
      { prompt: 'Submit project proposal tomorrow 10am urgent', dateLabel: 'Tomorrow, 10:00 AM' },
    ],
  },
  {
    priority: 'Medium Priority',
    variant: 'warning' as const,
    examples: [
      { prompt: 'Review design mockups Wednesday 3pm', dateLabel: 'Wednesday, 3:00 PM' },
      { prompt: 'Prepare weekly report Friday 11am', dateLabel: 'Friday, 11:00 AM' },
    ],
  },
  {
    priority: 'Low Priority',
    variant: 'success' as const,
    examples: [
      { prompt: 'Organize reading list Saturday', dateLabel: 'Saturday' },
      { prompt: 'Update personal notes Sunday evening', dateLabel: 'Sunday, 6:00 PM' },
    ],
  },
] as const

const INITIAL_SUBTASKS = [
  { id: 'st-1', label: 'Map user journey through registration flow', done: true },
  { id: 'st-2', label: 'Draft wireframes for responsive mobile preview', done: true },
  { id: 'st-3', label: 'Final design tokens review and signoff', done: false },
]

export default function LandingBento() {
  // Interactive Focus Mode demo state: auto-starts at 25:00 on every fresh load
  const [focusRunning, setFocusRunning] = useState(true)
  const [secondsLeft, setSecondsLeft] = useState(25 * 60)
  const deadlineRef = useRef<number | null>(Date.now() + 25 * 60 * 1000)

  useEffect(() => {
    if (!focusRunning) {
      deadlineRef.current = null
      return
    }
    if (deadlineRef.current === null) {
      deadlineRef.current = Date.now() + secondsLeft * 1000
    }
    const tick = () => {
      if (deadlineRef.current === null) return
      const remaining = Math.max(0, Math.ceil((deadlineRef.current - Date.now()) / 1000))
      setSecondsLeft(remaining)
      if (remaining === 0) {
        setFocusRunning(false)
        deadlineRef.current = null
      }
    }
    tick()
    const timer = window.setInterval(tick, 250)
    return () => window.clearInterval(timer)
  }, [focusRunning, secondsLeft])

  const mins = String(Math.floor(secondsLeft / 60)).padStart(2, '0')
  const secs = String(secondsLeft % 60).padStart(2, '0')

  // Interactive Quick Add demo state
  const [exampleIdx, setExampleIdx] = useState(0)
  const activeExample = QUICK_ADD_EXAMPLES[exampleIdx]

  // Interactive Subtasks demo state
  const [subtasks, setSubtasks] = useState(INITIAL_SUBTASKS)
  const doneCount = subtasks.filter((s) => s.done).length
  const pct = Math.round((doneCount / subtasks.length) * 100)

  const toggleSubtask = (id: string) => {
    setSubtasks((prev) =>
      prev.map((item) => (item.id === id ? { ...item, done: !item.done } : item))
    )
  }

  return (
    <section
      id="features"
      className="w-full py-12 sm:py-16 lg:py-20 border-t border-landing-border-subtle transition-colors scroll-mt-12"
    >
      <div className="max-w-[1440px] 2xl:max-w-[1520px] mx-auto px-4 sm:px-6 lg:px-8 xl:px-10">
        <div className="text-center max-w-2xl mx-auto mb-12 sm:mb-14">
          <p className="text-xs uppercase tracking-widest font-landing-mono text-landing-text-tertiary mb-2">
            Core Capabilities
          </p>
          <h2 className="landing-heading-xl font-bold tracking-tight text-landing-text-primary mb-4 text-3xl sm:text-4xl lg:text-[2.75rem]">
            Everything you need.<br className="hidden sm:inline" /> Nothing you don't.
          </h2>
          <p className="landing-body-subtle text-landing-text-secondary text-base sm:text-lg leading-relaxed">
            Five deliberate capabilities crafted for focused weekly execution.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-10 gap-5 sm:gap-6">
          {/* Card 1: 7-Day Planning Horizon (60% = 6/10 cols) */}
          <div className="lg:col-span-6 lg:h-full min-h-0 rounded-landing-card border border-landing-border-subtle bg-landing-card p-5 sm:p-7 flex flex-col justify-between overflow-hidden shadow-landing-card hover:border-landing-border-strong transition-all duration-200">
            <div>
              <p className="text-[11px] font-landing-mono uppercase tracking-widest text-landing-text-tertiary mb-2">
                01 · 7-Day Horizon
              </p>
              <h3 className="landing-heading-md font-semibold text-landing-text-primary mb-2 text-xl sm:text-2xl">
                The 7-Day Planning Horizon
              </h3>
              <p className="landing-body-subtle text-landing-text-secondary text-sm sm:text-[15px] mb-6 leading-relaxed max-w-[46ch]">
                Backlogs are where tasks go to hide. Wkly bounds your scope to Monday–Sunday with clear daily capacity and zero backlog guilt.
              </p>
            </div>

            {/* Micro-UI Visualization: 7-day capacity distribution */}
            <div className="rounded-landing-control border border-landing-border-subtle bg-landing-inset p-3 sm:p-4 shadow-landing-sm lg:flex-1 lg:flex lg:flex-col lg:justify-between">
              <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 mb-3 text-xs">
                <span className="font-medium text-landing-text-primary flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
                  Weekly Capacity Balance
                </span>
                <span className="text-landing-text-tertiary font-landing-mono text-[11px]">24 tasks scheduled</span>
              </div>
              <div className="grid grid-cols-7 gap-1 sm:gap-2 lg:flex-1">
                {[
                  { day: 'M', count: 3, active: false },
                  { day: 'T', count: 4, active: false },
                  { day: 'W', count: 4, active: true },
                  { day: 'T', count: 4, active: false },
                  { day: 'F', count: 3, active: false },
                  { day: 'S', count: 3, active: false },
                  { day: 'S', count: 3, active: false },
                ].map((item, idx) => (
                  <div
                    key={idx}
                    className={`rounded-landing-control px-1 py-1.5 sm:p-2 text-center border transition-all flex flex-col justify-between h-full ${
                      item.active
                        ? 'border-landing-border-highlight bg-landing-card ring-1 ring-landing-border-strong'
                        : 'border-landing-border-subtle bg-landing-card'
                    }`}
                  >
                    <span className={`text-[11px] font-semibold block ${item.active ? 'text-landing-text-primary' : 'text-landing-text-secondary'}`}>
                      {item.day}
                    </span>
                    <div className="my-1.5 flex flex-col gap-0.5 items-center">
                      {Array.from({ length: 4 }).map((_, barIdx) => (
                        <span
                          key={barIdx}
                          className={`w-2.5 sm:w-3.5 h-1 rounded-full ${
                            barIdx < item.count
                              ? item.active
                                ? 'bg-landing-text-primary'
                                : 'bg-landing-text-secondary'
                              : 'bg-landing-border-subtle'
                          }`}
                        />
                      ))}
                    </div>
                    <span className="text-[11px] font-landing-mono font-medium text-landing-text-tertiary">
                      {item.count}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Card 2: Pomodoro Focus Mode (40% = 4/10 cols) — Theme-consistent surface */}
          <div className="lg:col-span-4 lg:h-full min-h-0 rounded-landing-card border border-landing-border-subtle bg-landing-card p-5 sm:p-7 flex flex-col justify-between overflow-hidden shadow-landing-card hover:border-landing-border-strong transition-all duration-200">
            <div>
              <p className="text-[11px] font-landing-mono uppercase tracking-widest text-landing-text-tertiary mb-2">
                02 · Focus Sprint · ⌘F
              </p>
              <h3 className="landing-heading-md font-semibold text-landing-text-primary mb-2 text-xl sm:text-2xl">
                Built-In Focus Mode
              </h3>
              <p className="landing-body-subtle text-landing-text-secondary text-sm sm:text-[15px] mb-6 leading-relaxed">
                Launch distraction-free Pomodoro sprints with one keystroke. Fullscreen immersion for one task at a time.
              </p>
            </div>

            {/* Interactive Pomodoro HUD */}
            <div className="rounded-landing-control border border-landing-border-subtle bg-landing-inset p-5 flex flex-col items-center text-center shadow-landing-sm">
              <div className="font-landing-mono text-4xl sm:text-5xl font-bold tracking-tight text-landing-text-primary tabular-nums my-1">
                {mins}:{secs}
              </div>
              <p className="text-xs text-landing-text-secondary font-medium truncate max-w-[240px] mb-4">
                Finalize Q3 infrastructure architecture
              </p>
              <div className="flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => setFocusRunning((r) => !r)}
                  aria-label={focusRunning ? 'Pause focus timer' : 'Start focus timer'}
                  className="w-10 h-10 rounded-full bg-landing-text-primary text-landing-text-inverse hover:opacity-90 flex items-center justify-center shadow-landing-sm transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white"
                >
                  <span className="material-symbols-outlined text-[18px]">
                    {focusRunning ? 'pause' : 'play_arrow'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFocusRunning(false)
                    deadlineRef.current = null
                    setSecondsLeft(25 * 60)
                  }}
                  aria-label="Reset focus timer"
                  className="w-10 h-10 rounded-full border border-landing-border-strong bg-landing-card text-landing-text-primary hover:bg-landing-elevated flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white"
                >
                  <span className="material-symbols-outlined text-[18px]">replay</span>
                </button>
                <div className="h-4 w-px bg-landing-border-subtle hidden sm:block"></div>
                <span className="text-xs text-landing-text-secondary flex items-center gap-1 font-landing-mono">
                  <span className="material-symbols-outlined text-[14px]" aria-hidden="true">timer</span>
                  25m / 5m
                </span>
              </div>
            </div>
          </div>

          {/* Card 3: Natural Language Quick Add (40% = 4/10 cols) */}
          <div className="lg:col-span-4 lg:h-full min-h-0 rounded-landing-card border border-landing-border-subtle bg-landing-card p-5 sm:p-7 flex flex-col justify-between overflow-hidden shadow-landing-card hover:border-landing-border-strong transition-all duration-200">
            <div>
              <p className="text-[11px] font-landing-mono uppercase tracking-widest text-landing-text-tertiary mb-2">
                03 · Natural Parser
              </p>
              <h3 className="landing-heading-md font-semibold text-landing-text-primary mb-2 text-xl sm:text-2xl">
                Natural Language Quick Add
              </h3>
              <p className="landing-body-subtle text-landing-text-secondary text-sm sm:text-[15px] mb-3 leading-relaxed max-w-[44ch]">
                Type as you think. Dates, times, and priority flags are parsed instantaneously in client memory.
              </p>
            </div>

            {/* Interactive Quick Add parser demo */}
            <div className="rounded-landing-control border border-landing-border-subtle bg-landing-inset p-4 sm:p-5 shadow-landing-sm lg:flex-1 lg:flex lg:flex-col lg:justify-between">
              <div className="flex items-center gap-2 px-3 py-2 rounded-landing-control border border-landing-border-strong bg-landing-card mb-2.5 text-xs sm:text-sm font-landing-mono text-landing-text-primary overflow-x-auto whitespace-nowrap">
                <span className="text-landing-text-muted shrink-0">&gt;</span>
                <span>{activeExample.examples[0].prompt}</span>
                <span className="w-1.5 h-4 bg-landing-text-primary animate-pulse motion-reduce:animate-none shrink-0"></span>
              </div>

              <div className="space-y-1.5 mb-2.5">
                {activeExample.examples.map((item, idx) => (
                  <div
                    key={idx}
                    className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded-landing-control border border-landing-border-subtle bg-landing-card/80 text-xs"
                  >
                    <span className="font-landing-mono text-[11px] text-landing-text-primary truncate max-w-[180px] sm:max-w-[200px]">
                      {item.prompt}
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-landing-badge text-[10px] font-medium border bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/20">
                        <span className="leading-4">{item.dateLabel}</span>
                      </span>
                      <Badge variant={activeExample.variant} size="sm">
                        {activeExample.priority}
                      </Badge>
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-end gap-2">
                <div className="flex items-center gap-1">
                  {QUICK_ADD_EXAMPLES.map((group, i) => (
                    <button
                      key={group.priority}
                      type="button"
                      onClick={() => setExampleIdx(i)}
                      aria-label={`Try ${group.priority} examples`}
                      className={`px-2 py-1 rounded text-[11px] font-landing-mono transition-colors ${
                        exampleIdx === i
                          ? 'bg-landing-card text-landing-text-primary border border-landing-border-strong font-medium'
                          : 'text-landing-text-tertiary hover:text-landing-text-primary'
                      }`}
                    >
                      #{i + 1}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Card 4: Keyboard-First Navigation (60% = 6/10 cols) — Open Command List */}
          <div
            id="shortcuts"
            className="lg:col-span-6 lg:h-full min-h-0 rounded-landing-card border border-landing-border-subtle bg-landing-card p-5 sm:p-7 flex flex-col justify-between overflow-hidden shadow-landing-card hover:border-landing-border-strong transition-all duration-200 scroll-mt-12"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2 mb-6">
              <div>
                <p className="text-[11px] font-landing-mono uppercase tracking-widest text-landing-text-tertiary mb-2">
                  04 · Keyboard-First
                </p>
                <h3 className="landing-heading-md font-semibold text-landing-text-primary text-xl sm:text-2xl">
                  Keyboard-First Navigation
                </h3>
              </div>
              <span className="text-[11px] font-landing-mono text-landing-text-tertiary">
                ⌘ on macOS · Ctrl on Win/Linux
              </span>
            </div>

            <div className="divide-y divide-landing-border-subtle border-t border-landing-border-subtle">
              {[
                { label: 'Create new task', keys: ['Ctrl', 'N'] },
                { label: 'Quick search', keys: ['/'] },
                { label: 'Pomodoro focus mode', keys: ['Ctrl', 'F'] },
                { label: 'Weekly stats & velocity', keys: ['Ctrl', 'S'] },
                { label: 'Shortcuts menu', keys: ['?'] },
              ].map((item, idx) => (
                <div
                  key={idx}
                  className="py-2.5 flex items-center justify-between gap-3"
                >
                  <span className="text-xs sm:text-sm font-medium text-landing-text-secondary">
                    {item.label}
                  </span>
                  <div className="flex items-center gap-1 shrink-0">
                    {item.keys.map((k, kIdx) => (
                      <Kbd key={kIdx} size="sm">
                        {k}
                      </Kbd>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Card 5: Subtasks, Tags & Recurrence (Full width 10/10 cols) */}
          <div className="md:col-span-2 lg:col-span-10 rounded-landing-card border border-landing-border-subtle bg-landing-card p-5 sm:p-7 grid grid-cols-1 lg:grid-cols-[calc(60%+24px)_1fr] gap-6 items-center overflow-hidden shadow-landing-card hover:border-landing-border-strong transition-all duration-200">
            <div>
              <p className="text-[11px] font-landing-mono uppercase tracking-widest text-landing-text-tertiary mb-2">
                05 · Structure &amp; Recurrence
              </p>
              <h3 className="landing-heading-md font-semibold text-landing-text-primary mb-2 text-xl sm:text-2xl">
                Break work down without clutter
              </h3>
              <p className="landing-body-subtle text-landing-text-secondary text-sm sm:text-[15px] leading-relaxed mb-5 lg:max-w-[765px]">
                Decompose larger commitments into interactive checklists, organize with domain tags, and automate weekly routines without crowding future weeks.
              </p>
              <ul className="space-y-2.5 text-sm text-landing-text-secondary">
                {[
                  'Break complex projects into manageable steps',
                  'Keep related work organized with domain tags',
                  'Track progress without losing sight of the bigger goal',
                ].map((benefit) => (
                  <li key={benefit} className="flex items-start gap-2.5">
                    <span
                      className="w-4 h-5 flex items-center justify-center shrink-0"
                      aria-hidden="true"
                    >
                      <span className="material-symbols-outlined text-[16px] leading-none text-emerald-600 dark:text-emerald-400">
                        check
                      </span>
                    </span>
                    <span className="leading-5">{benefit}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Interactive Subtask & Recurrence Preview */}
            <div className="rounded-landing-control border border-landing-border-subtle bg-landing-inset p-4 sm:p-5 shadow-landing-sm">
              <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
                <div>
                  <div className="text-sm font-semibold text-landing-text-primary">
                    Phase 2 Product Design Sprint
                  </div>
                  <div className="flex flex-wrap items-center gap-2 mt-1.5">
                    <span className="text-[11px] font-medium px-2 py-0.5 rounded-landing-badge bg-purple-500/10 text-purple-700 dark:text-purple-300 border border-purple-500/20">
                      #design
                    </span>
                    <span className="inline-flex items-center gap-1 text-[11px] font-landing-mono text-landing-text-tertiary">
                      <span className="material-symbols-outlined text-[13px]" aria-hidden="true">repeat</span>
                      Weekly on Wed
                    </span>
                  </div>
                </div>
                <Badge variant="warning" size="sm" className="uppercase tracking-wider font-landing-mono">
                  Medium
                </Badge>
              </div>

              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span className="font-medium text-landing-text-secondary">Subtask Progress</span>
                  <span className="font-landing-mono font-semibold text-landing-text-primary">
                    {doneCount} / {subtasks.length} completed ({pct}%)
                  </span>
                </div>
                <div className="w-full h-1.5 bg-landing-card rounded-full overflow-hidden border border-landing-border-subtle">
                  <div
                    className="h-full bg-emerald-500 rounded-full transition-all duration-300"
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <div className="pt-1 space-y-2">
                  {subtasks.map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => toggleSubtask(st.id)}
                      className="w-full flex items-center gap-2.5 text-left text-xs sm:text-[13px] py-1 rounded hover:bg-landing-card/60 px-1.5 -mx-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white"
                    >
                      <span
                        className={`w-4 h-4 rounded-sm flex items-center justify-center shrink-0 border transition-colors ${
                          st.done
                            ? 'bg-emerald-500 border-emerald-500 text-white'
                            : 'border-landing-border-strong bg-landing-card'
                        }`}
                      >
                        {st.done && (
                          <span className="material-symbols-outlined text-[12px]" aria-hidden="true">
                            check
                          </span>
                        )}
                      </span>
                      <span
                        className={
                          st.done
                            ? 'line-through text-landing-text-tertiary'
                            : 'text-landing-text-primary font-medium'
                        }
                      >
                        {st.label}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
