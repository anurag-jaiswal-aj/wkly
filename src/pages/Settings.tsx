import { useState, useEffect, useMemo, FormEvent, lazy, Suspense } from 'react'
import { motion } from 'framer-motion'
import { useAuth } from '@/hooks/useAuth'
import { useToast } from '@/contexts/ToastContext'
import { supabase } from '@/lib/supabase'
import { Link, useNavigate } from 'react-router-dom'
import { isDemoUser } from '@/lib/demoMode'
import { clearUserLocalData } from '@/utils/accountCleanup'
import BackupRestoreSection from '@/components/BackupRestoreSection'
import WorkPreferencesSection from '@/components/WorkPreferencesSection'
import { useTheme } from '@/hooks/useTheme'
import { Button, Card } from '@/components/ui'
import AppShell from '@/components/AppShell'
import { isEditableElement, type CommandItem } from '@/utils/commandPalette'

const ConfirmDialog = lazy(() => import('@/components/ConfirmDialog'))
const GlobalCommandPalette = lazy(() => import('@/components/GlobalCommandPalette'))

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
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false)

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isEditableElement(e.target)) return
      const isMac = navigator.platform.toUpperCase().includes('MAC')
      const cmdOrCtrl = isMac ? e.metaKey : e.ctrlKey
      if (cmdOrCtrl && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setCommandPaletteOpen((prev) => !prev)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  const commandPaletteItems = useMemo<CommandItem[]>(
    () => [
      { id: 'nav-home', label: 'Open Home', category: 'Navigation', icon: 'home', onExecute: () => navigate('/home') },
      { id: 'nav-inbox', label: 'Open Inbox', category: 'Navigation', icon: 'inbox', onExecute: () => navigate('/inbox') },
      { id: 'nav-planner', label: 'Open Planner', category: 'Navigation', icon: 'calendar_view_week', onExecute: () => navigate('/planner') },
      { id: 'nav-calendar', label: 'Open Calendar', category: 'Navigation', icon: 'calendar_month', onExecute: () => navigate('/calendar') },
      { id: 'nav-projects', label: 'Open Projects', category: 'Navigation', icon: 'folder', onExecute: () => navigate('/projects') },
      { id: 'nav-goals', label: 'Open Goals', category: 'Navigation', icon: 'flag', onExecute: () => navigate('/goals') },
      { id: 'nav-routines', label: 'Open Routines & Habits', category: 'Navigation', icon: 'repeat', onExecute: () => navigate('/routines') },
      { id: 'nav-focus', label: 'Start Focus Mode', category: 'Navigation', icon: 'center_focus_strong', onExecute: () => navigate('/focus') },
      { id: 'nav-insights', label: 'Open Insights', category: 'Navigation', icon: 'analytics', onExecute: () => navigate('/insights') },
      { id: 'nav-activity', label: 'Open Activity Timeline', category: 'Navigation', icon: 'history', onExecute: () => navigate('/activity') },
      { id: 'nav-templates', label: 'Open Templates', category: 'Navigation', icon: 'library_books', onExecute: () => navigate('/templates') },
      { id: 'nav-settings', label: 'Open Settings', category: 'Navigation', icon: 'settings', onExecute: () => navigate('/settings') },
    ],
    [navigate]
  )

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
        clearUserLocalData(user.id, window.localStorage, window.sessionStorage)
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
    <AppShell
      activeDestination="settings"
      onOpenCommandPalette={() => setCommandPaletteOpen(true)}
    >
    <main className="min-h-screen flex-1 overflow-y-auto bg-landing-canvas font-landing-sans">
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
                className="inline-flex items-center gap-1.5 min-h-[44px] text-sm text-landing-text-secondary hover:text-landing-text-primary transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white rounded-landing-control"
              >
                <span className="material-symbols-outlined text-base" aria-hidden="true">arrow_back</span>
                <span>Back to Planner</span>
              </Link>
              <span className="text-lg font-bold tracking-tight text-landing-text-primary">wkly</span>
            </div>
            <h1 className="text-3xl font-semibold tracking-tight text-landing-text-primary">
              Account Settings
            </h1>
          </div>

          <div className="space-y-6 sm:space-y-8">
            {/* Appearance Section */}
            <Card as="section" padding="none" className="p-4 sm:p-6 flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-semibold tracking-tight text-landing-text-primary">Appearance</h2>
                <p className="text-sm text-landing-text-secondary mt-0.5">
                  Switch between light and dark mode.
                </p>
              </div>
              <Button
                variant="outline"
                size="md"
                onClick={toggleTheme}
                aria-pressed={isDark}
                aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              >
                {isDark ? 'Dark Mode' : 'Light Mode'}
              </Button>
            </Card>

            {/* Email Section */}
            <Card as="section" padding="none" className="p-4 sm:p-6">
              <h2 className="text-lg font-semibold tracking-tight text-landing-text-primary mb-4">Email Address</h2>
              
              <div className="mb-6">
                <p className="text-xs uppercase tracking-wider font-landing-mono text-landing-text-tertiary mb-1">Current Email</p>
                <p className="text-sm font-medium text-landing-text-primary break-all">
                  {user?.email}
                </p>
              </div>

              <form onSubmit={handleEmailUpdate} className="space-y-4">
                <div>
                  <label htmlFor="email" className="block text-sm font-medium text-landing-text-primary mb-1.5">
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
                
                <Button
                  type="submit"
                  variant="primary"
                  size="md"
                  isLoading={emailLoading}
                >
                  {emailLoading ? 'Updating...' : 'Update Email'}
                </Button>
              </form>
            </Card>

            {/* Password Section */}
            <Card as="section" padding="none" className="p-4 sm:p-6">
              <h2 className="text-lg font-semibold tracking-tight text-landing-text-primary mb-4">Change Password</h2>
              
              <form onSubmit={handlePasswordUpdate} className="space-y-4">
                <div>
                  <label htmlFor="newPassword" className="block text-sm font-medium text-landing-text-primary mb-1.5">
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
                  <label htmlFor="confirmPassword" className="block text-sm font-medium text-landing-text-primary mb-1.5">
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
                
                <Button
                  type="submit"
                  variant="primary"
                  size="md"
                  isLoading={passwordLoading}
                >
                  {passwordLoading ? 'Updating...' : 'Update Password'}
                </Button>
              </form>
            </Card>

            <BackupRestoreSection userId={user?.id} />

            <WorkPreferencesSection
              userId={user?.id ?? null}
              onSaved={(msg) => toast.showSuccess(msg)}
            />

            {/* Session */}
            <Card as="section" padding="none" className="p-4 sm:p-6 flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-semibold tracking-tight text-landing-text-primary">Session</h2>
                <p className="text-sm text-landing-text-secondary mt-0.5">
                  Sign out of your account on this device.
                </p>
              </div>
              <Button
                variant="secondary"
                size="md"
                isLoading={signingOut}
                onClick={async () => {
                  setSigningOut(true)
                  try {
                    const { error } = await signOut()
                    if (error) {
                      toast.showError('Signed out locally, but remote session revocation failed.')
                    }
                    navigate('/login', { replace: true })
                  } catch {
                    toast.showError('Failed to sign out. Please try again.')
                  } finally {
                    setSigningOut(false)
                  }
                }}
                className="flex-shrink-0"
              >
                {signingOut ? 'Signing Out...' : 'Sign Out'}
              </Button>
            </Card>

            {/* Danger Zone */}
            <Card as="section" padding="none" className="p-4 sm:p-6 border-rose-200 dark:border-rose-900/50">
              <h2 className="text-lg font-semibold tracking-tight text-rose-600 dark:text-rose-400 mb-1">Danger Zone</h2>
              <p className="text-sm text-landing-text-secondary mb-4">
                Permanently delete your account and all associated data. This action cannot be undone.
              </p>
              
              <Button
                variant="danger"
                size="md"
                isLoading={deleteLoading}
                onClick={() => setShowDeleteConfirm(true)}
              >
                {deleteLoading ? 'Processing...' : 'Delete Account'}
              </Button>
            </Card>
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
      {commandPaletteOpen && (
        <Suspense fallback={null}>
          <GlobalCommandPalette
            isOpen={commandPaletteOpen}
            onClose={() => setCommandPaletteOpen(false)}
            commands={commandPaletteItems}
            userId={user?.id}
          />
        </Suspense>
      )}
    </main>
    </AppShell>
  )
}
