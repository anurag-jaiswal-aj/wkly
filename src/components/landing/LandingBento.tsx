import { motion } from 'framer-motion'

export default function LandingBento() {
  return (
    <section id="features" className="w-full py-16 sm:py-20 lg:py-24 px-4 sm:px-6 lg:px-8 max-w-6xl mx-auto border-t border-gray-200/80 dark:border-white/[0.08] transition-colors">
      <div className="text-center max-w-3xl mx-auto mb-12 sm:mb-16">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold tracking-wide uppercase bg-gray-100 dark:bg-white/[0.06] text-gray-700 dark:text-gray-300 mb-4 border border-gray-200/80 dark:border-white/[0.08]">
          <span>Engineered for Deep Work</span>
        </div>
        <h2 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight text-gray-950 dark:text-white mb-4">
          Everything you need.<br className="hidden sm:inline" /> Nothing you don't.
        </h2>
        <p className="text-base sm:text-lg text-gray-600 dark:text-gray-400 leading-relaxed">
          Wkly eliminates the cognitive overhead of traditional project tools. Five deliberate features crafted for focused execution.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-6">
        {/* Card 1: 7-Day Planning Horizon (7 cols) */}
        <motion.div
          initial={false}
          className="lg:col-span-7 rounded-2xl border border-gray-200/90 dark:border-white/[0.08] bg-white dark:bg-[#12141A] p-6 sm:p-7 flex flex-col justify-between overflow-hidden shadow-xs hover:border-gray-300 dark:hover:border-white/[0.15] transition-all"
        >
          <div>
            <div className="w-9 h-9 rounded-xl bg-black text-white dark:bg-white dark:text-black flex items-center justify-center font-bold mb-4 shadow-xs overflow-hidden shrink-0">
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">calendar_view_week</span>
            </div>
            <h3 className="text-xl font-bold text-gray-950 dark:text-white mb-2">
              The 7-Day Planning Horizon
            </h3>
            <p className="text-sm text-gray-600 dark:text-gray-400 mb-6 leading-relaxed">
              Backlogs are where tasks go to hide. Wkly limits your scope to an intentional Monday–Sunday horizon with clear daily distribution, daily velocity tracking, and zero infinite backlog stress.
            </p>
          </div>

          {/* Micro-UI Visualization: 7-day capacity distribution */}
          <div className="rounded-xl border border-gray-200/80 dark:border-white/[0.08] bg-gray-50/70 dark:bg-white/[0.02] p-4 shadow-2xs">
            <div className="flex items-center justify-between mb-3 text-xs">
              <span className="font-semibold text-gray-900 dark:text-gray-200 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
                Weekly Capacity Balance
              </span>
              <span className="text-gray-600 dark:text-gray-400 font-mono text-[11px]">24 tasks scheduled</span>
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
                  className={`rounded-lg p-2 text-center border transition-all ${
                    item.active
                      ? 'border-black dark:border-white bg-black/5 dark:bg-white/10 ring-1 ring-black dark:ring-white'
                      : 'border-gray-200/60 dark:border-white/[0.06] bg-white dark:bg-black/40'
                  }`}
                >
                  <span className={`text-[11px] font-bold block ${item.active ? 'text-black dark:text-white' : 'text-gray-600 dark:text-gray-400'}`}>
                    {item.day}
                  </span>
                  <div className="my-1.5 flex flex-col gap-0.5 items-center">
                    {Array.from({ length: 4 }).map((_, barIdx) => (
                      <span
                        key={barIdx}
                        className={`w-3.5 h-1 rounded-full ${
                          barIdx < item.count
                            ? item.active
                              ? 'bg-black dark:bg-white'
                              : 'bg-gray-400 dark:bg-gray-600'
                            : 'bg-gray-200 dark:bg-white/[0.08]'
                        }`}
                      />
                    ))}
                  </div>
                  <span className="text-[10px] font-mono font-medium text-gray-600 dark:text-gray-400">
                    {item.count}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </motion.div>

        {/* Card 2: Pomodoro Focus Mode (5 cols) */}
        <motion.div
          initial={false}
          className="lg:col-span-5 rounded-2xl border border-gray-200/90 dark:border-white/[0.08] bg-white dark:bg-[#12141A] p-6 sm:p-7 flex flex-col justify-between overflow-hidden shadow-xs hover:border-gray-300 dark:hover:border-white/[0.15] transition-all"
        >
          <div>
            <div className="w-9 h-9 rounded-xl bg-black text-white dark:bg-white dark:text-black flex items-center justify-center font-bold mb-4 shadow-xs overflow-hidden shrink-0">
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">timer</span>
            </div>
            <h3 className="text-xl font-bold text-gray-950 dark:text-white mb-2">
              Built-In Focus Mode
            </h3>
            <p className="text-sm text-gray-600 dark:text-gray-400 mb-6 leading-relaxed">
              Launch into distraction-free Pomodoro sprints for your day with a single keystroke (Ctrl+F / ⌘F). Fullscreen immersion, dedicated daily task focus, and timed interval chimes.
            </p>
          </div>

          {/* Micro-UI Visualization: Pomodoro HUD */}
          <div className="rounded-xl border border-gray-200/80 dark:border-white/[0.08] bg-gray-50/70 dark:bg-white/[0.02] p-5 shadow-2xs flex flex-col items-center text-center">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-400 mb-3 border border-emerald-300/60 dark:border-emerald-800">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
              Focus Sprint &bull; Interval 1 of 4
            </div>
            <div className="font-mono text-4xl sm:text-5xl font-extrabold tracking-tight text-gray-950 dark:text-white my-1">
              24:58
            </div>
            <p className="text-xs text-gray-600 dark:text-gray-400 font-medium truncate max-w-[240px] mb-4">
              Finalize Q3 infrastructure architecture
            </p>
            <div className="flex items-center gap-3">
              <button
                type="button"
                className="w-10 h-10 rounded-full bg-black text-white dark:bg-white dark:text-black flex items-center justify-center shadow hover:opacity-90 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white"
                aria-label="Pause focus timer"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">pause</span>
              </button>
              <button
                type="button"
                className="w-10 h-10 rounded-full border border-gray-300 dark:border-white/[0.15] text-gray-700 dark:text-gray-300 flex items-center justify-center hover:bg-gray-100 dark:hover:bg-white/[0.06] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white"
                aria-label="Skip to next interval"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">skip_next</span>
              </button>
              <div className="h-4 w-px bg-gray-200 dark:bg-white/[0.1]"></div>
              <span className="text-xs text-gray-600 dark:text-gray-400 flex items-center gap-1 font-mono">
                <span className="material-symbols-outlined text-[14px]" aria-hidden="true">timer</span>
                25m / 5m Interval
              </span>
            </div>
          </div>
        </motion.div>

        {/* Card 3: Natural Language Input Engine (5 cols) */}
        <motion.div
          initial={false}
          className="lg:col-span-5 rounded-2xl border border-gray-200/90 dark:border-white/[0.08] bg-white dark:bg-[#12141A] p-6 sm:p-7 flex flex-col justify-between overflow-hidden shadow-xs hover:border-gray-300 dark:hover:border-white/[0.15] transition-all"
        >
          <div>
            <div className="w-9 h-9 rounded-xl bg-black text-white dark:bg-white dark:text-black flex items-center justify-center font-bold mb-4 shadow-xs overflow-hidden shrink-0">
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">neurology</span>
            </div>
            <h3 className="text-xl font-bold text-gray-950 dark:text-white mb-2">
              Natural Language Quick Add
            </h3>
            <p className="text-sm text-gray-600 dark:text-gray-400 mb-6 leading-relaxed">
              Type as you think. Date tokens, specific times, and priority flags are parsed instantaneously in client memory as you type.
            </p>
          </div>

          {/* Micro-UI: Quick Add parser demo */}
          <div className="rounded-xl border border-gray-200/80 dark:border-white/[0.08] bg-gray-50/70 dark:bg-white/[0.02] p-4 shadow-2xs">
            <div className="flex items-center gap-2 px-3 py-2 rounded-lg border border-gray-300 dark:border-white/[0.15] bg-white dark:bg-black/60 mb-3 text-xs sm:text-sm font-mono text-gray-900 dark:text-gray-100">
              <span className="text-gray-400">&gt;</span>
              <span>Team sync Friday 2pm urgent</span>
              <span className="w-1.5 h-4 bg-black dark:bg-white animate-pulse"></span>
            </div>

            <div className="text-[11px] font-semibold text-gray-600 dark:text-gray-400 uppercase tracking-wider mb-2">
              Parsed Tokens
            </div>
            <div className="flex flex-wrap gap-1.5">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                <span className="material-symbols-outlined text-[13px]" aria-hidden="true">event</span>
                Friday, 2:00 PM
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium bg-red-50 dark:bg-red-950/60 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-800">
                <span className="material-symbols-outlined text-[13px]" aria-hidden="true">priority_high</span>
                High Priority
              </span>
            </div>
          </div>
        </motion.div>

        {/* Card 4: Keyboard-First Architecture (7 cols) */}
        <motion.div
          id="shortcuts"
          initial={false}
          className="lg:col-span-7 rounded-2xl border border-gray-200/90 dark:border-white/[0.08] bg-white dark:bg-[#12141A] p-6 sm:p-7 flex flex-col justify-between overflow-hidden shadow-xs hover:border-gray-300 dark:hover:border-white/[0.15] transition-all"
        >
          <div>
            <div className="w-9 h-9 rounded-xl bg-black text-white dark:bg-white dark:text-black flex items-center justify-center font-bold mb-4 shadow-xs overflow-hidden shrink-0">
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">keyboard</span>
            </div>
            <h3 className="text-xl font-bold text-gray-950 dark:text-white mb-2">
              Keyboard-First Navigation
            </h3>
            <p className="text-sm text-gray-600 dark:text-gray-400 mb-6 leading-relaxed">
              Never lift your hands from the home row. Every planning action, view toggle, and task manipulation is bound to an ergonomic shortcut.
            </p>
          </div>

          {/* Micro-UI: Keyboard shortcuts grid matching real Planner shortcuts */}
          <div className="rounded-xl border border-gray-200/80 dark:border-white/[0.08] bg-gray-50/70 dark:bg-white/[0.02] p-4 shadow-2xs">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {[
                { label: 'Create new task', keys: ['Ctrl', 'N'] },
                { label: 'Quick search', keys: ['/'] },
                { label: 'Pomodoro focus', keys: ['Ctrl', 'F'] },
                { label: 'Weekly stats', keys: ['Ctrl', 'S'] },
                { label: 'Toggle theme', keys: ['Ctrl', 'D'] },
                { label: 'Shortcuts menu', keys: ['?'] },
              ].map((item, idx) => (
                <div key={idx} className="flex flex-col justify-between p-2.5 rounded-lg border border-gray-200/60 dark:border-white/[0.06] bg-white dark:bg-black/40">
                  <span className="text-[11px] font-medium text-gray-600 dark:text-gray-400 mb-2 truncate">
                    {item.label}
                  </span>
                  <div className="flex items-center gap-1">
                    {item.keys.map((k, kIdx) => (
                      <kbd
                        key={kIdx}
                        className="px-1.5 py-0.5 text-[11px] font-mono font-semibold rounded bg-gray-100 dark:bg-white/[0.08] text-gray-900 dark:text-white border border-gray-300 dark:border-white/[0.12] shadow-2xs"
                      >
                        {k}
                      </kbd>
                    ))}
                  </div>
                </div>
              ))}
            </div>
            <p className="text-[11px] text-gray-600 dark:text-gray-400 text-center mt-3 font-mono">
              *Use ⌘ on macOS or Ctrl on Windows/Linux
            </p>
          </div>
        </motion.div>

        {/* Card 5: Subtasks, Tags & Recurrence (12 cols) */}
        <motion.div
          initial={false}
          className="col-span-1 md:col-span-2 lg:col-span-12 rounded-2xl border border-gray-200/90 dark:border-white/[0.08] bg-white dark:bg-[#12141A] p-6 sm:p-7 overflow-hidden shadow-xs hover:border-gray-300 dark:hover:border-white/[0.15] transition-all"
        >
          <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
            <div className="md:col-span-6">
              <div className="w-9 h-9 rounded-xl bg-black text-white dark:bg-white dark:text-black flex items-center justify-center font-bold mb-4 shadow-xs overflow-hidden shrink-0">
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">checklist</span>
              </div>
              <h3 className="text-xl font-bold text-gray-950 dark:text-white mb-2">
                Subtasks, Domain Tags & Intelligent Recurrence
              </h3>
              <p className="text-sm text-gray-600 dark:text-gray-400 mb-4 leading-relaxed">
                Decompose large projects into granular micro-steps. Color-coded tags organize commitments across work and life, while recurrence rules repeat automatically without cluttering future weeks in advance.
              </p>
              <div className="flex flex-wrap gap-3 text-xs">
                <span className="inline-flex items-center gap-1 text-gray-700 dark:text-gray-300 font-medium">
                  <span className="material-symbols-outlined text-[15px] text-emerald-600 dark:text-emerald-400" aria-hidden="true">check_circle</span>
                  Nested checklist progress
                </span>
                <span className="inline-flex items-center gap-1 text-gray-700 dark:text-gray-300 font-medium">
                  <span className="material-symbols-outlined text-[15px] text-blue-600 dark:text-blue-400" aria-hidden="true">repeat</span>
                  Rule-based recurrence
                </span>
              </div>
            </div>

            <div className="md:col-span-6">
              {/* Micro-UI: Interactive Task Item with Subtasks and Tags */}
              <div className="rounded-xl border border-gray-200/80 dark:border-white/[0.08] bg-gray-50/70 dark:bg-white/[0.02] p-4 sm:p-5 shadow-2xs">
                <div className="flex items-start justify-between gap-3 mb-3">
                  <div className="flex items-center gap-2.5">
                    <div className="w-4 h-4 rounded border border-gray-400 dark:border-gray-600 flex items-center justify-center">
                      <span className="w-2 h-2 rounded-xs bg-gray-400 dark:bg-gray-600"></span>
                    </div>
                    <div>
                      <h4 className="text-sm font-semibold text-gray-950 dark:text-white">
                        Phase 2 Product Design Sprint
                      </h4>
                      <div className="flex items-center gap-2 mt-0.5">
                        <span className="inline-flex items-center gap-1 text-[10px] font-mono font-medium text-purple-700 dark:text-purple-300 bg-purple-50 dark:bg-purple-950/60 px-1.5 py-0.2 rounded border border-purple-200/60 dark:border-purple-800/60">
                          #design
                        </span>
                        <span className="inline-flex items-center gap-0.5 text-[10px] font-mono text-gray-600 dark:text-gray-400">
                          <span className="material-symbols-outlined text-[12px]" aria-hidden="true">repeat</span>
                          Weekly on Wed
                        </span>
                      </div>
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-400 border border-amber-200/60 dark:border-amber-800/60">
                    MEDIUM
                  </span>
                </div>

                {/* Subtasks Progress */}
                <div className="mt-3 pt-3 border-t border-gray-200/60 dark:border-white/[0.06]">
                  <div className="flex items-center justify-between text-xs mb-1.5 text-gray-600 dark:text-gray-400">
                    <span className="font-medium text-[11px]">Subtask Progress</span>
                    <span className="font-mono text-[11px] font-bold text-gray-950 dark:text-white">2 / 3 completed (67%)</span>
                  </div>
                  <div className="w-full bg-gray-200 dark:bg-white/[0.1] h-1.5 rounded-full overflow-hidden mb-3">
                    <div className="bg-emerald-500 h-full rounded-full transition-all duration-300" style={{ width: '67%' }}></div>
                  </div>
                  <div className="space-y-1.5 text-xs">
                    <div className="flex items-center gap-2 text-gray-600 dark:text-gray-400 line-through">
                      <span className="material-symbols-outlined text-[15px] text-emerald-500" aria-hidden="true">check_box</span>
                      <span>Map user journey through registration flow</span>
                    </div>
                    <div className="flex items-center gap-2 text-gray-600 dark:text-gray-400 line-through">
                      <span className="material-symbols-outlined text-[15px] text-emerald-500" aria-hidden="true">check_box</span>
                      <span>Draft wireframes for responsive mobile preview</span>
                    </div>
                    <div className="flex items-center gap-2 text-gray-800 dark:text-gray-200 font-medium">
                      <span className="material-symbols-outlined text-[15px] text-gray-400" aria-hidden="true">check_box_outline_blank</span>
                      <span>Final design tokens review and signoff</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  )
}
