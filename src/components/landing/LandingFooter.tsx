import { Link } from 'react-router-dom'
import { useTheme } from '@/hooks/useTheme'

export default function LandingFooter() {
  const currentYear = new Date().getFullYear()
  const { isDark, toggleTheme } = useTheme()

  return (
    <footer className="w-full border-t border-gray-200/80 dark:border-white/[0.08] bg-white dark:bg-[#090A0C] py-12 sm:py-16 transition-colors">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-8 pb-10 border-b border-gray-100 dark:border-white/[0.06]">
          {/* Brand column */}
          <div className="space-y-4">
            <div className="flex items-center gap-2.5">
              <div className="w-6 h-6 rounded-md bg-black dark:bg-white text-white dark:text-black flex items-center justify-center font-bold text-xs shadow-2xs">
                W
              </div>
              <span className="font-bold text-base tracking-tight text-gray-950 dark:text-white">Wkly</span>
            </div>
            <p className="text-xs text-gray-600 dark:text-gray-400 leading-relaxed max-w-xs">
              Minimalist weekly planning application designed for deep work, clear priorities, and calm momentum.
            </p>
            <div className="text-xs text-gray-600 dark:text-gray-400">
              &copy; {currentYear} Wkly. All rights reserved.
            </div>
          </div>

          {/* Product links */}
          <div>
            <h3 className="text-xs font-semibold text-gray-950 dark:text-white uppercase tracking-wider mb-3">
              Product
            </h3>
            <ul className="space-y-2 text-xs text-gray-600 dark:text-gray-400">
              <li>
                <a href="#preview" className="hover:text-black dark:hover:text-white transition-colors">
                  7-Day Planner
                </a>
              </li>
              <li>
                <a href="#features" className="hover:text-black dark:hover:text-white transition-colors">
                  Features &amp; Bento
                </a>
              </li>
              <li>
                <a href="#workflow" className="hover:text-black dark:hover:text-white transition-colors">
                  Weekly Workflow
                </a>
              </li>
              <li>
                <a href="#shortcuts" className="hover:text-black dark:hover:text-white transition-colors">
                  Keyboard Shortcuts
                </a>
              </li>
            </ul>
          </div>

          {/* App Navigation */}
          <div>
            <h3 className="text-xs font-semibold text-gray-950 dark:text-white uppercase tracking-wider mb-3">
              Application
            </h3>
            <nav aria-label="Footer navigation" className="flex flex-col space-y-2 text-xs text-gray-600 dark:text-gray-400">
              <Link to="/login" className="hover:text-black dark:hover:text-white transition-colors">
                Sign In
              </Link>
              <Link to="/register" className="hover:text-black dark:hover:text-white transition-colors">
                Register
              </Link>
              <Link to="/planner" className="hover:text-black dark:hover:text-white transition-colors">
                Planner
              </Link>
            </nav>
          </div>

          {/* System & Settings */}
          <div className="space-y-3">
            <h3 className="text-xs font-semibold text-gray-950 dark:text-white uppercase tracking-wider mb-3">
              Preferences
            </h3>
            <div>
              <button
                type="button"
                onClick={toggleTheme}
                aria-label={`Switch to ${isDark ? 'light' : 'dark'} mode`}
                className="min-h-[44px] inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-gray-200 dark:border-white/[0.1] text-xs font-medium text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-white/[0.06] transition-colors"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  {isDark ? 'light_mode' : 'dark_mode'}
                </span>
                <span>Theme: {isDark ? 'Dark' : 'Light'}</span>
              </button>
            </div>
            <p className="text-[11px] text-gray-600 dark:text-gray-400">
              Built with React 18, TypeScript, Tailwind CSS &amp; Framer Motion.
            </p>
          </div>
        </div>

        <div className="mt-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-gray-600 dark:text-gray-400">
          <p>
            Designed with intentional simplicity. Zero tracking scripts. No ad networks. Private by default.
          </p>
          <div className="flex items-center gap-4">
            <span className="inline-flex items-center gap-1.5 text-xs text-gray-700 dark:text-gray-300">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
              Secure Supabase Authentication
            </span>
          </div>
        </div>
      </div>
    </footer>
  )
}
