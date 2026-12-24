import React, { Suspense, lazy } from 'react'
import { BrowserRouter, Routes, Route, Navigate, useLocation, Link } from 'react-router-dom'
import { MotionConfig } from 'framer-motion'
import { AuthProvider } from '@/contexts/AuthContext'
import { useAuth } from '@/hooks/useAuth'
import { useWorkspaceSyncLifecycle } from '@/hooks/useWorkspaceSyncLifecycle'
import { DEMO_USER_ID } from '@/lib/demoMode'

function WorkspaceSyncHost() {
  const { user } = useAuth()
  useWorkspaceSyncLifecycle(user?.id, user?.id === DEMO_USER_ID)
  return null
}
import { ToastProvider } from '@/contexts/ToastContext'
import { TagsProvider } from '@/contexts/TagsContext'
import { ErrorBoundary } from '@/components/ErrorBoundary'
import LoadingSpinner from '@/components/LoadingSpinner'

// Lazy-loaded routes for code splitting
const Landing = lazy(() => import('@/pages/Landing'))
const Planner = lazy(() => import('@/pages/Planner'))
const Login = lazy(() => import('@/pages/Login'))
const Register = lazy(() => import('@/pages/Register'))
const ForgotPassword = lazy(() => import('@/pages/ForgotPassword'))
const UpdatePassword = lazy(() => import('@/pages/UpdatePassword'))
const Settings = lazy(() => import('@/pages/Settings'))
const NotFound = lazy(() => import('@/pages/NotFound'))

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, loading, error, retryAuthCheck } = useAuth()
  const location = useLocation()

  if (loading) {
    return <LoadingSpinner fullScreen />
  }

  // If there was a network/service error verifying session, do NOT silently treat as logged out
  if (error && !user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-black px-4">
        <div className="max-w-md w-full text-center space-y-4 p-6 bg-white dark:bg-gray-900 rounded-lg shadow-sm border border-gray-200 dark:border-gray-800">
          <div className="w-10 h-10 rounded-full bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 mx-auto flex items-center justify-center font-bold">
            <span className="material-symbols-outlined text-xl">cloud_off</span>
          </div>
          <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100">
            Authentication Service Unavailable
          </h2>
          <p className="text-sm text-gray-600 dark:text-gray-400">
            We could not verify your session because the authentication service is temporarily unreachable.
          </p>
          <div className="flex flex-col gap-2 pt-2">
            <button
              onClick={() => retryAuthCheck()}
              className="btn-primary w-full"
            >
              Retry Connection
            </button>
            <Link
              to="/login"
              className="text-sm text-gray-500 hover:text-gray-900 dark:hover:text-white pt-2"
            >
              Go to Sign In
            </Link>
          </div>
        </div>
      </div>
    )
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location }} replace />
  }

  return <>{children}</>
}

function PublicRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth()

  if (loading) {
    return <LoadingSpinner fullScreen />
  }

  if (user) {
    return <Navigate to="/planner" replace />
  }

  return <>{children}</>
}

function App() {
  return (
    <MotionConfig reducedMotion="user">
      <ErrorBoundary>
        <AuthProvider>
          <WorkspaceSyncHost />
          <ToastProvider>
            <TagsProvider>
              <BrowserRouter
              future={{
                v7_relativeSplatPath: true,
              }}
            >
              <Suspense fallback={<LoadingSpinner fullScreen />}>
                <Routes>
                  {/* Public Landing Page */}
                  <Route path="/" element={<Landing />} />

                  {/* Auth Routes */}
                  <Route
                    path="/login"
                    element={
                      <PublicRoute>
                        <Login />
                      </PublicRoute>
                    }
                  />
                  <Route
                    path="/register"
                    element={
                      <PublicRoute>
                        <Register />
                      </PublicRoute>
                    }
                  />
                  <Route
                    path="/forgot-password"
                    element={
                      <PublicRoute>
                        <ForgotPassword />
                      </PublicRoute>
                    }
                  />
                  {/* Update password is NOT wrapped in PublicRoute or ProtectedRoute
                      because it relies on its own internal state awareness. */}
                  <Route path="/update-password" element={<UpdatePassword />} />

                  {/* Protected Application Routes */}
                  <Route
                    path="/home"
                    element={
                      <ProtectedRoute>
                        <Planner destination="home" />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/inbox"
                    element={
                      <ProtectedRoute>
                        <Planner destination="inbox" />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/planner"
                    element={
                      <ProtectedRoute>
                        <Planner destination="planner" />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/calendar"
                    element={
                      <ProtectedRoute>
                        <Planner destination="calendar" />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/projects"
                    element={
                      <ProtectedRoute>
                        <Planner destination="projects" />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/goals"
                    element={
                      <ProtectedRoute>
                        <Planner destination="goals" />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/routines"
                    element={
                      <ProtectedRoute>
                        <Planner destination="routines" />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/focus"
                    element={
                      <ProtectedRoute>
                        <Planner destination="focus" />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/insights"
                    element={
                      <ProtectedRoute>
                        <Planner destination="insights" />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/activity"
                    element={
                      <ProtectedRoute>
                        <Planner destination="activity" />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/templates"
                    element={
                      <ProtectedRoute>
                        <Planner destination="templates" />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/knowledge"
                    element={
                      <ProtectedRoute>
                        <Planner destination="knowledge" />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/settings"
                    element={
                      <ProtectedRoute>
                        <Settings />
                      </ProtectedRoute>
                    }
                  />

                  {/* Catch-all Wildcard Route */}
                  <Route path="*" element={<NotFound />} />
                </Routes>
              </Suspense>
            </BrowserRouter>
            </TagsProvider>
          </ToastProvider>
        </AuthProvider>
      </ErrorBoundary>
    </MotionConfig>
  )
}

export default App
