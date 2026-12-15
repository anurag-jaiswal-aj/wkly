import { useState, useEffect, useRef } from 'react'

export interface TimelineSection {
  step: string
  id: string
  label: string
}

const TIMELINE_SECTIONS: TimelineSection[] = [
  { step: '01', id: 'hero', label: 'Overview' },
  { step: '02', id: 'preview', label: '7-Day Planner' },
  { step: '03', id: 'features', label: 'Capabilities' },
  { step: '04', id: 'workflow', label: 'Weekly Rhythm' },
  { step: '05', id: 'pricing', label: 'Pricing' },
  { step: '06', id: 'footer', label: 'Start Your Week' },
]

export default function LandingTimeline() {
  const [activeId, setActiveId] = useState<string>(() => {
    if (typeof window !== 'undefined' && window.location.hash) {
      const hash = window.location.hash.slice(1)
      if (TIMELINE_SECTIONS.some((s) => s.id === hash)) return hash
    }
    return 'hero'
  })
  const [showFloatingRail, setShowFloatingRail] = useState(false)

  const navRef = useRef<HTMLElement | null>(null)
  const itemRefs = useRef<Record<string, HTMLAnchorElement | null>>({})

  useEffect(() => {
    const elements = TIMELINE_SECTIONS.map((s) => document.getElementById(s.id)).filter(
      (el): el is HTMLElement => el !== null
    )
    if (elements.length === 0) return

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)
        if (visible.length > 0) {
          setActiveId(visible[0].target.id)
        }
      },
      { rootMargin: '-28% 0px -58% 0px', threshold: 0 }
    )

    elements.forEach((el) => observer.observe(el))
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    const navEl = navRef.current
    if (!navEl) return

    const railObserver = new IntersectionObserver(
      ([entry]) => {
        setShowFloatingRail(!entry.isIntersecting && entry.boundingClientRect.top < 0)
      },
      { threshold: 0 }
    )

    railObserver.observe(navEl)
    return () => railObserver.disconnect()
  }, [])

  useEffect(() => {
    const syncFromHash = () => {
      const hash = window.location.hash.slice(1)
      if (TIMELINE_SECTIONS.some((s) => s.id === hash)) {
        setActiveId(hash)
      }
    }
    window.addEventListener('hashchange', syncFromHash)
    window.addEventListener('popstate', syncFromHash)
    return () => {
      window.removeEventListener('hashchange', syncFromHash)
      window.removeEventListener('popstate', syncFromHash)
    }
  }, [])

  const handleClick = (e: React.MouseEvent<HTMLAnchorElement>, id: string) => {
    const target = document.getElementById(id)
    if (!target) return
    e.preventDefault()

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches

    target.scrollIntoView({
      behavior: prefersReduced ? 'auto' : 'smooth',
      block: 'start',
    })
    setActiveId(id)
    window.history.pushState(null, '', `#${id}`)
  }

  return (
    <>
      <nav
        ref={navRef}
        aria-label="Page sections"
        className="pt-6 pb-2 border-t border-landing-border-subtle"
      >
        <ol className="relative flex lg:grid lg:grid-cols-6 gap-2 lg:gap-0 overflow-x-auto snap-x snap-mandatory pb-1 -mx-1 px-1">
          {TIMELINE_SECTIONS.map((section, idx) => {
            const isActive = activeId === section.id
            const isLast = idx === TIMELINE_SECTIONS.length - 1

            return (
              <li
                key={section.id}
                className="relative shrink-0 min-w-[112px] lg:min-w-0 snap-center flex-1"
              >
                {!isLast && (
                  <span
                    aria-hidden="true"
                    className="hidden lg:block absolute top-3.5 left-[calc(50%+16px)] right-[calc(-50%+16px)] h-px bg-landing-border-strong"
                  />
                )}

                <a
                  ref={(el) => {
                    itemRefs.current[section.id] = el
                  }}
                  href={`#${section.id}`}
                  onClick={(e) => handleClick(e, section.id)}
                  aria-current={isActive ? 'location' : undefined}
                  className="group relative z-10 flex flex-col items-center text-center gap-2 py-1 px-2 rounded-landing-control focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white focus-visible:ring-offset-2"
                >
                  <span
                    className={`w-7 h-7 rounded-full border text-[11px] font-landing-mono tabular-nums flex items-center justify-center transition-colors motion-reduce:transition-none ${
                      isActive
                        ? 'bg-black text-white border-black dark:bg-white dark:text-black dark:border-white font-semibold ring-4 ring-black/10 dark:ring-white/15'
                        : 'bg-landing-bg border-landing-border-strong text-landing-text-tertiary group-hover:border-landing-text-primary group-hover:text-landing-text-primary'
                    }`}
                  >
                    {section.step}
                  </span>
                  <span
                    className={`text-xs font-landing-sans whitespace-nowrap transition-colors motion-reduce:transition-none ${
                      isActive
                        ? 'font-semibold text-landing-text-primary'
                        : 'font-medium text-landing-text-secondary group-hover:text-landing-text-primary'
                    }`}
                  >
                    {section.label}
                  </span>
                </a>
              </li>
            )
          })}
        </ol>
      </nav>

      {/* Vertical right-side numbered rail when horizontal timeline scrolls out of view */}
      {showFloatingRail && (
        <nav
          aria-label="Section progress"
          className="hidden lg:flex fixed right-4 xl:right-6 top-1/2 -translate-y-1/2 z-40 flex-col items-center"
        >
          <ol className="flex flex-col items-center gap-2">
            {TIMELINE_SECTIONS.map((section, idx) => {
              const isActive = activeId === section.id
              const isLast = idx === TIMELINE_SECTIONS.length - 1

              return (
                <li key={section.id} className="relative flex flex-col items-center">
                  <a
                    href={`#${section.id}`}
                    onClick={(e) => handleClick(e, section.id)}
                    aria-label={`${section.step} ${section.label}`}
                    aria-current={isActive ? 'location' : undefined}
                    title={`${section.step} · ${section.label}`}
                    className={`w-7 h-7 rounded-full border text-[11px] font-landing-mono tabular-nums flex items-center justify-center transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white focus-visible:ring-offset-2 ${
                      isActive
                        ? 'bg-black text-white border-black dark:bg-white dark:text-black dark:border-white font-semibold ring-4 ring-black/10 dark:ring-white/15'
                        : 'bg-landing-bg/90 backdrop-blur-sm border-landing-border-strong text-landing-text-tertiary hover:border-landing-text-primary hover:text-landing-text-primary'
                    }`}
                  >
                    {section.step}
                  </a>
                  {!isLast && (
                    <span
                      aria-hidden="true"
                      className="w-px h-2 bg-landing-border-strong mt-2"
                    />
                  )}
                </li>
              )
            })}
          </ol>
        </nav>
      )}
    </>
  )
}
