import { useState, useEffect, useRef } from 'react'

const WORKFLOW_FOCUS_SECONDS = 25 * 60

export default function LandingWorkflow() {
  const [wfRunning, setWfRunning] = useState(true)
  const [wfSecondsLeft, setWfSecondsLeft] = useState(WORKFLOW_FOCUS_SECONDS)
  const wfDeadlineRef = useRef<number | null>(Date.now() + WORKFLOW_FOCUS_SECONDS * 1000)

  useEffect(() => {
    if (!wfRunning) {
      wfDeadlineRef.current = null
      return
    }
    if (wfDeadlineRef.current === null) {
      wfDeadlineRef.current = Date.now() + wfSecondsLeft * 1000
    }
    const id = window.setInterval(() => {
      if (wfDeadlineRef.current === null) return
      const remaining = Math.max(0, Math.ceil((wfDeadlineRef.current - Date.now()) / 1000))
      setWfSecondsLeft(remaining)
      if (remaining === 0) {
        setWfRunning(false)
        wfDeadlineRef.current = null
      }
    }, 250)
    return () => window.clearInterval(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wfRunning])

  const handleWfReset = () => {
    wfDeadlineRef.current = Date.now() + WORKFLOW_FOCUS_SECONDS * 1000
    setWfSecondsLeft(WORKFLOW_FOCUS_SECONDS)
    setWfRunning(true)
  }

  const wfMins = String(Math.floor(wfSecondsLeft / 60)).padStart(2, '0')
  const wfSecs = String(wfSecondsLeft % 60).padStart(2, '0')

  const habits = [
    {
      step: '01',
      phase: 'Plan · Sun / Mon',
      title: 'Organize your week',
      description:
        'Map out your week on Sunday evening or Monday morning. Distribute priorities across Monday through Sunday with realistic daily capacity—no endless backlog guilt.',
      benefits: [
        'See Monday through Sunday side by side',
        'Balance workloads with realistic daily capacity',
        'Automate repeating weekly commitments',
        'Move unfinished tasks cleanly between days',
        'Focus on this week without backlog guilt',
      ],
    },
    {
      step: '02',
      phase: 'Structure · Ongoing',
      title: 'Prioritize your commitments',
      description:
        'Flag what matters with urgency levels, group work by domain (#work, #health, #life), and break complex projects into calm, actionable checklists.',
      benefits: [
        'Flag urgent and high-impact priorities',
        'Group work by #work, #health, or #life tags',
        'Break complex projects into actionable subtasks',
        'Distinguish completed work from pending tasks',
        'Reorder priorities cleanly as the week evolves',
      ],
    },
    {
      step: '03',
      phase: 'Execute · Daily',
      title: 'Focus and make progress',
      description:
        "Launch full-screen Pomodoro focus mode to power through today's priorities. Check off completed commitments and watch your weekly momentum build in real time.",
      benefits: [
        'Run distraction-free Pomodoro focus sessions',
        'Work through one daily priority at a time',
        'Pause, resume, or reset sprints anytime',
        'Check off tasks and subtasks in real time',
        'Track completion rate and weekly momentum',
      ],
    },
  ]

  return (
    <section
      id="workflow"
      aria-labelledby="workflow-heading"
      className="py-12 sm:py-16 lg:py-20 lg:min-h-[calc(100vh-4rem)] lg:flex lg:flex-col lg:justify-center bg-landing-bg transition-colors motion-reduce:transition-none scroll-mt-12"
    >
      <div className="w-full max-w-[1440px] 2xl:max-w-[1520px] mx-auto px-4 sm:px-6 lg:px-8 xl:px-10">
        {/* Centered section introduction */}
        <div className="text-center max-w-2xl mx-auto mb-12 sm:mb-14">
          <p className="text-xs uppercase tracking-widest font-landing-mono text-landing-text-tertiary mb-3">
            Weekly Rhythm
          </p>
          <h2
            id="workflow-heading"
            className="landing-heading-xl font-bold tracking-tight text-landing-text-primary mb-4 text-3xl sm:text-4xl lg:text-[2.75rem]"
          >
            How Wkly transforms your week
          </h2>
          <p className="landing-body-subtle text-landing-text-secondary text-base sm:text-lg leading-relaxed">
            Three simple habits that replace endless task anxiety with steady, focused progress.
          </p>
        </div>

        {/* Three equal-width open columns */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8 lg:gap-12">
          {habits.map((item, idx) => (
            <div
              key={item.step}
              className="border-t-2 border-landing-border-strong pt-6 flex flex-col"
            >
              <div className="flex items-baseline justify-between gap-3 mb-4">
                <span className="font-landing-mono text-2xl sm:text-3xl font-semibold text-landing-text-primary tabular-nums">
                  {item.step}
                </span>
                <span className="text-[11px] font-landing-mono uppercase tracking-widest text-landing-text-tertiary">
                  {item.phase}
                </span>
              </div>

              <h3 className="landing-heading-md font-semibold text-landing-text-primary mb-2.5 text-lg sm:text-xl">
                {item.title}
              </h3>
              <p className="landing-body-subtle text-landing-text-secondary text-sm sm:text-[15px] leading-relaxed mb-6">
                {item.description}
              </p>

              {/* Compact product visualization */}
              <div
                aria-hidden={idx !== 2}
                className="rounded-landing-control border border-landing-border-subtle bg-landing-inset p-4 shadow-landing-sm mb-6 min-h-[196px] flex flex-col justify-between overflow-hidden"
              >
                {idx === 0 && (
                  <>
                    <div className="flex items-center justify-between text-[11px] font-landing-mono text-landing-text-tertiary mb-2.5">
                      <span className="font-medium text-landing-text-primary">Week 43</span>
                      <span>18 / 21 capacity</span>
                    </div>
                    <div className="grid grid-cols-7 gap-1 flex-1">
                      {[
                        { d: 'M', n: 3, active: false },
                        { d: 'T', n: 3, active: false },
                        { d: 'W', n: 4, active: true },
                        { d: 'T', n: 3, active: false },
                        { d: 'F', n: 2, active: false },
                        { d: 'S', n: 2, active: false },
                        { d: 'S', n: 1, active: false },
                      ].map((day, dIdx) => (
                        <div
                          key={dIdx}
                          className={`rounded-md px-1 py-1.5 text-center border flex flex-col justify-between ${
                            day.active
                              ? 'border-landing-border-highlight bg-landing-card ring-1 ring-landing-border-strong'
                              : 'border-landing-border-subtle bg-landing-card/70'
                          }`}
                        >
                          <span
                            className={`text-[10px] font-semibold ${
                              day.active ? 'text-landing-text-primary' : 'text-landing-text-secondary'
                            }`}
                          >
                            {day.d}
                          </span>
                          <div className="my-1.5 flex flex-col gap-0.5 items-center">
                            {Array.from({ length: 4 }).map((_, bIdx) => (
                              <span
                                key={bIdx}
                                className={`w-2 h-0.5 rounded-full ${
                                  bIdx < day.n
                                    ? day.active
                                      ? 'bg-landing-text-primary'
                                      : 'bg-landing-text-secondary'
                                    : 'bg-landing-border-subtle'
                                }`}
                              />
                            ))}
                          </div>
                          <span className="text-[10px] font-landing-mono tabular-nums text-landing-text-tertiary">
                            {day.n}
                          </span>
                        </div>
                      ))}
                    </div>
                    <div className="flex items-center justify-between text-[10px] font-landing-mono text-landing-text-tertiary mt-2.5 pt-2 border-t border-landing-border-subtle">
                      <span>3 completed</span>
                      <span>15 scheduled</span>
                    </div>
                  </>
                )}

                {idx === 1 && (
                  <div className="space-y-2 my-auto">
                    <div className="rounded-md border border-landing-border-subtle border-l-[3px] border-l-red-500 dark:border-l-red-400 bg-landing-card px-2.5 py-2 flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-landing-text-primary truncate">
                        Finalize Q3 architecture
                      </span>
                      <span className="text-[10px] font-landing-mono text-landing-text-tertiary shrink-0">
                        #work · 2/3
                      </span>
                    </div>
                    <div className="rounded-md border border-landing-border-subtle border-l-[3px] border-l-amber-500 dark:border-l-amber-400 bg-landing-card px-2.5 py-2 flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-landing-text-primary truncate">
                        Review design tokens
                      </span>
                      <span className="text-[10px] font-landing-mono text-landing-text-tertiary shrink-0">
                        #design
                      </span>
                    </div>
                    <div className="rounded-md border border-landing-border-subtle border-l-[3px] border-l-emerald-500 dark:border-l-emerald-400 bg-landing-card/60 px-2.5 py-2 flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-landing-text-tertiary line-through truncate">
                        Evening 5k run
                      </span>
                      <span className="text-[10px] font-landing-mono text-landing-text-tertiary shrink-0">
                        #health · done
                      </span>
                    </div>
                  </div>
                )}

                {idx === 2 && (
                  <>
                    <div className="flex items-center justify-between text-[11px] font-landing-mono text-landing-text-tertiary">
                      <span>
                        Focus Session · {wfRunning ? '25m' : 'Paused'}
                      </span>
                      <span className="text-landing-text-primary font-medium">4 / 6 done</span>
                    </div>
                    <div className="my-2 flex flex-col items-center">
                      <div className="font-landing-mono text-3xl sm:text-4xl font-bold tracking-tight text-landing-text-primary tabular-nums">
                        {wfMins}:{wfSecs}
                      </div>
                      <p className="text-[11px] text-landing-text-secondary truncate mt-1">
                        Finalize Q3 architecture
                      </p>
                      <div className="flex items-center gap-2 mt-2">
                        <button
                          type="button"
                          onClick={() => setWfRunning((r) => !r)}
                          aria-label={wfRunning ? 'Pause timer' : 'Resume timer'}
                          className="w-7 h-7 rounded-full bg-black text-white dark:bg-white dark:text-black flex items-center justify-center hover:opacity-90 transition-opacity motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white focus-visible:ring-offset-2"
                        >
                          {wfRunning ? (
                            <svg viewBox="0 0 16 16" fill="currentColor" className="w-3.5 h-3.5" aria-hidden="true">
                              <rect x="3.5" y="3" width="3" height="10" rx="0.75" />
                              <rect x="9.5" y="3" width="3" height="10" rx="0.75" />
                            </svg>
                          ) : (
                            <svg viewBox="0 0 16 16" fill="currentColor" className="w-3.5 h-3.5 ml-0.5" aria-hidden="true">
                              <path d="M4.5 3.25a.75.75 0 0 1 1.14-.64l7.5 4.75a.75.75 0 0 1 0 1.28l-7.5 4.75A.75.75 0 0 1 4.5 12.75v-9.5Z" />
                            </svg>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={handleWfReset}
                          aria-label="Reset timer"
                          className="w-7 h-7 rounded-full border border-landing-border-strong bg-landing-card text-landing-text-secondary flex items-center justify-center hover:text-landing-text-primary transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white focus-visible:ring-offset-2"
                        >
                          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="w-3.5 h-3.5" aria-hidden="true">
                            <path d="M2.5 8a5.5 5.5 0 1 1 1.35 3.6" />
                            <path d="M2.5 4.5V8H6" />
                          </svg>
                        </button>
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      <div className="h-1.5 w-full rounded-full bg-landing-border-subtle overflow-hidden">
                        <div className="h-full w-2/3 rounded-full bg-landing-text-primary" />
                      </div>
                      <div className="flex items-center justify-between text-[10px] font-landing-mono text-landing-text-tertiary">
                        <span>Weekly momentum</span>
                        <span>67%</span>
                      </div>
                    </div>
                  </>
                )}
              </div>

              {/* Benefit list matching Pricing section conventions */}
              <ul className="space-y-2.5 text-sm text-landing-text-secondary">
                {item.benefits.map((benefit) => (
                  <li key={benefit} className="flex items-start gap-2.5">
                    <span
                      className="w-4 h-5 flex items-center justify-center shrink-0"
                      aria-hidden="true"
                    >
                      <span className="material-symbols-outlined text-[16px] leading-none text-emerald-600 dark:text-emerald-400">
                        check
                      </span>
                    </span>
                    <span className="leading-5">{benefit}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}
