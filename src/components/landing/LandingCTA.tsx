import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'

export default function LandingCTA() {
  return (
    <section className="w-full py-16 sm:py-20 lg:py-24 px-4 sm:px-6 lg:px-8 max-w-6xl mx-auto overflow-hidden transition-colors">
      <motion.div
        initial={false}
        className="rounded-3xl bg-black dark:bg-[#12141A] text-white p-7 sm:p-12 lg:p-16 text-center relative overflow-hidden shadow-2xl border border-white/[0.08]"
      >
        {/* Subtle decorative background glow */}
        <div
          className="absolute -top-16 -right-16 w-48 h-48 rounded-full bg-white/[0.04] blur-2xl pointer-events-none"
          aria-hidden="true"
        />
        <div
          className="absolute -bottom-16 -left-16 w-48 h-48 rounded-full bg-white/[0.04] blur-2xl pointer-events-none"
          aria-hidden="true"
        />

        <div className="relative z-10 max-w-2xl mx-auto">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold uppercase tracking-wider bg-white/10 text-gray-200 mb-6 border border-white/[0.08]">
            <span>Fast &bull; Focused &bull; Minimal</span>
          </div>

          <h2 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight mb-4 leading-tight">
            Make space for what matters this week.
          </h2>

          <p className="text-base sm:text-lg text-gray-300 leading-relaxed mb-8">
            Experience the calm of an intentional 7-day planning horizon. Free for personal focus. No credit card required.
          </p>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
            <Link
              to="/register"
              className="w-full sm:w-auto inline-flex items-center justify-center px-8 py-3.5 rounded-xl font-semibold text-sm bg-white text-black hover:bg-gray-100 transition-colors shadow-sm focus:outline-none focus:ring-2 focus:ring-white focus:ring-offset-2"
            >
              <span>Start planning free</span>
              <span className="material-symbols-outlined ml-1.5 text-[18px]" aria-hidden="true">
                arrow_forward
              </span>
            </Link>

            <Link
              to="/login"
              className="w-full sm:w-auto inline-flex items-center justify-center px-8 py-3.5 rounded-xl font-semibold text-sm border border-white/20 text-white hover:bg-white/10 transition-colors focus:outline-none focus:ring-2 focus:ring-white"
            >
              Sign In
            </Link>
          </div>

          <div className="mt-8 flex flex-wrap items-center justify-center gap-6 text-xs text-gray-400">
            <span className="flex items-center gap-1.5">
              <span className="material-symbols-outlined text-[16px] text-emerald-400" aria-hidden="true">
                check_circle
              </span>
              No credit card required
            </span>
            <span className="flex items-center gap-1.5">
              <span className="material-symbols-outlined text-[16px] text-emerald-400" aria-hidden="true">
                check_circle
              </span>
              Instant client-side interactions
            </span>
            <span className="flex items-center gap-1.5">
              <span className="material-symbols-outlined text-[16px] text-emerald-400" aria-hidden="true">
                check_circle
              </span>
              Real-time cloud sync across tabs
            </span>
          </div>
        </div>
      </motion.div>
    </section>
  )
}
