import { Badge } from '@/components/landing/ui/Badge'
import { ButtonLink } from '@/components/landing/ui/Button'

export default function LandingCTA() {
  return (
    <section className="w-full py-16 sm:py-20 lg:py-24 px-4 sm:px-6 lg:px-8 max-w-6xl mx-auto overflow-hidden transition-colors">
      <div className="rounded-2xl border border-landing-border-strong bg-landing-card dark:bg-landing-elevated text-landing-text-primary p-8 sm:p-12 lg:p-16 text-center relative overflow-hidden shadow-landing-elevated">
        {/* Subtle restrained decorative background glow */}
        <div
          className="absolute -top-24 -right-24 w-64 h-64 rounded-full bg-emerald-500/[0.04] blur-3xl pointer-events-none"
          aria-hidden="true"
        />
        <div
          className="absolute -bottom-24 -left-24 w-64 h-64 rounded-full bg-sky-500/[0.04] blur-3xl pointer-events-none"
          aria-hidden="true"
        />

        <div className="relative z-10 max-w-2xl mx-auto">
          <Badge variant="secondary" size="sm" dot className="mb-6">
            Fast &bull; Focused &bull; Minimal
          </Badge>

          <h2 className="landing-heading-xl font-bold tracking-tight mb-4 text-3xl sm:text-4xl lg:text-5xl leading-tight text-landing-text-primary">
            Make space for what matters this week.
          </h2>

          <p className="landing-body-subtle text-landing-text-secondary text-base sm:text-lg leading-relaxed mb-8">
            Experience the calm of an intentional 7-day planning horizon. Free for personal focus. No credit card required.
          </p>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
            <ButtonLink
              to="/register"
              variant="primary"
              size="lg"
              className="w-full sm:w-auto px-8"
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
              className="w-full sm:w-auto px-8"
            >
              Sign In
            </ButtonLink>
          </div>

          <div className="mt-8 flex flex-wrap items-center justify-center gap-6 text-xs text-landing-text-tertiary">
            <span className="flex items-center gap-1.5">
              <span className="material-symbols-outlined text-[16px] text-emerald-500" aria-hidden="true">
                check_circle
              </span>
              No credit card required
            </span>
            <span className="flex items-center gap-1.5">
              <span className="material-symbols-outlined text-[16px] text-emerald-500" aria-hidden="true">
                check_circle
              </span>
              Instant client-side interactions
            </span>
            <span className="flex items-center gap-1.5">
              <span className="material-symbols-outlined text-[16px] text-emerald-500" aria-hidden="true">
                check_circle
              </span>
              Real-time cloud sync across tabs
            </span>
          </div>
        </div>
      </div>
    </section>
  )
}
