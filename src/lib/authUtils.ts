/**
 * Authentication and Async Resilience Utilities
 */

/**
 * Race helper that rejects if the target promise exceeds ms milliseconds.
 */
export function withTimeout<T>(promise: Promise<T>, ms: number, timeoutMsg: string): Promise<T> {
  let timerId: ReturnType<typeof setTimeout>
  const timeoutPromise = new Promise<never>((_, reject) => {
    timerId = setTimeout(() => reject(new Error(timeoutMsg)), ms)
  })
  return Promise.race([
    promise.finally(() => clearTimeout(timerId)),
    timeoutPromise,
  ])
}

/**
 * Safely extracts and validates a post-auth redirect destination from router location state.
 * Prevents open redirects and auth-route redirect loops.
 */
export function getRedirectDestination(state: unknown): string {
  const from = (state as { from?: { pathname?: string; search?: string; hash?: string } } | null)?.from
  if (!from?.pathname) return '/planner'

  const { pathname, search = '', hash = '' } = from
  // Must be a relative internal path and not protocol-relative (//)
  if (!pathname.startsWith('/') || pathname.startsWith('//')) {
    return '/planner'
  }
  const authRoutes = ['/login', '/register', '/forgot-password', '/update-password']
  if (authRoutes.includes(pathname)) {
    return '/planner'
  }
  return `${pathname}${search}${hash}`
}

/**
 * Checks whether an auth error represents an expired/invalid token rather than a network/service outage
 */
export function isExpiredTokenError(message?: string): boolean {
  if (!message) return false
  const lower = message.toLowerCase()
  return (
    lower.includes('refresh token') ||
    lower.includes('jwt') ||
    lower.includes('expired')
  )
}
