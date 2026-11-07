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
    promise.then((res) => {
      clearTimeout(timerId)
      return res
    }),
    timeoutPromise,
  ])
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
