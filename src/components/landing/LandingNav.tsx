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
    <header className="sticky top-0 z-50 w-full border-b border-landing-border-default bg-landing-overlay backdrop-blur-md transition-colors">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
        {/* Brand */}
        <div className="flex items-center gap-3">
          <Link
            to="/"
            className="flex items-center gap-2.5 text-landing-text-primary font-semibold text-base tracking-tight hover:opacity-90 transition-opacity group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white rounded-landing-control p-1 -m-1"
            aria-label="Wkly Home"
          >
            <div className="w-7 h-7 rounded-landing-badge bg-black text-white dark:bg-white dark:text-black flex items-center justify-center font-bold text-xs shadow-landing-sm transition-transform group-hover:scale-105">
              W
            </div>
            <span className="font-semibold tracking-tight text-base font-landing-sans">Wkly</span>
          </Link>
        </div>

        {/* Desktop Navigation Links */}
        <nav aria-label="Main Navigation" className="hidden md:flex items-center gap-1">
          {navLinks.map((link) => (
            <a
              key={link.name}
              href={link.href}
              onClick={(e) => handleScrollTo(e, link.href)}
              className="px-3 py-1.5 text-sm font-medium text-landing-text-secondary hover:text-landing-text-primary rounded-landing-control hover:bg-landing-inset transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white"
            >
              {link.name}
            </a>
          ))}
        </nav>

        {/* Right side: Theme toggle + Auth action */}
        <div className="flex items-center gap-2 sm:gap-3">
          <button
            type="button"
            onClick={toggleTheme}
            className="min-w-[44px] min-h-[44px] p-2.5 rounded-landing-control text-landing-text-secondary hover:text-landing-text-primary hover:bg-landing-inset transition-colors flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white"
            aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
          >
            <span className="material-symbols-outlined text-xl leading-none" aria-hidden="true">
              {isDark ? 'light_mode' : 'dark_mode'}
            </span>
          </button>

          {/* Dynamic Auth CTA */}
          {loading ? (
            <div className="h-9 w-24 bg-landing-inset animate-pulse rounded-landing-control" />
          ) : user ? (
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
            <div className="hidden sm:flex items-center gap-2">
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
          className="md:hidden border-t border-landing-border-subtle bg-landing-canvas px-4 py-3 space-y-2 transition-colors"
        >
          {navLinks.map((link) => (
            <a
              key={link.name}
              href={link.href}
              onClick={(e) => handleScrollTo(e, link.href)}
              className="block px-3 py-2 text-sm font-medium text-landing-text-secondary hover:text-landing-text-primary hover:bg-landing-inset rounded-landing-control transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white"
            >
              {link.name}
            </a>
          ))}
          <div className="pt-2 border-t border-landing-border-subtle flex flex-col gap-2">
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
          </div>
        </nav>
      )}
    </header>
  )
}
