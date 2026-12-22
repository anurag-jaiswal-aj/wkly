/* eslint-disable react-refresh/only-export-components */
import React, { createContext, useState, useEffect, useCallback, useRef } from 'react'
import { User } from '@supabase/supabase-js'

import { clearLocalSupabaseSession, supabase, isSupabaseConfigured } from '@/lib/supabase'
import { withTimeout, isExpiredTokenError } from '@/lib/authUtils'
import {
  DEMO_EMAIL,
  clearDemoSession,
  createDemoAuthUser,
  ensureDemoDataSeeded,
  getDemoSession,
  isDemoModeAllowed,
  isDemoUser,
  setDemoSession,
  validateDemoCredentials,
} from '@/lib/demoMode'

export { withTimeout, isExpiredTokenError } from '@/lib/authUtils'

// Maximum time (ms) to wait for initial session resolution before unblocking the UI
const AUTH_INIT_TIMEOUT_MS = 3000

interface AuthContextType {
  user: User | null
  loading: boolean
  error: string | null
  isPasswordRecovery: boolean
  isConfigured: boolean
  retryAuthCheck: () => Promise<void>
  signUp: (email: string, password: string) => Promise<{ data: unknown; error: { message: string } | null }>
  signIn: (email: string, password: string) => Promise<{ data: unknown; error: { message: string } | null }>
  signOut: () => Promise<{ error: { message: string } | null }>
  resetPasswordForEmail: (email: string) => Promise<{ error: { message: string } | null }>
  updatePassword: (password: string) => Promise<{ error: { message: string } | null }>
}

