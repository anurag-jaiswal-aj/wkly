import { MouseEvent } from 'react'
import { motion } from 'framer-motion'
import { useAuth } from '@/hooks/useAuth'
import { Badge, ButtonLink } from '@/components/landing/ui'

export default function LandingHero() {
  const { user } = useAuth()

  const handleScrollToPreview = (e: MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault()
    const target = document.querySelector('#preview')
    if (target) {
      const isReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      target.scrollIntoView({ behavior: isReduced ? 'auto' : 'smooth', block: 'start' })
    }
  }

  return (
    <section id="hero" className="relative overflow-hidden pt-10 pb-8 sm:pt-14 sm:pb-12 lg:pt-16 lg:pb-14">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 text-center flex flex-col items-center">
        {/* Eyebrow Pill Badge */}
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3 }}
          className="mb-5 sm:mb-6"
        >
          <Badge variant="default" size="md" dot pulse className="font-landing-sans">
            <span>Intentional weekly planning for deep work</span>
            <span className="text-landing-text-muted mx-1" aria-hidden="true">•</span>
            <span className="text-gray-600 dark:text-gray-400 font-mono text-[11px]">7-Day Horizon</span>
          </Badge>
        </motion.div>

        {/* Display Headline */}
        <motion.h1
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: 0.05 }}
          className="landing-display text-4xl sm:text-6xl md:text-7xl font-bold tracking-tight text-landing-text-primary leading-[1.06] max-w-4xl mx-auto"
        >
          Make space for what matters.
          <span className="block text-2xl sm:text-4xl md:text-5xl font-light text-landing-text-secondary mt-3 tracking-normal font-landing-sans">
            Plan your week with{' '}
            <span className="font-semibold text-landing-text-primary">
              calm precision
            </span>
            .
          </span>
        </motion.h1>

        {/* Subhead Narrative */}
        <motion.p
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: 0.1 }}
          className="mt-5 sm:mt-6 text-base sm:text-lg text-landing-text-secondary max-w-2xl mx-auto leading-relaxed font-landing-sans"
        >
          Wkly gives you a clear 7-day horizon to prioritize commitments and focus on daily execution. Escape the endless backlog.
        </motion.p>

        {/* Action Button Row */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: 0.15 }}
          className="mt-7 sm:mt-8 flex flex-col sm:flex-row items-center justify-center gap-3 w-full sm:w-auto"
        >
          {user ? (
            <ButtonLink
              to="/planner"
              variant="primary"
              size="lg"
              className="w-full sm:w-auto"
              rightIcon={
                <span className="material-symbols-outlined text-lg leading-none" aria-hidden="true">
                  arrow_forward
                </span>
              }
            >
              Go to your Planner
            </ButtonLink>
          ) : (
            <>
              <ButtonLink
                to="/register"
                variant="primary"
                size="lg"
                className="w-full sm:w-auto"
                rightIcon={
                  <span className="material-symbols-outlined text-lg leading-none" aria-hidden="true">
                    arrow_forward
                  </span>
                }
              >
                Start planning free
              </ButtonLink>
              <ButtonLink
                href="#preview"
                onClick={handleScrollToPreview}
                variant="secondary"
                size="lg"
                className="w-full sm:w-auto"
                rightIcon={
                  <span className="material-symbols-outlined text-base leading-none text-landing-text-secondary" aria-hidden="true">
                    arrow_downward
                  </span>
                }
              >
                Explore the Planner
              </ButtonLink>
              <ButtonLink
                to="/login"
                variant="outline"
                size="lg"
                className="hidden sm:inline-flex text-landing-text-primary font-medium border-landing-border-strong hover:bg-landing-inset shadow-landing-sm"
              >
                Sign In
              </ButtonLink>
            </>
          )}
        </motion.div>

        {/* Factual Trust Statement */}
        <motion.p
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.4, delay: 0.2 }}
          className="mt-5 text-xs text-landing-text-secondary font-medium font-landing-sans"
        >
          No credit card required • Designed for focused weekly execution
        </motion.p>

        {/* Feature Highlight Pills */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.4, delay: 0.25 }}
          className="mt-8 sm:mt-10 flex flex-wrap items-center justify-center gap-2.5 text-xs font-medium text-landing-text-primary font-landing-sans"
        >
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-landing-card border border-landing-border-default shadow-landing-sm">
            <span className="material-symbols-outlined text-[15px] text-emerald-600 dark:text-emerald-400 font-bold" aria-hidden="true">check</span>
            Keyboard-first navigation
          </span>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-landing-card border border-landing-border-default shadow-landing-sm">
            <span className="material-symbols-outlined text-[15px] text-emerald-600 dark:text-emerald-400 font-bold" aria-hidden="true">check</span>
            Natural language input
          </span>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-landing-card border border-landing-border-default shadow-landing-sm">
            <span className="material-symbols-outlined text-[15px] text-emerald-600 dark:text-emerald-400 font-bold" aria-hidden="true">check</span>
            Subtasks &amp; tags
          </span>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-landing-card border border-landing-border-default shadow-landing-sm">
            <span className="material-symbols-outlined text-[15px] text-emerald-600 dark:text-emerald-400 font-bold" aria-hidden="true">check</span>
            Built-in Pomodoro focus mode
          </span>
        </motion.div>
      </div>
    </section>
  )
}
