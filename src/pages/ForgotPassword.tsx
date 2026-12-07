import { useState, FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '@/hooks/useAuth'
import { useToast } from '@/contexts/ToastContext'
import PublicAuthLayout from '@/components/PublicAuthLayout'

export default function ForgotPassword() {
  const [email, setEmail] = useState('')
  const [loading, setLoading] = useState(false)
  const [isSuccess, setIsSuccess] = useState(false)
  const { resetPasswordForEmail } = useAuth()
  const toast = useToast()

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    
    if (!email) {
      toast.showError('Please enter your email')
      return
    }

    setLoading(true)

    const { error } = await resetPasswordForEmail(email)

    if (error) {
      // Do not leak account existence if possible, but handle actual API errors
      toast.showError(error.message)
      setLoading(false)
    } else {
      setIsSuccess(true)
      setLoading(false)
    }
  }

  if (isSuccess) {
    return (
      <PublicAuthLayout
        title="Check your email"
        subtitle={`If an account exists for ${email}, we've sent a password reset link.`}
      >
        <Link
          to="/login"
          className="btn-primary w-full inline-block text-center"
        >
          Return to Login
        </Link>
      </PublicAuthLayout>
    )
  }

  return (
    <PublicAuthLayout
      title="Reset Password"
      subtitle="Enter your email to receive a password reset link"
      footer={
        <Link
          to="/login"
          className="text-gray-900 dark:text-white hover:underline font-medium"
        >
          Back to login
        </Link>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-5" noValidate>
        <div>
          <label htmlFor="email" className="block text-sm font-medium text-gray-900 dark:text-gray-100 mb-1.5">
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

        <button
          type="submit"
          disabled={loading}
          className="btn-primary w-full"
        >
          {loading ? 'Sending link...' : 'Send Reset Link'}
        </button>
      </form>
    </PublicAuthLayout>
  )
}
