import { useState, FormEvent } from 'react'
import { Link, useNavigate, useLocation } from 'react-router-dom'
import { useAuth } from '@/hooks/useAuth'
import { useToast } from '@/contexts/ToastContext'
import PublicAuthLayout from '@/components/PublicAuthLayout'

export default function Register() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const { signUp } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const location = useLocation()
  const from = location.state?.from?.pathname || '/planner'

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()

    if (password !== confirmPassword) {
      toast.showError('Passwords do not match')
      return
    }

    if (password.length < 6) {
      toast.showError('Password must be at least 6 characters')
      return
    }

    setLoading(true)

    const { data, error } = await signUp(email, password)

    if (error) {
      toast.showError(error.message)
      setLoading(false)
    } else {
      const responseData = data as { user?: { identities?: unknown[] }; session?: unknown }
      if (responseData?.user?.identities && responseData.user.identities.length === 0) {
        toast.showError('An account with this email already exists.')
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
          <input
            id="password"
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="input-base"
            required
          />
        </div>

        <div>
          <label htmlFor="confirmPassword" className="block text-sm font-medium text-landing-text-primary mb-1.5">
            Confirm Password
          </label>
          <input
            id="confirmPassword"
            type="password"
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            className="input-base"
            required
          />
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
