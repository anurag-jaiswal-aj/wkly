import { Link } from 'react-router-dom'
import { useTheme } from '@/hooks/useTheme'

export default function LandingFooter() {
  const currentYear = new Date().getFullYear()
  const { isDark, toggleTheme } = useTheme()

  return (
    <footer className="w-full border-t border-landing-border-default bg-landing-card dark:bg-landing-canvas py-12 sm:py-16 transition-colors">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-8 pb-10 border-b border-landing-border-default">
          {/* Brand column */}
          <div className="space-y-4">
            <div className="flex items-center gap-2.5">
              <div className="w-6 h-6 rounded-landing-control bg-black dark:bg-white text-white dark:text-black flex items-center justify-center font-bold text-xs shadow-landing-sm">
                W
              </div>
              <span className="font-semibold text-base tracking-tight text-landing-text-primary">Wkly</span>
            </div>
            <p className="landing-body-subtle text-xs text-landing-text-secondary leading-relaxed max-w-xs">
              Minimalist weekly planning application designed for deep work, clear priorities, and calm momentum.
            </p>
            <div className="landing-mono-meta text-xs text-landing-text-tertiary">
              &copy; {currentYear} Wkly. All rights reserved.
            </div>
          </div>

          {/* Product links */}
          <div>
            <h3 className="text-xs font-semibold text-landing-text-primary uppercase tracking-wider mb-3">
              Product
            </h3>
            <ul className="space-y-2 text-xs text-landing-text-secondary">
              <li>
                <a href="#preview" className="hover:text-landing-text-primary transition-colors">
                  7-Day Planner
                </a>
              </li>
              <li>
                <a href="#features" className="hover:text-landing-text-primary transition-colors">
                  Features &amp; Bento
                </a>
              </li>
              <li>
                <a href="#workflow" className="hover:text-landing-text-primary transition-colors">
                  Weekly Workflow
                </a>
              </li>
              <li>
                <a href="#shortcuts" className="hover:text-landing-text-primary transition-colors">
                  Keyboard Shortcuts
                </a>
              </li>
            </ul>
          </div>

          {/* App Navigation */}
          <div>
            <h3 className="text-xs font-semibold text-landing-text-primary uppercase tracking-wider mb-3">
              Application
            </h3>
            <nav aria-label="Footer navigation" className="flex flex-col space-y-2 text-xs text-landing-text-secondary">
              <Link to="/login" className="hover:text-landing-text-primary transition-colors">
                Sign In
              </Link>
              <Link to="/register" className="hover:text-landing-text-primary transition-colors">
                Register
              </Link>
              <Link to="/planner" className="hover:text-landing-text-primary transition-colors">
                Planner
              </Link>
            </nav>
          </div>

          {/* Preferences & System */}
          <div className="space-y-3">
            <h3 className="text-xs font-semibold text-landing-text-primary uppercase tracking-wider mb-3">
              Preferences
            </h3>
            <div>
              <button
                type="button"
                onClick={toggleTheme}
                aria-label={`Switch to ${isDark ? 'light' : 'dark'} mode`}
                className="min-h-[44px] inline-flex items-center gap-2 px-3 py-2 rounded-landing-control border border-landing-border-default text-xs font-medium text-landing-text-secondary hover:text-landing-text-primary hover:bg-landing-inset transition-colors"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  {isDark ? 'light_mode' : 'dark_mode'}
                </span>
                <span>Theme: {isDark ? 'Dark' : 'Light'}</span>
              </button>
            </div>
            <p className="landing-body-subtle text-[11px] text-landing-text-tertiary">
              Built with React 18, TypeScript, Tailwind CSS &amp; Framer Motion.
            </p>
          </div>
        </div>

        <div className="mt-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-landing-text-secondary">
          <p>
            Designed with intentional simplicity. Private by default.
          </p>
          <div className="flex items-center gap-4">
            <span className="inline-flex items-center gap-1.5 text-xs text-landing-text-primary">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
              Secure Supabase Authentication
            </span>
          </div>
        </div>
      </div>
    </footer>
  )
}
