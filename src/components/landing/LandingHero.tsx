import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import { useAuth } from '@/hooks/useAuth'

export default function LandingHero() {
  const { user } = useAuth()

  const handleScrollToPreview = (e: React.MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault()
    const target = document.querySelector('#preview')
    if (target) {
      const isReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      target.scrollIntoView({ behavior: isReduced ? 'auto' : 'smooth', block: 'start' })
    }
  }

  return (
    <section id="hero" className="relative overflow-hidden pt-12 pb-12 sm:pt-16 sm:pb-16 lg:pt-20 lg:pb-20">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 text-center flex flex-col items-center">
        {/* Eyebrow Pill Badge */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3 }}
          className="inline-flex items-center gap-2.5 px-3.5 py-1.5 rounded-full text-xs font-medium border border-gray-200 dark:border-white/[0.1] bg-gray-50/80 dark:bg-white/[0.04] text-gray-700 dark:text-gray-300 mb-6 sm:mb-8 backdrop-blur-sm"
        >
          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" aria-hidden="true" />
          <span>Intentional weekly planning for deep work</span>
          <span className="text-gray-400 dark:text-gray-600" aria-hidden="true">•</span>
          <span className="text-gray-600 dark:text-gray-400 font-mono text-[11px]">7-Day Horizon</span>
        </motion.div>

        {/* Confident Editorial Display Headline */}
        <motion.h1
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: 0.05 }}
          className="text-4xl sm:text-6xl md:text-7xl font-bold tracking-tight text-gray-950 dark:text-white leading-[1.04] max-w-4xl mx-auto"
        >
          Make space for what matters.
          <span className="block text-2xl sm:text-4xl md:text-5xl font-light text-gray-600 dark:text-gray-400 mt-3 sm:mt-4 tracking-normal">
            Plan your week with{' '}
            <span className="font-normal text-gray-950 dark:text-gray-100">
              calm precision
            </span>
            .
          </span>
        </motion.h1>

        {/* Subhead Narrative */}
        <motion.p
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: 0.1 }}
          className="mt-6 sm:mt-8 text-base sm:text-lg md:text-xl text-gray-600 dark:text-gray-400 max-w-2xl mx-auto leading-relaxed"
        >
          Wkly helps you plan your week, prioritize what matters, and turn scattered commitments into focused daily progress. Escape the endless backlog.
        </motion.p>

        {/* Action Button Row */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: 0.15 }}
          className="mt-8 sm:mt-10 flex flex-col sm:flex-row items-center justify-center gap-3 w-full sm:w-auto"
        >
          {user ? (
            <Link
              to="/planner"
              className="w-full sm:w-auto min-h-[48px] inline-flex items-center justify-center gap-2 px-8 py-3.5 rounded-xl text-sm font-semibold bg-black text-white hover:bg-gray-800 dark:bg-white dark:text-black dark:hover:bg-gray-200 shadow-md hover:shadow-lg transition-all active:scale-[0.98]"
            >
              <span>Go to your Planner</span>
              <span className="material-symbols-outlined text-lg leading-none" aria-hidden="true">
                arrow_forward
              </span>
            </Link>
          ) : (
            <>
              <Link
                to="/register"
                className="w-full sm:w-auto min-h-[48px] inline-flex items-center justify-center gap-2 px-8 py-3.5 rounded-xl text-sm font-semibold bg-black text-white hover:bg-gray-800 dark:bg-white dark:text-black dark:hover:bg-gray-200 shadow-md hover:shadow-lg transition-all active:scale-[0.98]"
              >
                <span>Start planning free</span>
                <span className="material-symbols-outlined text-lg leading-none" aria-hidden="true">
                  arrow_forward
                </span>
              </Link>
              <a
                href="#preview"
                onClick={handleScrollToPreview}
                className="w-full sm:w-auto min-h-[48px] inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl text-sm font-semibold border border-gray-300 dark:border-white/[0.15] text-gray-800 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-white/[0.06] transition-colors"
              >
                <span>Explore the Planner</span>
                <span className="material-symbols-outlined text-base leading-none text-gray-600 dark:text-gray-400" aria-hidden="true">
                  expand_more
                </span>
              </a>
              <Link
                to="/login"
                className="hidden sm:inline-flex items-center justify-center min-h-[48px] px-6 py-3.5 rounded-xl text-sm font-semibold text-gray-700 dark:text-gray-300 hover:text-black dark:hover:text-white transition-colors"
              >
                Sign In
              </Link>
            </>
          )}
        </motion.div>

        {/* Factual Trust Statement */}
        <motion.p
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.4, delay: 0.2 }}
          className="mt-6 text-xs text-gray-600 dark:text-gray-400"
        >
          100% free to use • No credit card required • Zero tracking scripts
        </motion.p>

        {/* Feature Highlight Pills */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.4, delay: 0.25 }}
          className="mt-10 sm:mt-12 flex flex-wrap items-center justify-center gap-x-6 gap-y-2.5 text-xs font-medium text-gray-600 dark:text-gray-400"
        >
          <span className="flex items-center gap-1.5">
            <span className="material-symbols-outlined text-base text-gray-800 dark:text-gray-200" aria-hidden="true">check</span>
            Keyboard-first navigation
          </span>
          <span className="flex items-center gap-1.5">
            <span className="material-symbols-outlined text-base text-gray-800 dark:text-gray-200" aria-hidden="true">check</span>
            Natural language input
          </span>
          <span className="flex items-center gap-1.5">
            <span className="material-symbols-outlined text-base text-gray-800 dark:text-gray-200" aria-hidden="true">check</span>
            Subtasks &amp; tags
          </span>
          <span className="flex items-center gap-1.5">
            <span className="material-symbols-outlined text-base text-gray-800 dark:text-gray-200" aria-hidden="true">check</span>
            Built-in Pomodoro focus mode
          </span>
        </motion.div>
      </div>
    </section>
  )
}
