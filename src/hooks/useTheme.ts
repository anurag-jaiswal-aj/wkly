import { useSyncExternalStore, useCallback } from 'react'

const THEME_KEY = 'theme'
const THEME_EVENT = 'wkly-theme-change'

export type ThemeMode = 'dark' | 'light'

function getStoredTheme(): ThemeMode | null {
  if (typeof window === 'undefined') return null
  try {
    const saved = localStorage.getItem(THEME_KEY)
    if (saved === 'dark' || saved === 'light') return saved
    return null
  } catch {
    return null
  }
}

function setStoredTheme(isDark: boolean): void {
  if (typeof window === 'undefined') return
  try {
    localStorage.setItem(THEME_KEY, isDark ? 'dark' : 'light')
  } catch {
    // Graceful fallback for restricted storage environments
  }
}

function getSystemPreference(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false
  return window.matchMedia('(prefers-color-scheme: dark)').matches
}

function computeTheme(): boolean {
  const saved = getStoredTheme()
  if (saved === 'dark') return true
  if (saved === 'light') return false
  return getSystemPreference()
}

// In-memory single source of truth across all useTheme instances
let currentIsDark: boolean = computeTheme()
const listeners = new Set<() => void>()

function applyDOMTheme(isDark: boolean): void {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  if (isDark) {
    root.classList.add('dark')
  } else {
    root.classList.remove('dark')
  }
}

function notifySubscribers(): void {
  listeners.forEach((listener) => {
    try {
      listener()
    } catch (e) {
      console.error('Error notifying theme listener:', e)
    }
  })
}

function dispatchThemeEvent(isDark: boolean): void {
  if (typeof window === 'undefined') return
  window.dispatchEvent(
    new CustomEvent(THEME_EVENT, {
      detail: { isDark, theme: isDark ? 'dark' : 'light' },
    })
  )
}

function updateTheme(next: boolean, persist = true): void {
  if (next === currentIsDark) return
  currentIsDark = next
  applyDOMTheme(next)
  if (persist) {
    setStoredTheme(next)
  }
  notifySubscribers()
  dispatchThemeEvent(next)
}

// Global listeners registered once at module evaluation
if (typeof window !== 'undefined') {
  // Apply initial theme class immediately to prevent any unstyled flash
  applyDOMTheme(currentIsDark)

  // 1. Cross-tab synchronization
  window.addEventListener('storage', (e: StorageEvent) => {
    if (e.key === THEME_KEY) {
      const next = computeTheme()
      if (next !== currentIsDark) {
        currentIsDark = next
        applyDOMTheme(next)
        notifySubscribers()
        dispatchThemeEvent(next)
      }
    }
  })

  // 2. OS preference synchronization (active when user has no explicit localStorage override)
  if (window.matchMedia) {
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)')
    const handleMediaChange = (e: MediaQueryListEvent | MediaQueryList) => {
      if (!getStoredTheme()) {
        const next = e.matches
        if (next !== currentIsDark) {
          currentIsDark = next
          applyDOMTheme(next)
          notifySubscribers()
          dispatchThemeEvent(next)
        }
      }
    }

    if (mediaQuery.addEventListener) {
      mediaQuery.addEventListener('change', handleMediaChange)
    } else {
      mediaQuery.addListener(handleMediaChange)
    }
  }

  // 3. Custom window event listener for external callers
  window.addEventListener(THEME_EVENT, (e: Event) => {
    const customEvent = e as CustomEvent<{ isDark?: boolean; theme?: ThemeMode }>
    let next: boolean | null = null
    if (typeof customEvent.detail?.isDark === 'boolean') {
      next = customEvent.detail.isDark
    } else if (customEvent.detail?.theme === 'dark') {
      next = true
    } else if (customEvent.detail?.theme === 'light') {
      next = false
    }

    if (next !== null && next !== currentIsDark) {
      currentIsDark = next
      applyDOMTheme(next)
      setStoredTheme(next)
      notifySubscribers()
    }
  })
}

function subscribe(callback: () => void): () => void {
  listeners.add(callback)
  return () => {
    listeners.delete(callback)
  }
}

function getSnapshot(): boolean {
  return currentIsDark
}

function getServerSnapshot(): boolean {
  return false
}

export function useTheme() {
  const isDark = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)

  const toggleTheme = useCallback(() => {
    updateTheme(!currentIsDark, true)
  }, [])

  const setTheme = useCallback((theme: ThemeMode | boolean) => {
    const next = typeof theme === 'boolean' ? theme : theme === 'dark'
    updateTheme(next, true)
  }, [])

  return { isDark, toggleTheme, setTheme }
}
