import { useState, FormEvent } from 'react'
import { Link, useNavigate, useLocation } from 'react-router-dom'
import { useAuth } from '@/hooks/useAuth'
import { getRedirectDestination } from '@/lib/authUtils'
import { useToast } from '@/contexts/ToastContext'
import PublicAuthLayout from '@/components/PublicAuthLayout'

export default function Register() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const { signUp } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const location = useLocation()
  const from = getRedirectDestination(location.state)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setFormError(null)

    if (password !== confirmPassword) {
      const msg = 'Passwords do not match'
      setFormError(msg)
      toast.showError(msg)
      return
    }

    if (password.length < 6) {
      const msg = 'Password must be at least 6 characters'
      setFormError(msg)
      toast.showError(msg)
      return
    }

    setLoading(true)

    const { data, error } = await signUp(email, password)

    if (error) {
      setFormError(error.message)
      toast.showError(error.message)
      setLoading(false)
    } else {
      const responseData = data as { user?: { identities?: unknown[] }; session?: unknown }
      if (responseData?.user?.identities && responseData.user.identities.length === 0) {
        const msg = 'An account with this email already exists.'
        setFormError(msg)
        toast.showError(msg)
        setLoading(false)
      } else {
        // Check if session was returned to handle email confirmation
        if (responseData?.session) {
          toast.showSuccess('Account created successfully!')
          navigate(from, { replace: true })
        } else {
          toast.showSuccess('Check your email to confirm your account.')
          setLoading(false)
        }
      }
    }
  }

  return (
    <PublicAuthLayout
      title="Create your account"
      subtitle="Start planning your week with calm precision"
      footer={
        <>
          <span>Already have an account? </span>
          <Link
            to="/login"
            className="text-landing-text-primary hover:underline font-medium"
          >
            Sign in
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
          <label htmlFor="password" className="block text-sm font-medium text-landing-text-primary mb-1.5">
            Password
          </label>
          <div className="relative">
            <input
              id="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="input-base pr-14"
              required
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-medium text-landing-text-secondary hover:text-landing-text-primary transition-colors"
            >
              {showPassword ? 'Hide' : 'Show'}
            </button>
          </div>
        </div>

        <div>
          <label htmlFor="confirmPassword" className="block text-sm font-medium text-landing-text-primary mb-1.5">
            Confirm Password
          </label>
          <div className="relative">
            <input
              id="confirmPassword"
              type={showConfirmPassword ? 'text' : 'password'}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="input-base pr-14"
              required
            />
            <button
              type="button"
              onClick={() => setShowConfirmPassword((prev) => !prev)}
              aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-medium text-landing-text-secondary hover:text-landing-text-primary transition-colors"
            >
              {showConfirmPassword ? 'Hide' : 'Show'}
            </button>
          </div>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="btn-primary w-full"
        >
          {loading ? 'Creating account...' : 'Create Account'}
        </button>
      </form>
    </PublicAuthLayout>
  )
}
