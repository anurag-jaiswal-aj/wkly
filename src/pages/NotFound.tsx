import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import { useAuth } from '@/hooks/useAuth'

export default function NotFound() {
  const { user } = useAuth()

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-white dark:bg-black px-4 text-center">
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3 }}
        className="max-w-md w-full space-y-6"
      >
        <div className="w-12 h-12 rounded-xl bg-gray-100 dark:bg-gray-900 text-gray-900 dark:text-gray-100 mx-auto flex items-center justify-center font-bold text-xl border border-gray-200 dark:border-gray-800">
          404
        </div>
        <div className="space-y-2">
          <h1 className="text-2xl font-semibold tracking-tight text-gray-900 dark:text-white">
            Page not found
          </h1>
          <p className="text-sm text-gray-600 dark:text-gray-400">
            The page you are looking for doesn&apos;t exist or has been moved.
          </p>
        </div>
        <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
          <Link
            to={user ? '/planner' : '/'}
            className="w-full sm:w-auto px-5 py-2.5 rounded-lg text-sm font-medium bg-black text-white hover:bg-gray-800 dark:bg-white dark:text-black dark:hover:bg-gray-200 shadow-sm transition-all"
          >
            {user ? 'Return to Planner' : 'Return Home'}
          </Link>
          {!user && (
            <Link
              to="/login"
              className="w-full sm:w-auto px-5 py-2.5 rounded-lg text-sm font-medium border border-gray-300 dark:border-gray-700 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-900 transition-colors"
            >
              Sign In
            </Link>
          )}
        </div>
      </motion.div>
    </div>
  )
}
