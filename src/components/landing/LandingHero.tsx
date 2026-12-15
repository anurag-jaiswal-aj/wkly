import { motion, useReducedMotion } from 'framer-motion'
import { ButtonLink } from '@/components/landing/ui'
import HeroPlannerPreview from '@/components/landing/HeroPlannerPreview'
import LandingTimeline from '@/components/landing/LandingTimeline'
import { useAuth } from '@/hooks/useAuth'

export default function LandingHero() {
  const shouldReduceMotion = useReducedMotion()
  const { user, loading } = useAuth()
  const isAuthenticated = !loading && Boolean(user)

  return (
    <section id="hero" className="relative overflow-hidden pt-8 pb-10 sm:pt-10 sm:pb-12 lg:min-h-[calc(100svh-4rem)] lg:flex lg:flex-col lg:pt-0 lg:pb-8">
      <div className="max-w-[1440px] 2xl:max-w-[1520px] w-full mx-auto px-4 sm:px-6 lg:px-8 xl:px-10 flex-1 flex flex-col gap-8 lg:gap-0">
        {/* Upper Section: 50:50 Two-Column Grid */}
          <div className="my-auto grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-8 lg:gap-10 xl:gap-12 items-center">
          {/* Left Region: Editorial Statement & Action Group */}
          <div className="text-left flex flex-col items-start">
            {/* Display Headline */}
            <motion.h1
              initial={shouldReduceMotion ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={shouldReduceMotion ? { duration: 0 } : { duration: 0.4, delay: 0.05 }}
              className="landing-display text-4xl sm:text-5xl lg:text-[4rem] xl:text-[4.75rem] font-bold tracking-tight text-landing-text-primary leading-[1.01]"
            >
              Take <span className="text-red-600 dark:text-red-500">control</span> of your week.
              <span className="block text-xl sm:text-2xl lg:text-[2rem] xl:text-[2.375rem] font-light text-landing-text-secondary mt-3 sm:mt-4 tracking-tight font-landing-sans">
                Not just your{' '}
                <span className="font-semibold text-landing-text-primary">
                  to-do list
                </span>
                .
              </span>
            </motion.h1>

            {/* Supporting Description */}
            <motion.p
              initial={shouldReduceMotion ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={shouldReduceMotion ? { duration: 0 } : { duration: 0.4, delay: 0.1 }}
              className="mt-4 sm:mt-5 text-base sm:text-lg lg:text-[1.25rem] text-landing-text-secondary max-w-xl leading-relaxed font-landing-sans"
            >
              Bring your priorities, plans, and daily tasks into one clear view. Spend less time managing your workload and more time making meaningful progress.
            </motion.p>

            {/* Single Hero CTA */}
            <motion.div
              initial={shouldReduceMotion ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={shouldReduceMotion ? { duration: 0 } : { duration: 0.4, delay: 0.2 }}
              className="mt-6"
            >
              <ButtonLink
                to={isAuthenticated ? '/planner' : '/register'}
                variant="primary"
                size="lg"
                rightIcon={
                  <span className="material-symbols-outlined text-lg leading-none" aria-hidden="true">
                    arrow_forward
                  </span>
                }
              >
                {isAuthenticated ? 'Go to your Planner' : 'Start planning free'}
              </ButtonLink>
            </motion.div>
          </div>

          {/* Right Region: Authentic Compact Interactive Wkly Planner Preview */}
          <motion.div
            initial={shouldReduceMotion ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={shouldReduceMotion ? { duration: 0 } : { duration: 0.45, delay: 0.12 }}
            className="w-full"
            aria-label="Wkly 7-day planner preview"
          >
            <HeroPlannerPreview />
          </motion.div>
        </div>

        {/* Bottom Anchored Capability Bar */}
        <LandingTimeline />
      </div>
    </section>
  )
}
