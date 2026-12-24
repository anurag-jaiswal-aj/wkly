import React, { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { formatFocusClock, getFocusStorageKey, loadFocusState, tickFocusTimer, type FocusTimerState } from '@/utils/focusTimer'

export type AppNavDestination =
  | 'home'
  | 'inbox'
  | 'planner'
  | 'calendar'
  | 'projects'
  | 'goals'
  | 'routines'
  | 'focus'
  | 'insights'
  | 'activity'
  | 'templates'
  | 'knowledge'
  | 'settings'

interface AppShellProps {
  children: React.ReactNode
  activeDestination?: AppNavDestination
  onNavigate?: (destination: AppNavDestination) => void
  onOpenCommandPalette?: () => void
  onOpenNotifications?: () => void
  onOpenQuickCapture?: () => void
  unreadNotificationCount?: number
  inboxCount?: number
  overdueCount?: number
  userId?: string | null
}

interface NavItem {
  id: AppNavDestination
  label: string
  icon: string
  route: string
  mobile?: boolean
}

const NAV_ITEMS: NavItem[] = [
  { id: 'home', label: 'Home', icon: 'home', route: '/home', mobile: true },
  { id: 'inbox', label: 'Inbox', icon: 'inbox', route: '/inbox', mobile: true },
  { id: 'planner', label: 'Planner', icon: 'calendar_view_week', route: '/planner', mobile: true },
  { id: 'calendar', label: 'Calendar', icon: 'calendar_month', route: '/calendar', mobile: false },
  { id: 'projects', label: 'Projects', icon: 'folder', route: '/projects', mobile: false },
  { id: 'goals', label: 'Goals', icon: 'flag', route: '/goals', mobile: false },
  { id: 'routines', label: 'Routines', icon: 'repeat', route: '/routines', mobile: false },
  { id: 'focus', label: 'Focus', icon: 'center_focus_strong', route: '/focus', mobile: true },
  { id: 'insights', label: 'Insights', icon: 'analytics', route: '/insights', mobile: false },
  { id: 'activity', label: 'Activity', icon: 'history', route: '/activity', mobile: false },
  { id: 'templates', label: 'Templates', icon: 'library_books', route: '/templates', mobile: false },
  { id: 'knowledge', label: 'Knowledge', icon: 'menu_book', route: '/knowledge', mobile: false },
  { id: 'settings', label: 'Settings', icon: 'settings', route: '/settings', mobile: true },
]

function destinationFromPath(pathname: string): AppNavDestination {
  const match = NAV_ITEMS.find((item) => pathname === item.route || pathname.startsWith(`${item.route}/`))
  return match ? match.id : 'planner'
}

export default function AppShell({
  children,
  activeDestination,
  onNavigate,
  onOpenCommandPalette,
  onOpenNotifications,
  onOpenQuickCapture,
  unreadNotificationCount = 0,
  inboxCount = 0,
  overdueCount = 0,
  userId = null,
}: AppShellProps) {
  const navigate = useNavigate()
  const location = useLocation()
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false)
  const [miniTimer, setMiniTimer] = useState<FocusTimerState | null>(null)

  useEffect(() => {
    const key = getFocusStorageKey(userId)
    const readTimer = () => {
      try {
        const { state: loaded } = loadFocusState(window.localStorage, key)
        if (loaded.status === 'running' || loaded.status === 'paused') {
          const ticked = tickFocusTimer(loaded, Date.now()).state
          setMiniTimer(ticked.status === 'running' || ticked.status === 'paused' ? ticked : null)
        } else {
          setMiniTimer(null)
        }
      } catch {
        setMiniTimer(null)
      }
    }

    readTimer()
    const onStorage = (e: StorageEvent) => {
      if (e.key === key) readTimer()
    }
    const onSameTabUpdate = () => readTimer()
    window.addEventListener('storage', onStorage)
    window.addEventListener('wkly-focus-state-updated', onSameTabUpdate)

    let bc: BroadcastChannel | null = null
    if (typeof BroadcastChannel !== 'undefined') {
      bc = new BroadcastChannel('wkly-focus-sync')
      bc.onmessage = (e) => {
        if (!e.data?.userId || e.data.userId === userId) {
          readTimer()
        }
      }
    }

    const interval = window.setInterval(() => {
      setMiniTimer((prev) => {
        if (!prev || prev.status !== 'running') return prev
        const next = tickFocusTimer(prev, Date.now()).state
        return next.status === 'running' || next.status === 'paused' ? next : null
      })
    }, 1000)

    return () => {
      window.removeEventListener('storage', onStorage)
      window.removeEventListener('wkly-focus-state-updated', onSameTabUpdate)
      bc?.close()
      window.clearInterval(interval)
    }
  }, [userId, location.pathname])

  const resolvedActive: AppNavDestination = activeDestination ?? destinationFromPath(location.pathname)
  const overflowItems = NAV_ITEMS.filter((i) => !i.mobile)
  const isOverflowActive = overflowItems.some((i) => i.id === resolvedActive)

  const handleSelect = (item: NavItem) => {
    setMobileMoreOpen(false)
    if (onNavigate) {
      onNavigate(item.id)
      return
    }
    navigate(item.route)
  }

  return (
    <div className="min-h-screen flex bg-landing-canvas text-landing-text-primary font-landing-sans">
      {/* Desktop persistent sidebar (compact icon rail at lg/xl to preserve MonthView width, labeled at 2xl) */}
      <aside
        aria-label="Primary navigation"
        className="hidden lg:flex lg:flex-col lg:w-16 2xl:w-52 lg:shrink-0 lg:sticky lg:top-0 lg:h-screen border-r border-landing-border bg-white dark:bg-zinc-950 px-2 2xl:px-3 py-4"
      >
        <div className="flex items-center justify-center 2xl:justify-start gap-2 px-1 2xl:px-2 pb-5">
          <div className="w-7 h-7 rounded-landing-control bg-black text-white dark:bg-white dark:text-black flex items-center justify-center text-sm font-bold shrink-0">
            W
          </div>
          <span className="hidden 2xl:inline text-sm font-semibold tracking-tight text-landing-text-primary">
            Wkly
          </span>
        </div>

        <nav className="flex-1 flex flex-col gap-1" aria-label="Workspace destinations">
          {onOpenQuickCapture && (
            <button
              type="button"
              onClick={onOpenQuickCapture}
              title="Quick Capture Note"
              aria-label="Quick Capture Note"
              data-testid="open-quick-capture-btn"
              className="mb-1 w-full flex items-center justify-center 2xl:justify-between gap-2 px-2 2xl:px-2.5 py-2 rounded-landing-control border border-landing-border-subtle bg-landing-inset/70 text-xs font-medium text-landing-text-secondary hover:text-landing-text-primary hover:border-landing-border-default transition-colors"
            >
              <span className="flex items-center gap-2 min-w-0">
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="shrink-0"
                  aria-hidden="true"
                >
                  <path d="M12 20h9" />
                  <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
                </svg>
                <span className="hidden 2xl:inline truncate">Quick Note</span>
              </span>
            </button>
          )}
          {onOpenNotifications && (
            <button
              type="button"
              onClick={onOpenNotifications}
              title="Notifications & Reminders"
              aria-label={`Open Notification Center${unreadNotificationCount > 0 ? ` (${unreadNotificationCount} unread)` : ''}`}
              data-testid="open-notification-center-btn"
              className="mb-1 w-full flex items-center justify-center 2xl:justify-between gap-2 px-2 2xl:px-2.5 py-2 rounded-landing-control border border-landing-border-subtle bg-landing-inset/70 text-xs font-medium text-landing-text-secondary hover:text-landing-text-primary hover:border-landing-border-default transition-colors"
            >
              <span className="flex items-center gap-2 min-w-0">
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="shrink-0"
                  aria-hidden="true"
                >
                  <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
                  <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                </svg>
                <span className="hidden 2xl:inline truncate">Notifications</span>
              </span>
              {unreadNotificationCount > 0 && (
                <span
                  data-testid="notification-unread-badge"
                  className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-black text-white dark:bg-white dark:text-black text-[10px] font-semibold"
                >
                  {unreadNotificationCount > 99 ? '99+' : unreadNotificationCount}
                </span>
              )}
            </button>
          )}
          {onOpenCommandPalette && (
            <button
              type="button"
              onClick={onOpenCommandPalette}
              title="Command Center (Cmd/Ctrl+K)"
              aria-label="Open Command Center"
              className="mb-1.5 w-full flex items-center justify-center 2xl:justify-between gap-2 px-2 2xl:px-2.5 py-2 rounded-landing-control border border-landing-border-subtle bg-landing-inset/70 text-xs font-medium text-landing-text-secondary hover:text-landing-text-primary hover:border-landing-border-default transition-colors"
            >
              <span className="flex items-center gap-2 min-w-0">
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="shrink-0"
                  aria-hidden="true"
                >
                  <circle cx="11" cy="11" r="8" />
                  <line x1="21" y1="21" x2="16.65" y2="16.65" />
                </svg>
                <span className="hidden 2xl:inline truncate">Commands</span>
              </span>
              <kbd className="hidden 2xl:inline text-[10px] font-landing-mono text-landing-text-tertiary">
                ⌘K
              </kbd>
            </button>
          )}
          {NAV_ITEMS.map((item) => {
            const isActive = resolvedActive === item.id
            const badge =
              item.id === 'inbox' && inboxCount > 0
                ? inboxCount
                : item.id === 'home' && overdueCount > 0
                  ? overdueCount
                  : 0
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelect(item)}
                title={item.label}
                aria-label={item.label}
                aria-current={isActive ? 'page' : undefined}
                className={`relative w-full flex items-center justify-center 2xl:justify-start gap-2.5 px-2 2xl:px-2.5 py-2 rounded-landing-control text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-black text-white dark:bg-white dark:text-black'
                    : 'text-landing-text-secondary hover:text-landing-text-primary hover:bg-black/5 dark:hover:bg-white/10'
                }`}
              >
                <span
                  aria-hidden="true"
                  className="material-symbols-outlined text-[18px] leading-none w-[18px] h-[18px] shrink-0 overflow-hidden"
                >
                  {item.icon}
                </span>
                <span className="hidden 2xl:inline flex-1 text-left truncate">{item.label}</span>
                {badge > 0 && (
                  <span
                    className={`hidden 2xl:inline text-[11px] font-semibold tabular-nums px-1.5 py-0.5 rounded-full ${
                      isActive
                        ? 'bg-white/20 text-white dark:bg-black/20 dark:text-black'
                        : 'bg-black/5 dark:bg-white/10 text-landing-text-primary'
                    }`}
                  >
                    {badge > 99 ? '99+' : badge}
                  </span>
                )}
              </button>
            )
          })}
        </nav>
      </aside>

      {/* Main destination content */}
      <div className="flex-1 min-w-0 flex flex-col pb-16 lg:pb-0">
        {children}
      </div>

      {miniTimer && (miniTimer.status === 'running' || miniTimer.status === 'paused') && resolvedActive !== 'focus' && (
        <button
          type="button"
          onClick={() => (onNavigate ? onNavigate('focus') : navigate('/focus'))}
          data-testid="persistent-mini-timer"
          aria-label={`Return to Focus Mode (${formatFocusClock(miniTimer.remainingMs)} remaining)`}
          className="fixed bottom-20 right-4 lg:bottom-5 lg:right-5 z-30 inline-flex items-center gap-2 px-3 py-1.5 rounded-full border border-landing-border bg-white/95 dark:bg-zinc-900/95 text-landing-text-primary shadow-md backdrop-blur-sm hover:border-black dark:hover:border-white transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white"
        >
          <span className="material-symbols-outlined text-base" aria-hidden="true">timer</span>
          <span className="text-xs font-semibold tabular-nums">{formatFocusClock(miniTimer.remainingMs)}</span>
          {miniTimer.status === 'paused' && (
            <span className="text-[11px] text-landing-text-muted">Paused</span>
          )}
        </button>
      )}

      {/* Compact mobile bottom navigation with More menu for Insights & Templates */}
      <nav
        aria-label="Mobile navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 border-t border-landing-border bg-white/95 dark:bg-zinc-950/95 backdrop-blur-sm grid grid-cols-6 px-1 py-1"
      >
        {NAV_ITEMS.filter((i) => i.mobile).map((item) => {
          const isActive = resolvedActive === item.id
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelect(item)}
              aria-current={isActive ? 'page' : undefined}
              className={`flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-landing-control text-[10px] font-medium transition-colors ${
                isActive ? 'text-landing-text-primary' : 'text-landing-text-secondary'
              }`}
            >
              <span
                aria-hidden="true"
                className="material-symbols-outlined text-[20px] leading-none w-5 h-5 overflow-hidden"
              >
                {item.icon}
              </span>
              <span className="truncate max-w-full">{item.label}</span>
            </button>
          )
        })}
        <div className="relative flex items-center justify-center">
          <button
            type="button"
            onClick={() => setMobileMoreOpen((prev) => !prev)}
            aria-expanded={mobileMoreOpen}
            aria-haspopup="menu"
            aria-label="More destinations"
            className={`w-full flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-landing-control text-[10px] font-medium transition-colors ${
              isOverflowActive ? 'text-landing-text-primary' : 'text-landing-text-secondary'
            }`}
          >
            <span
              aria-hidden="true"
              className="material-symbols-outlined text-[20px] leading-none w-5 h-5 overflow-hidden"
            >
              more_horiz
            </span>
            <span className="truncate max-w-full">More</span>
          </button>
          {mobileMoreOpen && (
            <div
              role="menu"
              aria-label="Additional destinations"
              className="absolute bottom-14 right-1 w-44 rounded-landing-control border border-landing-border-strong bg-white dark:bg-zinc-950 shadow-landing-elevated p-1 flex flex-col gap-0.5 z-40"
            >
              {onOpenQuickCapture && (
            <button
              type="button"
              onClick={onOpenQuickCapture}
              title="Quick Capture Note"
              aria-label="Quick Capture Note"
              data-testid="open-quick-capture-btn"
              className="mb-1 w-full flex items-center justify-center 2xl:justify-between gap-2 px-2 2xl:px-2.5 py-2 rounded-landing-control border border-landing-border-subtle bg-landing-inset/70 text-xs font-medium text-landing-text-secondary hover:text-landing-text-primary hover:border-landing-border-default transition-colors"
            >
              <span className="flex items-center gap-2 min-w-0">
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="shrink-0"
                  aria-hidden="true"
                >
                  <path d="M12 20h9" />
                  <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
                </svg>
                <span className="hidden 2xl:inline truncate">Quick Note</span>
              </span>
            </button>
          )}
          {onOpenNotifications && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMobileMoreOpen(false)
                    onOpenNotifications()
                  }}
                  className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-landing-control text-xs font-medium text-landing-text-primary hover:bg-black/5 dark:hover:bg-white/10 transition-colors border-b border-landing-border-subtle mb-0.5"
                >
                  <span>Notifications</span>
                  {unreadNotificationCount > 0 && (
                    <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-black text-white dark:bg-white dark:text-black text-[10px] font-semibold">
                      {unreadNotificationCount > 99 ? '99+' : unreadNotificationCount}
                    </span>
                  )}
                </button>
              )}
              {onOpenCommandPalette && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMobileMoreOpen(false)
                    onOpenCommandPalette()
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-2 rounded-landing-control text-xs font-medium text-landing-text-primary hover:bg-black/5 dark:hover:bg-white/10 transition-colors border-b border-landing-border-subtle mb-0.5"
                >
                  <svg
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="shrink-0"
                    aria-hidden="true"
                  >
                    <circle cx="11" cy="11" r="8" />
                    <line x1="21" y1="21" x2="16.65" y2="16.65" />
                  </svg>
                  <span>Command Center</span>
                </button>
              )}
              {overflowItems.map((item) => {
                const isActive = resolvedActive === item.id
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="menuitem"
                    onClick={() => handleSelect(item)}
                    aria-current={isActive ? 'page' : undefined}
                    className={`w-full flex items-center gap-2 px-2.5 py-2 rounded-landing-control text-xs font-medium transition-colors ${
                      isActive
                        ? 'bg-black text-white dark:bg-white dark:text-black'
                        : 'text-landing-text-primary hover:bg-black/5 dark:hover:bg-white/10'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className="material-symbols-outlined text-[16px] leading-none w-4 h-4 shrink-0 overflow-hidden"
                    >
                      {item.icon}
                    </span>
                    <span>{item.label}</span>
                  </button>
                )
              })}
            </div>
          )}
        </div>
      </nav>
    </div>
  )
}
