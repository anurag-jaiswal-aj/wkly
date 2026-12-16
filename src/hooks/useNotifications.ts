import { useCallback, useEffect, useRef, useState } from 'react'
import { Task } from '@/types'
import { parseISO, isToday, format } from 'date-fns'
import { parseTaskReminderDateTime } from '../utils/reminderUtils'

export { parseTaskReminderDateTime }

export function useNotifications() {
  const [permission, setPermission] = useState<NotificationPermission>('default')

  useEffect(() => {
    if ('Notification' in window) {
      setPermission(Notification.permission)
    }
  }, [])

  const requestPermission = useCallback(async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      return false
    }

    const result = await Notification.requestPermission()
    setPermission(result)
    return result === 'granted'
  }, [])

  const showNotification = useCallback((title: string, options?: NotificationOptions): boolean => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      return false
    }

    if (Notification.permission === 'granted') {
      try {
        const notification = new Notification(title, {
          icon: '/favicon.svg',
          badge: '/favicon.svg',
          ...options
        })

        // Auto close after 5 seconds
        setTimeout(() => notification.close(), 5000)

        return true
      } catch {
        return false
      }
    }

    return false
  }, [])

  const notifyTaskReminder = (task: Task) => {
    try {
      const reminderDate = parseTaskReminderDateTime(task.date, task.reminder_time)
      const timeStr = reminderDate ? format(reminderDate, 'h:mm a') : ''

      showNotification('⏰ Task Reminder', {
        body: `${task.title}${timeStr ? ` at ${timeStr}` : ''}`,
        tag: `task-${task.id}`,
        requireInteraction: false,
        silent: false
      })
    } catch {
      // Graceful fallback
    }
  }

  const notifyTaskDue = (task: Task) => {
    showNotification('📅 Task Due Today', {
      body: task.title,
      tag: `due-${task.id}`,
      requireInteraction: false
    })
  }

  return {
    permission,
    requestPermission,
    showNotification,
    notifyTaskReminder,
    notifyTaskDue,
    isSupported: 'Notification' in window
  }
}

export function useReminderChecker(
  tasks: Task[],
  onReminder: (task: Task) => void,
  userId?: string | null
) {
  const onReminderRef = useRef(onReminder)
  onReminderRef.current = onReminder
  const inMemoryNotifiedRef = useRef<Set<string>>(new Set())

  useEffect(() => {
    const cleanupTimeouts = new Set<ReturnType<typeof setTimeout>>()

    const deliverOnce = (notifiedKey: string, task: Task, scheduleCleanup: boolean) => {
      if (inMemoryNotifiedRef.current.has(notifiedKey)) return
      try {
        if (localStorage.getItem(notifiedKey)) {
          inMemoryNotifiedRef.current.add(notifiedKey)
          return
        }
      } catch {
        // Ignore storage read failures in private browsing
      }

      inMemoryNotifiedRef.current.add(notifiedKey)
      onReminderRef.current(task)

      try {
        localStorage.setItem(notifiedKey, 'true')
        if (scheduleCleanup) {
          const timeoutId = setTimeout(() => {
            cleanupTimeouts.delete(timeoutId)
            try {
              localStorage.removeItem(notifiedKey)
            } catch {
              // ignore storage cleanup failures
            }
          }, 24 * 60 * 60 * 1000)
          cleanupTimeouts.add(timeoutId)
        }
      } catch {
        // In private mode or quota exceeded, in-memory deduplication still prevents duplicates
      }
    }

    const checkReminders = () => {
      const now = new Date()
      
      tasks.forEach(task => {
        // Skip completed tasks
        if (task.completed) return

        // Check if task has an enabled reminder time set
        if (task.reminder_time && task.reminder_enabled !== false) {
          const taskDateTime = parseTaskReminderDateTime(task.date, task.reminder_time)
          
          if (taskDateTime) {
            // Check if reminder is due (within the last minute)
            const diffMs = now.getTime() - taskDateTime.getTime()

            if (diffMs >= 0 && diffMs < 60000) { // Within last minute
              const notifiedKey = `wkly_notified_${userId || 'anon'}_${task.id}-${task.date}-${task.reminder_time}`
              deliverOnce(notifiedKey, task, true)
            }
          }
        }

        // Daily reminder for due tasks (at 9 AM)
        if (task.date && !task.completed) {
          try {
            const parsedDate = parseISO(task.date)
            if (!isNaN(parsedDate.getTime()) && isToday(parsedDate)) {
              const hour = now.getHours()
              const minute = now.getMinutes()

              if (hour === 9 && minute < 30) {
                const notifiedKey = `wkly_daily_${userId || 'anon'}_${task.id}-${task.date}`
                deliverOnce(notifiedKey, task, false)
              }
            }
          } catch {
            // Ignore invalid task date
          }
        }
      })
    }

    // Check every minute
    const interval = setInterval(checkReminders, 60000)

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        checkReminders()
      }
    }

    document.addEventListener('visibilitychange', handleVisibilityOrFocus)
    window.addEventListener('focus', handleVisibilityOrFocus)

    // Check immediately on mount
    checkReminders()

    return () => {
      clearInterval(interval)
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus)
      window.removeEventListener('focus', handleVisibilityOrFocus)
      cleanupTimeouts.forEach(clearTimeout)
      cleanupTimeouts.clear()
    }
  }, [tasks, userId])
}
