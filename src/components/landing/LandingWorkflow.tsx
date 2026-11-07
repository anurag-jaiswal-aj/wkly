import { motion } from 'framer-motion'

export default function LandingWorkflow() {
  const steps = [
    {
      step: '01',
      title: 'Organize your week',
      tagline: 'Scope the horizon (Monday)',
      description:
        'Set your weekly horizon on Sunday evening or Monday morning. Distribute priorities across Monday through Sunday with realistic daily capacity. No endless backlog guilt.',
      icon: 'calendar_today',
      badge: 'Step 1 &bull; Scope',
    },
    {
      step: '02',
      title: 'Prioritize your commitments',
      tagline: 'Structure & hierarchy (Midweek)',
      description:
        'Flag what matters with urgency levels, tag commitments by domain (#work, #health, #life), and break complex projects down into granular checklists.',
      icon: 'low_priority',
      badge: 'Step 2 &bull; Structure',
    },
    {
      step: '03',
      title: 'Focus and make progress',
      tagline: 'Sprint execution (Daily)',
      description:
        'Open full-screen Pomodoro focus mode to power through today\'s priorities. Check off completed commitments and track your weekly completion velocity in real time.',
      icon: 'insights',
      badge: 'Step 3 &bull; Momentum',
    },
  ]

  return (
    <section
      id="workflow"
      className="w-full py-16 sm:py-20 lg:py-24 px-4 sm:px-6 lg:px-8 max-w-6xl mx-auto border-t border-gray-200/80 dark:border-white/[0.08] overflow-hidden transition-colors"
    >
      <div className="text-center max-w-3xl mx-auto mb-12 sm:mb-16">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold tracking-wide uppercase bg-gray-100 dark:bg-white/[0.06] text-gray-700 dark:text-gray-300 mb-4 border border-gray-200/80 dark:border-white/[0.08]">
          <span>A Calm, Repeatable System</span>
        </div>
        <h2 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight text-gray-950 dark:text-white mb-4">
          How Wkly transforms your week
        </h2>
        <p className="text-base sm:text-lg text-gray-600 dark:text-gray-400 leading-relaxed">
          Three simple habits that replace endless task anxiety with steady, focused progress.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 sm:gap-8">
        {steps.map((item, idx) => (
          <motion.div
            key={idx}
            initial={false}
            className="relative rounded-2xl border border-gray-200/90 dark:border-white/[0.08] bg-white dark:bg-[#12141A] p-6 sm:p-7 flex flex-col justify-between hover:border-gray-300 dark:hover:border-white/[0.15] transition-all shadow-xs group"
          >
            <div>
              {/* Top row: step number + icon */}
              <div className="flex items-center justify-between mb-5">
                <span className="font-mono text-3xl font-extrabold text-gray-400 dark:text-gray-500 group-hover:text-black dark:group-hover:text-white transition-colors">
                  {item.step}
                </span>
                <div className="w-9 h-9 rounded-xl bg-gray-50 dark:bg-white/[0.06] border border-gray-200 dark:border-white/[0.1] flex items-center justify-center text-gray-900 dark:text-white shadow-2xs overflow-hidden shrink-0">
                  <span className="material-symbols-outlined text-[18px] select-none" aria-hidden="true">
                    {item.icon}
                  </span>
                </div>
              </div>

              <div
                className="text-[11px] font-mono font-medium text-gray-600 dark:text-gray-400 mb-2 uppercase tracking-wider"
                dangerouslySetInnerHTML={{ __html: item.badge }}
              />

              <h3 className="text-lg sm:text-xl font-bold text-gray-950 dark:text-white mb-1">
                {item.title}
              </h3>

              <div className="text-xs font-medium text-gray-600 dark:text-gray-400 mb-4">
                {item.tagline}
              </div>

              <p className="text-sm text-gray-600 dark:text-gray-400 leading-relaxed">
                {item.description}
              </p>
            </div>

            <div className="mt-8 pt-4 border-t border-gray-100 dark:border-white/[0.06] flex items-center text-xs font-medium text-gray-900 dark:text-gray-200">
              <span className="w-1.5 h-1.5 rounded-full bg-black dark:bg-white mr-2"></span>
              Built into every weekly cycle
            </div>
          </motion.div>
        ))}
      </div>
    </section>
  )
}
