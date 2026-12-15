import { ButtonLink } from '@/components/landing/ui/Button'

export default function LandingCTA() {
  return (
    <section
      aria-labelledby="cta-heading"
      className="w-full border-t border-landing-border-subtle bg-landing-bg transition-colors motion-reduce:transition-none"
    >
      <div className="max-w-[1440px] 2xl:max-w-[1520px] mx-auto px-4 sm:px-6 lg:px-8 xl:px-10 py-16 sm:py-20 lg:py-24">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-end">
          {/* Left column: Main statement */}
          <div className="lg:col-span-7">
            <p className="text-xs uppercase tracking-widest font-landing-mono text-landing-text-tertiary mb-4">
              Fast &bull; Focused &bull; Minimal
            </p>
            <h2
              id="cta-heading"
              className="landing-heading-xl font-bold tracking-tight text-3xl sm:text-4xl lg:text-[3.25rem] leading-[1.08] text-landing-text-primary max-w-[18ch]"
            >
              Make space for what matters this week.
            </h2>
          </div>

          {/* Right column: Conversion area */}
          <div className="lg:col-span-5">
            <p className="landing-body-subtle text-landing-text-secondary text-base sm:text-lg leading-relaxed mb-7 max-w-[46ch]">
              Experience the calm of an intentional 7-day planning horizon. Free for personal focus. No credit card required.
            </p>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
              <ButtonLink
                to="/register"
                variant="primary"
                size="lg"
                className="w-full sm:w-auto px-7"
                rightIcon={
                  <span className="material-symbols-outlined ml-1 text-[18px]" aria-hidden="true">
                    arrow_forward
                  </span>
                }
              >
                Start planning free
              </ButtonLink>

              <ButtonLink
                to="/login"
                variant="secondary"
                size="lg"
                className="w-full sm:w-auto px-7"
              >
                Sign In
              </ButtonLink>
            </div>
          </div>
        </div>

        {/* Bottom row: Reassurance strip */}
        <div className="mt-12 sm:mt-14 pt-6 border-t border-landing-border-subtle flex flex-wrap items-center justify-between gap-x-8 gap-y-3 text-xs sm:text-[13px] text-landing-text-secondary">
          <span className="inline-flex items-center gap-2">
            <span className="material-symbols-outlined text-[16px] text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true">
              check_circle
            </span>
            No credit card required
          </span>
          <span className="inline-flex items-center gap-2">
            <span className="material-symbols-outlined text-[16px] text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true">
              check_circle
            </span>
            Works offline, syncs everywhere
          </span>
          <span className="inline-flex items-center gap-2">
            <span className="material-symbols-outlined text-[16px] text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true">
              check_circle
            </span>
            Keyboard-first workflow
          </span>
        </div>
      </div>
    </section>
  )
}