export const AuthContext = createContext<AuthContextType | undefined>(undefined)

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [isPasswordRecovery, setIsPasswordRecovery] = useState(false)
  const isMountedRef = useRef(true)
  const authSeqRef = useRef(0)

  const verifySession = useCallback(async () => {
    if (isDemoModeAllowed() && getDemoSession()) {
      ensureDemoDataSeeded()
      if (isMountedRef.current) {
        setUser(createDemoAuthUser())
        setError(null)
        setLoading(false)
      }
      return
    }

    if (!isSupabaseConfigured) {
      if (isMountedRef.current) {
        setUser(null)
        setError(null)
        setLoading(false)
      }
      return
    }

    const currentSeq = ++authSeqRef.current

    try {
      const { data, error: sessionError } = await withTimeout(
        supabase.auth.getSession(),
        AUTH_INIT_TIMEOUT_MS,
        'Authentication service timed out'
      )

      if (!isMountedRef.current || currentSeq !== authSeqRef.current) return

      if (sessionError) {
        // Differentiate expired/invalid tokens (or unreachable stale session in dev/demo) from genuine outages
        const isExpired = isExpiredTokenError(sessionError.message)
        const isStaleNetworkFailure =
          isDemoModeAllowed() &&
          /failed to fetch|network|timeout|timed out/i.test(sessionError.message)
        if (isExpired || isStaleNetworkFailure) {
          if (isStaleNetworkFailure) {
            clearLocalSupabaseSession()
          }
          setUser(null)
          setError(null)
        } else {
          setError(sessionError.message)
          setUser(null)
        }
      } else {
        setUser(data?.session?.user ?? null)
        setError(null)
      }
    } catch (err: unknown) {
      if (!isMountedRef.current || currentSeq !== authSeqRef.current) return
      const message = err instanceof Error ? err.message : 'Unable to connect to authentication service'
      const isStaleNetworkFailure =
        isDemoModeAllowed() && /failed to fetch|network|timeout|timed out/i.test(message)
      if (isStaleNetworkFailure) {
        clearLocalSupabaseSession()
        setError(null)
      } else {
        setError(message)
      }
      setUser(null)
    } finally {
      if (isMountedRef.current && currentSeq === authSeqRef.current) {
        setLoading(false)
      }
    }
  }, [])

  useEffect(() => {
    isMountedRef.current = true

    if (!isSupabaseConfigured) {
      if (isDemoModeAllowed()) {
        if (getDemoSession()) {
          setUser(createDemoAuthUser())
        }
      }
      setLoading(false)
      return
    }

    // Run initial session check with bounded timeout
    verifySession()

    // Subscribe to auth state changes (remains listening if network recovers later)
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (!isMountedRef.current) return
      if (isDemoModeAllowed() && getDemoSession()) return

      // Invalidate any in-flight verifySession calls
      authSeqRef.current++

      if (session?.user) {
        setUser(session.user)
        setError(null)
      } else if (event === 'SIGNED_OUT') {
        setUser(null)
        setError(null)
        setIsPasswordRecovery(false)
      } else if (!session?.user) {
        setUser(null)
      }

      if (event === 'PASSWORD_RECOVERY') {
        setIsPasswordRecovery(true)
      }

      setLoading(false)
    })

    return () => {
      isMountedRef.current = false
      subscription.unsubscribe()
    }
  }, [verifySession])

  const retryAuthCheck = useCallback(async () => {
    setLoading(true)
    setError(null)
    await verifySession()
  }, [verifySession])

  const signUp = async (email: string, password: string) => {
    if (!isSupabaseConfigured) {
      return {
        data: null,
        error: { message: 'Supabase is not configured. Please see SUPABASE_SETUP.md for setup instructions.' },
      }
    }
    try {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
      })
      return { data, error }
    } catch (err) {
      console.error('signUp failed:', err)
      return { data: null, error: { message: 'Unable to connect to authentication service' } }
    }
  }

  const signIn = async (email: string, password: string) => {
    if (isDemoModeAllowed() && email.trim().toLowerCase() === DEMO_EMAIL) {
      if (validateDemoCredentials(email, password)) {
        authSeqRef.current++
        clearLocalSupabaseSession()
        setDemoSession()
        ensureDemoDataSeeded()
        const demoUser = createDemoAuthUser()
        setUser(demoUser)
        setError(null)
        setLoading(false)
        setIsPasswordRecovery(false)
        return { data: { user: demoUser, session: null }, error: null }
      }
      return { data: null, error: { message: 'Invalid demo credentials.' } }
    }
    if (!isSupabaseConfigured) {
      return {
        data: null,
        error: { message: 'Supabase is not configured. Please see SUPABASE_SETUP.md for setup instructions.' },
      }
    }
    try {
      clearDemoSession()
      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password,
      })
      return { data, error }
    } catch (err) {
      console.error('signIn failed:', err)
      return { data: null, error: { message: 'Unable to connect to authentication service' } }
    }
  }

  const signOut = async () => {
    authSeqRef.current++
    if (isDemoUser(user) || getDemoSession()) {
      clearDemoSession()
      clearLocalSupabaseSession()
      setUser(null)
      setError(null)
      setIsPasswordRecovery(false)
      return { error: null }
    }
    try {
      const { error } = await supabase.auth.signOut()
      return { error }
    } catch (err) {
      console.error('signOut failed:', err)
      return { error: { message: 'Unable to sign out' } }
    } finally {
      clearLocalSupabaseSession()
      setUser(null)
      setError(null)
      setIsPasswordRecovery(false)
    }
  }

  const resetPasswordForEmail = async (email: string) => {
    if (!isSupabaseConfigured) {
      return { error: { message: 'Supabase is not configured.' } }
    }
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/update-password`,
      })
      return { error }
    } catch (err) {
      console.error('resetPasswordForEmail failed:', err)
      return { error: { message: 'Unable to connect to authentication service' } }
    }
  }

  const updatePassword = async (password: string) => {
    if (!isSupabaseConfigured) {
      return { error: { message: 'Supabase is not configured.' } }
    }
    try {
      const { error } = await supabase.auth.updateUser({ password })
      return { error }
    } catch (err) {
      console.error('updatePassword failed:', err)
      return { error: { message: 'Unable to connect to authentication service' } }
    }
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        error,
        isPasswordRecovery,
        isConfigured: isSupabaseConfigured,
        retryAuthCheck,
        signUp,
        signIn,
        signOut,
        resetPasswordForEmail,
        updatePassword,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}
