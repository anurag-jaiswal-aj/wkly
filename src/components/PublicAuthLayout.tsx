import React from 'react'
import { Link } from 'react-router-dom'
import { motion, useReducedMotion } from 'framer-motion'

interface PublicAuthLayoutProps {
  title: string
  subtitle: string
  children: React.ReactNode
  footer?: React.ReactNode
}

export default function PublicAuthLayout({
  title,
  subtitle,
  children,
  footer,
}: PublicAuthLayoutProps) {
  const shouldReduceMotion = useReducedMotion()

  return (
    <div className="landing-page min-h-screen flex flex-col justify-center bg-landing-canvas text-landing-text-primary font-landing-sans antialiased transition-colors px-4 py-10 selection:bg-black selection:text-white dark:selection:bg-white dark:selection:text-black">
      <motion.div
        initial={shouldReduceMotion ? false : { opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={shouldReduceMotion ? { duration: 0 } : { duration: 0.25 }}
        className="w-full max-w-md mx-auto space-y-6"
      >
        <div className="text-center space-y-2">
          <Link
            to="/"
            className="inline-block text-lg font-bold tracking-tight text-landing-text-primary hover:opacity-80 transition-opacity focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white rounded-md px-2 py-0.5"
          >
            wkly
          </Link>
          <h1 className="landing-heading-md text-2xl sm:text-[1.75rem] font-bold tracking-tight text-landing-text-primary">
            {title}
          </h1>
          <p className="landing-body-subtle text-sm text-landing-text-secondary">
            {subtitle}
          </p>
        </div>

        <div className="bg-landing-card border border-landing-border-subtle rounded-landing-card p-6 sm:p-8 shadow-landing-card">
          {children}
        </div>

        {footer && (
          <div className="text-center text-sm text-landing-text-secondary">
            {footer}
          </div>
        )}
      </motion.div>
    </div>
  )
}
