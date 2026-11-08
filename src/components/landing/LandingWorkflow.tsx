import { Badge } from '@/components/landing/ui/Badge'

export default function LandingWorkflow() {
  const steps = [
    {
      step: '01',
      title: 'Organize your week',
      tagline: 'Scope the horizon (Monday)',
      description:
        'Set your weekly horizon on Sunday evening or Monday morning. Distribute priorities across Monday through Sunday with realistic daily capacity. No endless backlog guilt.',
      icon: 'calendar_today',
      badge: 'Step 1 • Scope',
    },
    {
      step: '02',
      title: 'Prioritize your commitments',
      tagline: 'Structure & hierarchy (Midweek)',
      description:
        'Flag what matters with urgency levels, tag commitments by domain (#work, #health, #life), and break complex projects down into granular checklists.',
      icon: 'low_priority',
      badge: 'Step 2 • Structure',
    },
    {
      step: '03',
      title: 'Focus and make progress',
      tagline: 'Sprint execution (Daily)',
      description:
        'Open full-screen Pomodoro focus mode to power through today\'s priorities. Check off completed commitments and track your weekly completion velocity in real time.',
      icon: 'insights',
      badge: 'Step 3 • Momentum',
    },
  ]

  return (
    <section
      id="workflow"
      className="w-full py-16 sm:py-20 lg:py-24 px-4 sm:px-6 lg:px-8 max-w-6xl mx-auto border-t border-landing-border-subtle overflow-hidden transition-colors"
    >
      <div className="text-center max-w-3xl mx-auto mb-12 sm:mb-16">
        <Badge variant="secondary" size="sm" dot className="mb-4">
          A Calm, Repeatable System
        </Badge>
        <h2 className="landing-heading-xl font-bold tracking-tight text-landing-text-primary mb-4 text-3xl sm:text-4xl lg:text-5xl">
          How Wkly transforms your week
        </h2>
        <p className="landing-body-subtle text-landing-text-secondary text-base sm:text-lg leading-relaxed">
          Three simple habits that replace endless task anxiety with steady, focused progress.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 sm:gap-8">
        {steps.map((item, idx) => (
          <div
            key={idx}
            className="relative rounded-landing-card border border-landing-border-subtle bg-landing-card p-6 sm:p-7 flex flex-col justify-between hover:border-landing-border-strong transition-all duration-200 shadow-landing-card group"
          >
            <div>
              {/* Top row: step number + icon */}
              <div className="flex items-center justify-between mb-5">
                <span className="font-landing-mono text-3xl font-bold text-landing-text-secondary group-hover:text-landing-text-primary transition-colors">
                  {item.step}
                </span>
                <div className="w-8 h-8 rounded-landing-control bg-landing-inset border border-landing-border-subtle flex items-center justify-center text-landing-text-primary shadow-landing-sm shrink-0">
                  <span className="material-symbols-outlined text-[18px] select-none" aria-hidden="true">
                    {item.icon}
                  </span>
                </div>
              </div>

              <Badge variant="default" size="sm" className="mb-2 uppercase tracking-wider font-landing-mono">
                {item.badge}
              </Badge>

              <h3 className="landing-heading-md font-semibold text-landing-text-primary mb-1 text-lg sm:text-xl">
                {item.title}
              </h3>

              <div className="landing-mono-meta text-xs font-medium text-landing-text-tertiary mb-4">
                {item.tagline}
              </div>

              <p className="landing-body-subtle text-landing-text-secondary text-sm leading-relaxed">
                {item.description}
              </p>
            </div>

            <div className="mt-8 pt-4 border-t border-landing-border-subtle flex items-center text-xs font-medium text-landing-text-secondary">
              <span className="w-1.5 h-1.5 rounded-full bg-landing-text-primary mr-2 shrink-0"></span>
              Built into every weekly cycle
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}
