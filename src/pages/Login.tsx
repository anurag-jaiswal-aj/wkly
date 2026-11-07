import { useState, FormEvent } from 'react'
import { Link, useNavigate, useLocation } from 'react-router-dom'
import { useAuth } from '@/hooks/useAuth'
import { useToast } from '@/contexts/ToastContext'
import { motion } from 'framer-motion'

export default function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const { signIn } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const location = useLocation()

  const getRedirectDestination = (): string => {
    const fromState = location.state?.from
    if (!fromState) return '/planner'
    const path =
      typeof fromState === 'string'
        ? fromState
        : (fromState.pathname || '') + (fromState.search || '') + (fromState.hash || '')
    if (!path.startsWith('/') || path.startsWith('//') || path.startsWith('/\\')) {
      return '/planner'
    }
    const pathname = typeof fromState === 'string' ? path.split(/[?#]/)[0] : fromState.pathname
    const authRoutes = ['/login', '/register', '/forgot-password']
    if (authRoutes.includes(pathname)) {
      return '/planner'
    }
    return path
  }

  const from = getRedirectDestination()

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setLoading(true)

    const { error } = await signIn(email, password)

    if (error) {
      toast.showError(error.message)
      setLoading(false)
    } else {
      toast.showSuccess('Welcome back!')
      navigate(from, { replace: true })
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-white dark:bg-black px-4">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className="w-full max-w-md"
      >
        <div className="text-center mb-8">
          <h1 className="text-4xl font-light tracking-tight mb-2">Wkly</h1>
          <p className="text-gray-500">Sign in to your account</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6">
          <div>
            <label htmlFor="email" className="block text-sm font-medium mb-2">
              Email
            </label>
            <input
              id="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="input-base"
              required
              autoFocus
            />
          </div>

          <div>
            <label htmlFor="password" className="block text-sm font-medium mb-2">
              Password
            </label>
            <input
              id="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="input-base"
              required
            />
            <div className="mt-2 text-right">
              <Link
                to="/forgot-password"
                className="text-sm text-gray-500 hover:text-black dark:hover:text-white"
              >
                Forgot password?
              </Link>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="btn-primary w-full"
          >
            {loading ? 'Signing in...' : 'Sign In'}
          </button>
        </form>

        <div className="mt-6 text-center text-sm">
          <span className="text-gray-500">Don't have an account? </span>
          <Link
            to="/register"
            className="text-black dark:text-white hover:underline font-medium"
          >
            Sign up
          </Link>
        </div>
      </motion.div>
    </div>
  )
}
