import { useState, useRef, useEffect, KeyboardEvent, MouseEvent } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '@/hooks/useAuth'
import { useTheme } from '@/hooks/useTheme'
import { ButtonLink } from '@/components/landing/ui'

export default function LandingNav() {
  const { user, loading } = useAuth()
  const { isDark, toggleTheme } = useTheme()
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const menuButtonRef = useRef<HTMLButtonElement>(null)
  const drawerRef = useRef<HTMLElement>(null)

  const navLinks = [
    { name: 'Product', href: '#preview' },
    { name: 'Features', href: '#features' },
    { name: 'Workflow', href: '#workflow' },
    { name: 'Shortcuts', href: '#shortcuts' },
  ]

  // Escape key closes mobile drawer and restores focus to hamburger trigger
  useEffect(() => {
    if (!mobileMenuOpen) return
    const handleKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileMenuOpen(false)
        menuButtonRef.current?.focus()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [mobileMenuOpen])

  // Move focus to first focusable element when drawer opens
  useEffect(() => {
    if (mobileMenuOpen) {
      const firstFocusable = drawerRef.current?.querySelector<HTMLElement>('a, button')
      firstFocusable?.focus()
    }
  }, [mobileMenuOpen])

  // Focus trap inside mobile drawer
  const handleDrawerKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key !== 'Tab') return
    const focusable = drawerRef.current?.querySelectorAll<HTMLElement>('a, button')
    if (!focusable || focusable.length === 0) return
    const first = focusable[0]
    const last = focusable[focusable.length - 1]
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault()
      last.focus()
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault()
      first.focus()
    }
  }

  const handleScrollTo = (e: MouseEvent<HTMLAnchorElement>, href: string) => {
    e.preventDefault()
    setMobileMenuOpen(false)
    const target = document.querySelector(href)
    if (target) {
      const isReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      target.scrollIntoView({ behavior: isReduced ? 'auto' : 'smooth', block: 'start' })
    }
  }

  return (
    <header className="sticky top-0 z-50 w-full border-b border-landing-border-subtle bg-landing-bg/90 backdrop-blur-md transition-colors motion-reduce:transition-none">
      <div className="max-w-[1440px] 2xl:max-w-[1520px] mx-auto px-4 sm:px-6 lg:px-8 xl:px-10 h-16 flex lg:grid lg:grid-cols-[1fr_auto_1fr] items-center justify-between gap-4">
        {/* Brand: Text-Only Editorial Wordmark */}
        <div className="flex items-center">
          <Link
            to="/"
            className="text-[22px] sm:text-2xl font-bold tracking-[-0.045em] lowercase text-landing-text-primary hover:opacity-80 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white rounded-sm px-1 -mx-1 font-landing-sans"
            aria-label="Wkly Home"
          >
            wkly
          </Link>
        </div>

        {/* Centered Desktop Section Navigation */}
        <nav aria-label="Primary" className="hidden md:flex items-center justify-center gap-6">
          {navLinks.map((link) => (
            <a
              key={link.name}
              href={link.href}
              onClick={(e) => handleScrollTo(e, link.href)}
              className="text-[13px] tracking-[0.005em] text-landing-text-secondary hover:text-landing-text-primary transition-colors font-medium font-landing-sans whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white rounded-sm px-1.5 py-1"
            >
              {link.name}
            </a>
          ))}
        </nav>

        {/* Right side: Theme toggle + Auth action */}
        <div className="flex items-center gap-2 sm:gap-3 lg:justify-self-end">
          <button
            type="button"
            onClick={toggleTheme}
            className="w-9 h-9 rounded-landing-control border border-landing-border-subtle bg-landing-card/70 text-landing-text-secondary hover:text-landing-text-primary hover:border-landing-border-strong transition-colors motion-reduce:transition-none flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white"
            aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
          >
            {isDark ? (
              <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4" aria-hidden="true">
                <circle cx="10" cy="10" r="3.5" />
                <path d="M10 2.5v1.5M10 16v1.5M2.5 10H4M16 10h1.5M4.7 4.7l1.05 1.05M14.25 14.25l1.05 1.05M15.3 4.7l-1.05 1.05M5.75 14.25 4.7 15.3" />
              </svg>
            ) : (
              <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4" aria-hidden="true">
                <path d="M16.5 11.8A6.5 6.5 0 0 1 8.2 3.5a6.5 6.5 0 1 0 8.3 8.3Z" />
              </svg>
            )}
          </button>

          {/* Dynamic Auth CTA: Render public actions immediately; swap to Planner only once authenticated */}
          {!loading && user ? (
            <ButtonLink
              to="/planner"
              variant="primary"
              size="sm"
              rightIcon={
                <span className="material-symbols-outlined text-base leading-none" aria-hidden="true">
                  arrow_forward
                </span>
              }
            >
              Planner
            </ButtonLink>
          ) : (
            <div className="hidden md:flex items-center gap-2">
              <ButtonLink
                to="/login"
                variant="secondary"
                size="sm"
                className="text-landing-text-primary font-medium"
              >
                Sign In
              </ButtonLink>
              <ButtonLink
                to="/register"
                variant="primary"
                size="sm"
              >
                Get Started
              </ButtonLink>
            </div>
          )}

          {/* Mobile Menu Toggle Button */}
          <button
            ref={menuButtonRef}
            type="button"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="md:hidden min-w-[44px] min-h-[44px] p-2 rounded-landing-control text-landing-text-secondary hover:text-landing-text-primary flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white"
            aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={mobileMenuOpen}
            aria-controls="mobile-navigation-drawer"
          >
            <span className="material-symbols-outlined text-2xl" aria-hidden="true">
              {mobileMenuOpen ? 'close' : 'menu'}
            </span>
          </button>
        </div>
      </div>

      {/* Accessible Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <nav
          ref={drawerRef}
          id="mobile-navigation-drawer"
          aria-label="Mobile Navigation"
          role="dialog"
          aria-modal="true"
          onKeyDown={handleDrawerKeyDown}
          className="md:hidden border-t border-landing-border-subtle bg-landing-card dark:bg-landing-elevated shadow-landing-elevated px-4 py-3 space-y-1 transition-colors"
        >
          {navLinks.map((link) => (
            <a
              key={link.name}
              href={link.href}
              onClick={(e) => handleScrollTo(e, link.href)}
              className="min-h-[44px] flex items-center px-3 py-2 text-sm font-medium text-landing-text-secondary hover:text-landing-text-primary hover:bg-landing-inset rounded-landing-control transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white"
            >
              {link.name}
            </a>
          ))}
          <div className="pt-2 border-t border-landing-border-subtle flex flex-col gap-2">
            {user ? (
              <ButtonLink
                to="/planner"
                variant="primary"
                size="md"
                className="w-full text-center"
                onClick={() => setMobileMenuOpen(false)}
              >
                Go to Planner
              </ButtonLink>
            ) : (
              <>
                <ButtonLink
                  to="/login"
                  variant="secondary"
                  size="md"
                  className="w-full text-center"
                  onClick={() => setMobileMenuOpen(false)}
                >
                  Sign In
                </ButtonLink>
                <ButtonLink
                  to="/register"
                  variant="primary"
                  size="md"
                  className="w-full text-center"
                  onClick={() => setMobileMenuOpen(false)}
                >
                  Get Started
                </ButtonLink>
              </>
            )}
          </div>
        </nav>
      )}
    </header>
  )
}
