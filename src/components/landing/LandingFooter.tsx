import { ButtonLink } from '@/components/landing/ui/Button'

export default function LandingFooter() {
  return (
    <footer
      id="footer"
      aria-labelledby="footer-cta-heading"
      className="w-full border-t border-landing-border-subtle bg-landing-bg transition-colors motion-reduce:transition-none scroll-mt-12"
    >
      <div className="max-w-[1440px] 2xl:max-w-[1520px] mx-auto px-4 sm:px-6 lg:px-8 xl:px-10 pt-14 sm:pt-16 lg:pt-20 pb-8 sm:pb-10">
        {/* Upper area: Editorial CTA */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
          <div className="lg:col-span-7">
            <p className="text-xs uppercase tracking-widest font-landing-mono text-landing-text-tertiary mb-4">
              Fast &bull; Focused &bull; Minimal
            </p>
            <h2
              id="footer-cta-heading"
              className="landing-heading-xl font-bold tracking-tight text-3xl sm:text-4xl lg:text-[3.25rem] leading-[1.08] text-landing-text-primary max-w-[18ch]"
            >
              Make space for what matters this week.
            </h2>
          </div>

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

        {/* Lower area: 2-column, 2-row brand & metadata grid */}
        <div className="mt-10 sm:mt-12 pt-8 border-t border-landing-border-subtle grid grid-cols-1 sm:grid-cols-2 gap-y-3 sm:gap-x-8 items-center">
          <div className="text-lg font-bold tracking-tight text-landing-text-primary">
            wkly
          </div>

          <span className="sm:justify-self-end inline-flex items-center gap-2 text-xs text-landing-text-tertiary">
            <span className="w-2 h-2 rounded-full bg-emerald-500" aria-hidden="true" />
            Private by default.
          </span>

          <p className="text-sm text-landing-text-secondary leading-relaxed max-w-md">
            Minimalist weekly planning designed for deep work, clear priorities, and calm momentum.
          </p>

          <span className="sm:justify-self-end text-xs text-landing-text-tertiary">
            &copy; 2026 Wkly. All rights reserved.
          </span>
        </div>
      </div>
    </footer>
  )
}
