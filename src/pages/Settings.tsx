import { useState, FormEvent, lazy, Suspense } from 'react'
import { motion } from 'framer-motion'
import { useAuth } from '@/hooks/useAuth'
import { useToast } from '@/contexts/ToastContext'
import { supabase } from '@/lib/supabase'
import { Link, useNavigate } from 'react-router-dom'
import { isDemoUser } from '@/lib/demoMode'
import BackupRestoreSection from '@/components/BackupRestoreSection'
import { useTheme } from '@/hooks/useTheme'

const ConfirmDialog = lazy(() => import('@/components/ConfirmDialog'))

export default function Settings() {
  const { user, updatePassword, signOut } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const { isDark, toggleTheme } = useTheme()

  // Email state
  const [newEmail, setNewEmail] = useState('')
  const [emailLoading, setEmailLoading] = useState(false)

  // Password state
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [passwordLoading, setPasswordLoading] = useState(false)
  // Delete state
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false)
  const [deleteLoading, setDeleteLoading] = useState(false)
  const [signingOut, setSigningOut] = useState(false)

  const handleEmailUpdate = async (e: FormEvent) => {
    e.preventDefault()

    if (isDemoUser(user)) {
      toast.showInfo('Account mutations are disabled in Demo Mode.')
      return
    }

    const trimmedEmail = newEmail.trim()
    if (!trimmedEmail || trimmedEmail === user?.email) {
      toast.showError('Please enter a new email address.')
      return
    }

    setEmailLoading(true)

    try {
      // Using Supabase client directly for email update as it's not in useAuth yet
      const { error } = await supabase.auth.updateUser({ email: trimmedEmail })

      if (error) {
        toast.showError(error.message)
      } else {
        toast.showSuccess('Check your new email address to confirm the change.')
        setNewEmail('')
      }
    } catch (err) {
      toast.showError(err instanceof Error ? err.message : 'Failed to update email.')
    } finally {
      setEmailLoading(false)
    }
  }

  const handlePasswordUpdate = async (e: FormEvent) => {
    e.preventDefault()

    if (isDemoUser(user)) {
      toast.showInfo('Account mutations are disabled in Demo Mode.')
      return
    }

    if (newPassword !== confirmPassword) {
      toast.showError('Passwords do not match')
      return
    }

    if (newPassword.length < 6) {
      toast.showError('Password must be at least 6 characters')
      return
    }

    setPasswordLoading(true)

    const { error } = await updatePassword(newPassword)

    if (error) {
      toast.showError(error.message)
    } else {
      toast.showSuccess('Password updated successfully!')
      setNewPassword('')
      setConfirmPassword('')
    }

    setPasswordLoading(false)
  }

  const handleDeleteAccount = async () => {
    if (isDemoUser(user)) {
      toast.showInfo('Account deletion is disabled in Demo Mode.')
      setShowDeleteConfirm(false)
      return
    }
    setDeleteLoading(true)
    try {
      // Get current session token for authorization
      const { data: { session } } = await supabase.auth.getSession()
      
      if (!session) {
        toast.showError('You must be logged in to delete your account.')
        setDeleteLoading(false)
        setShowDeleteConfirm(false)
        return
      }

      // Invoke the Edge Function
      const { error } = await supabase.functions.invoke('delete-account', {
        headers: {
          Authorization: `Bearer ${session.access_token}`
        }
      })

      if (error) {
        throw error
      }

      toast.showSuccess('Account successfully deleted.')

      if (user?.id && typeof window !== 'undefined') {
        try {
          window.localStorage.removeItem(`wkly_offline_queue_${user.id}`)
          window.localStorage.removeItem(`wkly_focus_state_${user.id}`)
          window.localStorage.removeItem(`wkly_focus_history_${user.id}`)
          window.localStorage.removeItem(`wkly_outbox_seq_${user.id}`)
          window.localStorage.removeItem(`wkly_onboarding_seen_${user.id}`)
        } catch {
          // Ignore storage errors
        }
      }

      // Successfully deleted, now sign out locally
      await signOut()
      setShowDeleteConfirm(false)
      navigate('/login', { replace: true })
    } catch (error) {
      console.error('Delete account error:', error)
      toast.showError('Failed to delete account. Please try again.')
    } finally {
      setDeleteLoading(false)
    }
  }

  return (
    <main className="min-h-screen flex-1 overflow-y-auto bg-white dark:bg-black">
      <div className="max-w-2xl mx-auto px-4 py-8 sm:px-6 lg:px-8">
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3 }}
        >
          <div className="mb-6">
            <div className="flex items-center justify-between mb-4">
              <Link
                to="/planner"
                className="inline-flex items-center gap-1.5 min-h-[44px] text-sm text-gray-500 dark:text-gray-400 hover:text-black dark:hover:text-white transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white rounded"
              >
                <span className="material-symbols-outlined text-base" aria-hidden="true">arrow_back</span>
                <span>Back to Planner</span>
              </Link>
              <span className="text-lg font-bold tracking-tight text-black dark:text-white">wkly</span>
            </div>
            <h1 className="text-3xl font-light tracking-tight text-gray-900 dark:text-white">
              Account Settings
            </h1>
          </div>

          <div className="space-y-10">
            {/* Appearance Section */}
            <section className="bg-white dark:bg-gray-900 rounded-xl p-6 border border-gray-200 dark:border-gray-800 flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-medium text-gray-900 dark:text-white">Appearance</h2>
                <p className="text-sm text-gray-500 dark:text-gray-400 mt-0.5">
                  Switch between light and dark mode.
                </p>
              </div>
              <button
                type="button"
                onClick={toggleTheme}
                aria-pressed={isDark}
                aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
                className="px-4 py-2 text-sm font-medium rounded-lg border border-gray-300 dark:border-gray-700 text-gray-900 dark:text-gray-100 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white"
              >
                {isDark ? 'Dark Mode' : 'Light Mode'}
              </button>
            </section>

            {/* Email Section */}
            <section className="bg-white dark:bg-gray-900 rounded-xl p-6 border border-gray-200 dark:border-gray-800">
              <h2 className="text-lg font-medium text-gray-900 dark:text-white mb-4">Email Address</h2>
              
              <div className="mb-6">
                <p className="text-sm text-gray-500 mb-1">Current Email</p>
                <p className="text-md font-medium text-gray-900 dark:text-gray-100 break-all">
                  {user?.email}
                </p>
              </div>

              <form onSubmit={handleEmailUpdate} className="space-y-4">
                <div>
                  <label htmlFor="email" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                    New Email Address
                  </label>
                  <input
                    id="email"
                    type="email"
                    autoComplete="email"
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                    className="input-base"
                    placeholder="Enter new email"
                    required
                  />
                </div>
                
                <button
                  type="submit"
                  disabled={emailLoading}
                  className="btn-primary"
                >
                  {emailLoading ? 'Updating...' : 'Update Email'}
                </button>
              </form>
            </section>

            {/* Password Section */}
            <section className="bg-white dark:bg-gray-900 rounded-xl p-6 border border-gray-200 dark:border-gray-800">
              <h2 className="text-lg font-medium text-gray-900 dark:text-white mb-4">Change Password</h2>
              
              <form onSubmit={handlePasswordUpdate} className="space-y-4">
                <div>
                  <label htmlFor="newPassword" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                    New Password
                  </label>
                  <input
                    id="newPassword"
                    type="password"
                    autoComplete="new-password"
                    minLength={6}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="input-base"
                    placeholder="New password"
                    required
                  />
                </div>

                <div>
                  <label htmlFor="confirmPassword" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                    Confirm New Password
                  </label>
                  <input
                    id="confirmPassword"
                    type="password"
                    autoComplete="new-password"
                    minLength={6}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="input-base"
                    placeholder="Confirm new password"
                    required
                  />
                </div>
                
                <button
                  type="submit"
                  disabled={passwordLoading}
                  className="btn-primary"
                >
                  {passwordLoading ? 'Updating...' : 'Update Password'}
                </button>
              </form>
            </section>

            <BackupRestoreSection userId={user?.id} />

            {/* Session */}
            <section className="bg-white dark:bg-gray-900 rounded-xl p-6 border border-gray-200 dark:border-gray-800 flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-medium text-gray-900 dark:text-white">Session</h2>
                <p className="text-sm text-gray-500 dark:text-gray-400">
                  Sign out of your account on this device.
                </p>
              </div>
              <button
                type="button"
                disabled={signingOut}
                onClick={async () => {
                  setSigningOut(true)
                  try {
                    await signOut()
                    navigate('/login', { replace: true })
                  } catch {
                    toast.showError('Failed to sign out. Please try again.')
                  } finally {
                    setSigningOut(false)
                  }
                }}
                className="btn-secondary text-sm px-4 py-2 flex-shrink-0 disabled:opacity-50"
              >
                {signingOut ? 'Signing Out...' : 'Sign Out'}
              </button>
            </section>

            {/* Danger Zone */}
            <section className="bg-white dark:bg-gray-900 rounded-xl p-6 shadow-sm border border-red-100 dark:border-red-900/30">
              <h2 className="text-lg font-medium text-red-600 dark:text-red-400 mb-2">Danger Zone</h2>
              <p className="text-sm text-gray-500 dark:text-gray-400 mb-4">
                Permanently delete your account and all associated data. This action cannot be undone.
              </p>
              
              <button
                type="button"
                disabled={deleteLoading}
                className="px-4 py-2 text-sm font-medium text-red-600 bg-red-50 hover:bg-red-100 dark:bg-red-900/20 dark:text-red-400 dark:hover:bg-red-900/40 rounded-lg transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-red-500 disabled:opacity-50 disabled:cursor-not-allowed"
                onClick={() => setShowDeleteConfirm(true)}
              >
                {deleteLoading ? 'Processing...' : 'Delete Account'}
              </button>
            </section>
          </div>
        </motion.div>
      </div>
      
      <Suspense fallback={null}>
        <ConfirmDialog
          isOpen={showDeleteConfirm}
          onClose={() => {
            if (!deleteLoading) setShowDeleteConfirm(false)
          }}
          onConfirm={handleDeleteAccount}
          title="Delete Account"
          message="Are you sure you want to permanently delete your account? All your tasks, subtasks, and tags will be deleted immediately. This action cannot be undone."
          confirmText="Delete my account"
          cancelText="Cancel"
          isLoading={deleteLoading}
        />
      </Suspense>
    </main>
  )
}
