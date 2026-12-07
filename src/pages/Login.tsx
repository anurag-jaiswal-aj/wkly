import { useState, FormEvent } from 'react'
import { Link, useNavigate, useLocation } from 'react-router-dom'
import { useAuth } from '@/hooks/useAuth'
import { DEMO_EMAIL, DEMO_PASSWORD, isDemoModeAllowed } from '@/lib/demoMode'
import { getRedirectDestination } from '@/lib/authUtils'
import { useToast } from '@/contexts/ToastContext'
import PublicAuthLayout from '@/components/PublicAuthLayout'

export default function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const { signIn } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const location = useLocation()

  const from = getRedirectDestination(location.state)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setFormError(null)
    setLoading(true)

    const { error } = await signIn(email, password)

    if (error) {
      setFormError(error.message)
      toast.showError(error.message)
      setLoading(false)
    } else {
      toast.showSuccess('Welcome back!')
      navigate(from, { replace: true })
    }
  }

  return (
    <PublicAuthLayout
      title="Welcome back"
      subtitle="Sign in to your Wkly account"
      footer={
        <>
          <span>Don&apos;t have an account? </span>
          <Link
            to="/register"
            className="text-landing-text-primary hover:underline font-medium"
          >
            Sign up
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        {formError && (
          <div
            role="alert"
            className="rounded-landing-control border border-red-300 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 px-3.5 py-2.5 text-sm text-red-700 dark:text-red-300"
          >
            {formError}
          </div>
        )}
        <div>
          <label htmlFor="email" className="block text-sm font-medium text-landing-text-primary mb-1.5">
            Email
          </label>
          <input
            id="email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="input-base"
            placeholder="you@example.com"
            required
            autoFocus
          />
        </div>

        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label htmlFor="password" className="block text-sm font-medium text-landing-text-primary">
              Password
            </label>
            <Link
              to="/forgot-password"
              className="text-xs text-landing-text-secondary hover:text-landing-text-primary transition-colors"
            >
              Forgot password?
            </Link>
          </div>
          <div className="relative">
            <input
              id="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="input-base pr-16"
              required
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-medium text-landing-text-secondary hover:text-landing-text-primary px-2 py-1 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white"
            >
              {showPassword ? 'Hide' : 'Show'}
            </button>
          </div>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="btn-primary w-full"
        >
          {loading ? 'Signing in...' : 'Sign In'}
        </button>

        {import.meta.env.DEV && isDemoModeAllowed() && (
          <div className="mt-4 p-3.5 rounded-landing-control border border-landing-border-subtle bg-landing-inset text-xs text-landing-text-secondary">
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <span className="font-semibold text-landing-text-primary">
                Local Demo Preview
              </span>
              <button
                type="button"
                onClick={() => {
                  setEmail(DEMO_EMAIL)
                  setPassword(DEMO_PASSWORD)
                }}
                className="px-2.5 py-1 rounded-landing-control border border-landing-border-strong bg-landing-card text-landing-text-primary font-medium hover:border-landing-text-primary transition-colors"
              >
                Autofill Demo Credentials
              </button>
            </div>
            <p className="font-landing-mono text-[11px] text-landing-text-tertiary">
              {DEMO_EMAIL} / {DEMO_PASSWORD}
            </p>
          </div>
        )}
      </form>
    </PublicAuthLayout>
  )
}
