import { Badge } from '@/components/landing/ui/Badge'
import { Kbd } from '@/components/landing/ui/Kbd'

export default function LandingBento() {
  return (
    <section
      id="features"
      className="w-full py-16 sm:py-20 lg:py-24 px-4 sm:px-6 lg:px-8 max-w-6xl mx-auto border-t border-landing-border-subtle transition-colors"
    >
      <div className="text-center max-w-3xl mx-auto mb-12 sm:mb-16">
        <Badge variant="secondary" size="sm" dot className="mb-4">
          Engineered for Deep Work
        </Badge>
        <h2 className="landing-heading-xl font-bold tracking-tight text-landing-text-primary mb-4 text-3xl sm:text-4xl lg:text-5xl">
          Everything you need.<br className="hidden sm:inline" /> Nothing you don't.
        </h2>
        <p className="landing-body-subtle text-landing-text-secondary text-base sm:text-lg leading-relaxed">
          Wkly eliminates the cognitive overhead of traditional project tools. Five deliberate features crafted for focused execution.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-5 sm:gap-6">
        {/* Card 1: 7-Day Planning Horizon (7 cols) */}
        <div className="lg:col-span-7 rounded-landing-card border border-landing-border-subtle bg-landing-card p-6 sm:p-7 flex flex-col justify-between overflow-hidden shadow-landing-card hover:border-landing-border-strong transition-all duration-200">
          <div>
            <div className="w-8 h-8 rounded-landing-control bg-landing-inset border border-landing-border-subtle flex items-center justify-center text-landing-text-primary font-bold mb-4 shadow-landing-sm shrink-0">
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">calendar_view_week</span>
            </div>
            <h3 className="landing-heading-md font-semibold text-landing-text-primary mb-2 text-xl">
              The 7-Day Planning Horizon
            </h3>
            <p className="landing-body-subtle text-landing-text-secondary text-sm mb-6 leading-relaxed">
              Backlogs are where tasks go to hide. Wkly limits your scope to an intentional Monday–Sunday horizon with clear daily distribution, daily velocity tracking, and zero infinite backlog stress.
            </p>
          </div>

          {/* Micro-UI Visualization: 7-day capacity distribution */}
          <div className="rounded-landing-control border border-landing-border-subtle bg-landing-inset p-4 shadow-landing-sm">
            <div className="flex items-center justify-between mb-3 text-xs">
              <span className="font-medium text-landing-text-primary flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
                Weekly Capacity Balance
              </span>
              <span className="text-landing-text-tertiary font-landing-mono text-[11px]">24 tasks scheduled</span>
            </div>
            <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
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
                  className={`rounded-landing-control p-2 text-center border transition-all ${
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
                        className={`w-3.5 h-1 rounded-full ${
                          barIdx < item.count
                            ? item.active
                              ? 'bg-landing-text-primary'
                              : 'bg-landing-text-secondary'
                            : 'bg-landing-border-subtle'
                        }`}
                      />
                    ))}
                  </div>
                  <span className="text-[10px] font-landing-mono font-medium text-landing-text-tertiary">
                    {item.count}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Card 2: Pomodoro Focus Mode (5 cols) */}
        <div className="lg:col-span-5 rounded-landing-card border border-landing-border-subtle bg-landing-card p-6 sm:p-7 flex flex-col justify-between overflow-hidden shadow-landing-card hover:border-landing-border-strong transition-all duration-200">
          <div>
            <div className="w-8 h-8 rounded-landing-control bg-landing-inset border border-landing-border-subtle flex items-center justify-center text-landing-text-primary font-bold mb-4 shadow-landing-sm shrink-0">
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">timer</span>
            </div>
            <h3 className="landing-heading-md font-semibold text-landing-text-primary mb-2 text-xl">
              Built-In Focus Mode
            </h3>
            <p className="landing-body-subtle text-landing-text-secondary text-sm mb-6 leading-relaxed">
              Launch into distraction-free Pomodoro sprints for your day with a single keystroke (Ctrl+F / ⌘F). Fullscreen immersion, dedicated daily task focus, and timed interval chimes.
            </p>
          </div>

          {/* Micro-UI Visualization: Pomodoro HUD */}
          <div className="rounded-landing-control border border-landing-border-subtle bg-landing-inset p-5 shadow-landing-sm flex flex-col items-center text-center">
            <Badge variant="success" size="sm" dot pulse className="mb-3">
              Focus Sprint &bull; Interval 1 of 4
            </Badge>
            <div className="font-landing-mono text-4xl sm:text-5xl font-bold tracking-tight text-landing-text-primary my-1">
              24:58
            </div>
            <p className="text-xs text-landing-text-secondary font-medium truncate max-w-[240px] mb-4">
              Finalize Q3 infrastructure architecture
            </p>
            <div className="flex items-center gap-3">
              <div
                className="w-9 h-9 rounded-full bg-landing-text-primary text-landing-card flex items-center justify-center shadow-landing-sm select-none"
                aria-hidden="true"
              >
                <span className="material-symbols-outlined text-[16px]">pause</span>
              </div>
              <div
                className="w-9 h-9 rounded-full border border-landing-border-strong text-landing-text-primary flex items-center justify-center select-none"
                aria-hidden="true"
              >
                <span className="material-symbols-outlined text-[16px]">skip_next</span>
              </div>
              <div className="h-4 w-px bg-landing-border-subtle"></div>
              <span className="text-xs text-landing-text-secondary flex items-center gap-1 font-landing-mono">
                <span className="material-symbols-outlined text-[14px]" aria-hidden="true">timer</span>
                25m / 5m Interval
              </span>
            </div>
          </div>
        </div>

        {/* Card 3: Natural Language Input Engine (5 cols) */}
        <div className="lg:col-span-5 rounded-landing-card border border-landing-border-subtle bg-landing-card p-6 sm:p-7 flex flex-col justify-between overflow-hidden shadow-landing-card hover:border-landing-border-strong transition-all duration-200">
          <div>
            <div className="w-8 h-8 rounded-landing-control bg-landing-inset border border-landing-border-subtle flex items-center justify-center text-landing-text-primary font-bold mb-4 shadow-landing-sm shrink-0">
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">neurology</span>
            </div>
            <h3 className="landing-heading-md font-semibold text-landing-text-primary mb-2 text-xl">
              Natural Language Quick Add
            </h3>
            <p className="landing-body-subtle text-landing-text-secondary text-sm mb-6 leading-relaxed">
              Type as you think. Date tokens, specific times, and priority flags are parsed instantaneously in client memory as you type.
            </p>
          </div>

          {/* Micro-UI: Quick Add parser demo */}
          <div className="rounded-landing-control border border-landing-border-subtle bg-landing-inset p-4 shadow-landing-sm">
            <div className="flex items-center gap-2 px-3 py-2 rounded-landing-control border border-landing-border-strong bg-landing-card mb-3 text-xs sm:text-sm font-landing-mono text-landing-text-primary">
              <span className="text-landing-text-muted">&gt;</span>
              <span>Team sync Friday 2pm urgent</span>
              <span className="w-1.5 h-4 bg-landing-text-primary animate-pulse motion-reduce:animate-none"></span>
            </div>

            <div className="text-[11px] font-semibold text-landing-text-tertiary uppercase tracking-wider mb-2">
              Parsed Tokens
            </div>
            <div className="flex flex-wrap gap-1.5">
              <Badge
                variant="info"
                size="sm"
                leftIcon={<span className="material-symbols-outlined text-[13px]" aria-hidden="true">event</span>}
              >
                Friday, 2:00 PM
              </Badge>
              <Badge
                variant="danger"
                size="sm"
                leftIcon={<span className="material-symbols-outlined text-[13px]" aria-hidden="true">priority_high</span>}
              >
                High Priority
              </Badge>
            </div>
          </div>
        </div>

        {/* Card 4: Keyboard-First Architecture (7 cols) */}
        <div
          id="shortcuts"
          className="lg:col-span-7 rounded-landing-card border border-landing-border-subtle bg-landing-card p-6 sm:p-7 flex flex-col justify-between overflow-hidden shadow-landing-card hover:border-landing-border-strong transition-all duration-200"
        >
          <div>
            <div className="w-8 h-8 rounded-landing-control bg-landing-inset border border-landing-border-subtle flex items-center justify-center text-landing-text-primary font-bold mb-4 shadow-landing-sm shrink-0">
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">keyboard</span>
            </div>
            <h3 className="landing-heading-md font-semibold text-landing-text-primary mb-2 text-xl">
              Keyboard-First Navigation
            </h3>
            <p className="landing-body-subtle text-landing-text-secondary text-sm mb-6 leading-relaxed">
              Never lift your hands from the home row. Every planning action, view toggle, and task manipulation is bound to an ergonomic shortcut.
            </p>
          </div>

          {/* Micro-UI: Keyboard shortcuts grid matching real Planner shortcuts */}
          <div className="rounded-landing-control border border-landing-border-subtle bg-landing-inset p-4 shadow-landing-sm">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {[
                { label: 'Create new task', keys: ['Ctrl', 'N'] },
                { label: 'Quick search', keys: ['/'] },
                { label: 'Pomodoro focus', keys: ['Ctrl', 'F'] },
                { label: 'Weekly stats', keys: ['Ctrl', 'S'] },
                { label: 'Toggle theme', keys: ['Ctrl', 'D'] },
                { label: 'Shortcuts menu', keys: ['?'] },
              ].map((item, idx) => (
                <div
                  key={idx}
                  className="flex flex-col justify-between p-2.5 rounded-landing-control border border-landing-border-subtle bg-landing-card"
                >
                  <span className="text-[11px] font-medium text-landing-text-secondary mb-2 truncate">
                    {item.label}
                  </span>
                  <div className="flex items-center gap-1">
                    {item.keys.map((k, kIdx) => (
                      <Kbd key={kIdx} size="sm">
                        {k}
                      </Kbd>
                    ))}
                  </div>
                </div>
              ))}
            </div>
            <p className="text-[11px] text-landing-text-tertiary text-center mt-3 font-landing-mono">
              *Use ⌘ on macOS or Ctrl on Windows/Linux
            </p>
          </div>
        </div>

        {/* Card 5: Subtasks, Tags & Recurrence (12 cols) */}
        <div className="col-span-1 md:col-span-2 lg:col-span-12 rounded-landing-card border border-landing-border-subtle bg-landing-card p-6 sm:p-7 overflow-hidden shadow-landing-card hover:border-landing-border-strong transition-all duration-200">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
            <div className="md:col-span-6">
              <div className="w-8 h-8 rounded-landing-control bg-landing-inset border border-landing-border-subtle flex items-center justify-center text-landing-text-primary font-bold mb-4 shadow-landing-sm shrink-0">
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">checklist</span>
              </div>
              <h3 className="landing-heading-md font-semibold text-landing-text-primary mb-2 text-xl">
                Subtasks, Domain Tags & Intelligent Recurrence
              </h3>
              <p className="landing-body-subtle text-landing-text-secondary text-sm mb-4 leading-relaxed">
                Decompose large projects into granular micro-steps. Color-coded tags organize commitments across work and life, while recurrence rules repeat automatically without cluttering future weeks in advance.
              </p>
              <div className="flex flex-wrap gap-3 text-xs">
                <span className="inline-flex items-center gap-1 text-landing-text-primary font-medium">
                  <span className="material-symbols-outlined text-[15px] text-emerald-600 dark:text-emerald-400" aria-hidden="true">check_circle</span>
                  Nested checklist progress
                </span>
                <span className="inline-flex items-center gap-1 text-landing-text-primary font-medium">
                  <span className="material-symbols-outlined text-[15px] text-sky-600 dark:text-sky-400" aria-hidden="true">repeat</span>
                  Rule-based recurrence
                </span>
              </div>
            </div>

            <div className="md:col-span-6">
              {/* Micro-UI: Interactive Task Item with Subtasks and Tags */}
              <div className="rounded-landing-control border border-landing-border-subtle bg-landing-inset p-4 sm:p-5 shadow-landing-sm">
                <div className="flex items-start justify-between gap-3 mb-3">
                  <div className="flex items-center gap-2.5">
                    <div className="w-4 h-4 rounded border border-landing-border-strong flex items-center justify-center">
                      <span className="w-2 h-2 rounded-xs bg-landing-text-muted"></span>
                    </div>
                    <div>
                      <h4 className="text-sm font-semibold text-landing-text-primary">
                        Phase 2 Product Design Sprint
                      </h4>
                      <div className="flex items-center gap-2 mt-0.5">
                        <span className="inline-flex items-center gap-1 text-[10px] font-landing-mono font-medium text-purple-700 dark:text-purple-300 bg-purple-50 dark:bg-purple-950/60 px-1.5 py-0.5 rounded border border-purple-200/60 dark:border-purple-800/60">
                          #design
                        </span>
                        <span className="inline-flex items-center gap-0.5 text-[10px] font-landing-mono text-landing-text-tertiary">
                          <span className="material-symbols-outlined text-[12px]" aria-hidden="true">repeat</span>
                          Weekly on Wed
                        </span>
                      </div>
                    </div>
                  </div>
                  <Badge variant="warning" size="sm" className="font-landing-mono font-semibold">
                    MEDIUM
                  </Badge>
                </div>

                {/* Subtasks Progress */}
                <div className="mt-3 pt-3 border-t border-landing-border-subtle">
                  <div className="flex items-center justify-between text-xs mb-1.5 text-landing-text-secondary">
                    <span className="font-medium text-[11px]">Subtask Progress</span>
                    <span className="font-landing-mono text-[11px] font-bold text-landing-text-primary">2 / 3 completed (67%)</span>
                  </div>
                  <div className="w-full bg-landing-card h-1.5 rounded-full overflow-hidden mb-3 border border-landing-border-subtle">
                    <div className="bg-emerald-500 h-full rounded-full transition-all duration-300" style={{ width: '67%' }}></div>
                  </div>
                  <div className="space-y-1.5 text-xs">
                    <div className="flex items-center gap-2 text-landing-text-secondary line-through">
                      <span className="material-symbols-outlined text-[15px] text-emerald-500" aria-hidden="true">check_box</span>
                      <span>Map user journey through registration flow</span>
                    </div>
                    <div className="flex items-center gap-2 text-landing-text-secondary line-through">
                      <span className="material-symbols-outlined text-[15px] text-emerald-500" aria-hidden="true">check_box</span>
                      <span>Draft wireframes for responsive mobile preview</span>
                    </div>
                    <div className="flex items-center gap-2 text-landing-text-primary font-medium">
                      <span className="material-symbols-outlined text-[15px] text-landing-text-muted" aria-hidden="true">check_box_outline_blank</span>
                      <span>Final design tokens review and signoff</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
