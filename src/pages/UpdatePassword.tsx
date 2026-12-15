import { useState, FormEvent, useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '@/hooks/useAuth'
import { useToast } from '@/contexts/ToastContext'
import LoadingSpinner from '@/components/LoadingSpinner'
import PublicAuthLayout from '@/components/PublicAuthLayout'

function hasRecoveryError(): boolean {
  if (typeof window === 'undefined') return false
  const hasHash = window.location.hash.includes('error=')
  const hasQuery = new URLSearchParams(window.location.search).has('error')
  return hasHash || hasQuery
}

export default function UpdatePassword() {
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [loadingLocal, setLoadingLocal] = useState(false)
  
  const { user, loading: authLoading, error: authError, isPasswordRecovery, updatePassword } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()

  useEffect(() => {
    // If not loading, no user, and no specific auth error, redirect to login.
    // They are not in a valid session or recovery flow.
    // We check both hash and search query params to prevent redirecting away from the error UI (e.g. PKCE flows).
    if (!authLoading && !user && !authError && !hasRecoveryError()) {
      navigate('/login', { replace: true })
    }
  }, [authLoading, user, authError, navigate])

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

    setLoadingLocal(true)

    const { error } = await updatePassword(password)

    if (error) {
      setFormError(error.message)
      toast.showError(error.message)
      setLoadingLocal(false)
    } else {
      toast.showSuccess('Password updated successfully!')
      setLoadingLocal(false)
      // Clear password fields (good practice)
      setPassword('')
      setConfirmPassword('')
      // Navigate into the app
      navigate('/planner', { replace: true })
    }
  }

  if (authLoading) {
    return <LoadingSpinner fullScreen />
  }

  // Handle expired/invalid link gracefully (Supabase throws an error during getSession or returns error in hash/search)
  if (authError || (!user && hasRecoveryError())) {
    const searchParams = new URLSearchParams(window.location.search)
    const hashParams = window.location.hash.includes('?')
      ? new URLSearchParams(window.location.hash.split('?')[1])
      : new URLSearchParams(window.location.hash.replace(/^#/, ''))

    const errorDescription = searchParams.get('error_description') || hashParams.get('error_description')
    let displayMessage = 'This password reset link is invalid or has expired. Please request a new one.'
    if (errorDescription) {
      try {
        displayMessage = decodeURIComponent(errorDescription.replace(/\+/g, ' '))
      } catch {
        displayMessage = errorDescription.replace(/\+/g, ' ')
      }
    }

    return (
      <PublicAuthLayout
        title="Invalid Link"
        subtitle={displayMessage}
        footer={
          <Link to="/login" className="text-landing-text-primary hover:underline font-medium">
            Back to Login
          </Link>
        }
      >
        <div className="space-y-4 text-center">
          <div className="w-12 h-12 rounded-full bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 text-red-600 dark:text-red-400 mx-auto flex items-center justify-center">
            <span className="material-symbols-outlined text-2xl" aria-hidden="true">error</span>
          </div>
          <Link to="/forgot-password" className="btn-primary w-full inline-block text-center">
            Request New Link
          </Link>
        </div>
      </PublicAuthLayout>
    )
  }

  // If somehow reached here without user and no error, render nothing while effect redirects
  if (!user) return null

  return (
    <PublicAuthLayout
      title={isPasswordRecovery ? 'Set New Password' : 'Update Password'}
      subtitle={
        isPasswordRecovery
          ? 'Please enter your new password below.'
          : 'Enter a new password for your account.'
      }
      footer={
        !isPasswordRecovery ? (
          <Link
            to="/planner"
            className="text-landing-text-primary hover:underline font-medium"
          >
            Cancel and return to planner
          </Link>
        ) : undefined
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
          <label htmlFor="password" className="block text-sm font-medium text-landing-text-primary mb-1.5">
            New Password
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
              autoFocus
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
            Confirm New Password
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
          disabled={loadingLocal}
          className="btn-primary w-full"
        >
          {loadingLocal ? 'Updating...' : 'Update Password'}
        </button>
      </form>
    </PublicAuthLayout>
  )
}
