import { Badge } from '@/components/landing/ui/Badge'
import { ButtonLink } from '@/components/landing/ui/Button'

interface PlanItem {
  name: string
  status: string
  price: string
  positioning: string
  features: string[]
  available: boolean
}

const PLANS: PlanItem[] = [
  {
    name: 'Free',
    status: 'AVAILABLE NOW',
    price: '₹0',
    positioning: 'For personal weekly planning',
    available: true,
    features: [
      '7-day weekly planner',
      'Task creation and management',
      'Priorities, subtasks and tags',
      'Recurring tasks',
      'Focus / Pomodoro mode',
      'Keyboard-first navigation',
      'Basic progress tracking',
    ],
  },
  {
    name: 'Plus',
    status: 'PLANNED',
    price: '₹___',
    positioning: 'For more structured productivity',
    available: false,
    features: [
      'Everything in Free',
      'Advanced planning views and filters',
      'Custom planning templates',
      'Deeper productivity insights',
      'Extended task history',
      'Calendar integrations',
      'More flexible organization',
    ],
  },
  {
    name: 'Pro',
    status: 'PLANNED',
    price: '₹___',
    positioning: 'For advanced productivity and control',
    available: false,
    features: [
      'Everything in Plus',
      'Advanced productivity analytics',
      'Automated recurring workflows',
      'Multi-project planning',
      'Advanced reports and exports',
      'Customizable productivity workflows',
      'Advanced planning controls',
    ],
  },
]

export default function LandingPricing() {
  return (
    <section
      id="pricing"
      className="w-full py-12 sm:py-16 lg:py-20 border-t border-landing-border-subtle transition-colors scroll-mt-12"
    >
      <div className="max-w-[1440px] 2xl:max-w-[1520px] mx-auto px-4 sm:px-6 lg:px-8 xl:px-10">
        <div className="text-center max-w-2xl mx-auto mb-10 sm:mb-12">
          <p className="text-xs uppercase tracking-widest font-landing-mono text-landing-text-tertiary mb-2">
            SIMPLE, TRANSPARENT PRICING
          </p>
          <h2 className="landing-heading-xl font-bold tracking-tight text-landing-text-primary mb-4 text-3xl sm:text-4xl lg:text-[2.75rem]">
            Start free. Plan with clarity.
          </h2>
          <p className="landing-body-subtle text-landing-text-secondary text-base sm:text-lg leading-relaxed">
            Wkly is currently free to use. We&apos;re building a sustainable subscription experience for the future, with clear pricing and no surprises.
          </p>
        </div>

        {/* Current-free availability banner */}
        <div className="max-w-5xl mx-auto mb-6 sm:mb-8 rounded-landing-window border border-landing-border-strong bg-landing-card p-6 sm:p-8 shadow-landing-card flex flex-col md:flex-row md:items-center md:justify-between gap-6">
          <div className="max-w-xl">
            <Badge variant="success" size="sm" dot className="mb-3">
              Currently free
            </Badge>
            <h3 className="landing-heading-md font-semibold text-landing-text-primary text-xl sm:text-2xl mb-2">
              Full weekly planning, free today
            </h3>
            <p className="landing-body-subtle text-landing-text-secondary text-sm sm:text-[15px] leading-relaxed">
              Explore Wkly and use its available planning features without a subscription payment today.
            </p>
          </div>
          <div className="shrink-0">
            <ButtonLink
              to="/register"
              variant="primary"
              size="lg"
              className="w-full md:w-auto px-7"
              rightIcon={
                <span className="material-symbols-outlined ml-1 text-[18px]" aria-hidden="true">
                  arrow_forward
                </span>
              }
            >
              Start planning free
            </ButtonLink>
          </div>
        </div>

        {/* Three-plan presentation */}
        <div className="max-w-5xl mx-auto grid grid-cols-1 md:grid-cols-3 gap-5 sm:gap-6">
          {PLANS.map((plan) => (
            <div
              key={plan.name}
              className={`rounded-landing-card border p-6 sm:p-7 flex flex-col transition-colors ${
                plan.available
                  ? 'border-landing-border-strong bg-landing-card shadow-landing-card'
                  : 'border-landing-border-subtle bg-landing-inset/70'
              }`}
            >
              <div className="flex items-center justify-between gap-2 mb-3">
                <h3 className="landing-heading-md font-semibold text-landing-text-primary text-xl">
                  {plan.name}
                </h3>
                <Badge
                  variant={plan.available ? 'success' : 'secondary'}
                  size="sm"
                  dot={plan.available}
                  className="font-landing-mono tracking-wider shrink-0"
                >
                  {plan.status}
                </Badge>
              </div>

              <div className="mb-2">
                <span className="font-landing-mono text-3xl sm:text-4xl font-bold tracking-tight text-landing-text-primary tabular-nums">
                  {plan.price}
                </span>
              </div>

              <p className="text-sm text-landing-text-secondary md:min-h-[2.5rem] mb-5 pb-4 border-b border-landing-border-subtle">
                {plan.positioning}
              </p>

              <p className="text-[11px] font-landing-mono uppercase tracking-widest text-landing-text-tertiary mb-3">
                {plan.available ? 'Included today' : 'Proposed capabilities'}
              </p>

              <ul className="space-y-2.5 text-sm text-landing-text-secondary">
                {plan.features.map((feat) => (
                  <li key={feat} className="flex items-start gap-2.5">
                    <span
                      className="w-4 h-5 flex items-center justify-center shrink-0"
                      aria-hidden="true"
                    >
                      {plan.available ? (
                        <span className="material-symbols-outlined text-[16px] leading-none text-emerald-600 dark:text-emerald-400">
                          check
                        </span>
                      ) : (
                        <span className="w-2.5 h-[1.5px] rounded-full bg-emerald-600 dark:bg-emerald-400" />
                      )}
                    </span>
                    <span className="leading-5">{feat}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <p className="max-w-5xl mx-auto mt-6 text-center text-xs text-landing-text-tertiary">
          Plus and Pro are planned for a future release. Pricing and final feature availability will be announced once confirmed.
        </p>
      </div>
    </section>
  )
}
