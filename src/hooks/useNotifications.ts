import { useEffect, useState } from 'react'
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

  const requestPermission = async () => {
    if (!('Notification' in window)) {
      return false
    }

    const result = await Notification.requestPermission()
    setPermission(result)
    return result === 'granted'
  }

  const showNotification = (title: string, options?: NotificationOptions) => {
    if (!('Notification' in window)) {
      return
    }

    if (Notification.permission === 'granted') {
      const notification = new Notification(title, {
        icon: '/favicon.svg',
        badge: '/favicon.svg',
        ...options
      })

      // Auto close after 5 seconds
      setTimeout(() => notification.close(), 5000)

      return notification
    } else if (Notification.permission === 'default') {
      requestPermission().then(granted => {
        if (granted) {
          showNotification(title, options)
        }
      })
    }
  }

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
  useEffect(() => {
    const checkReminders = () => {
      const now = new Date()
      
      tasks.forEach(task => {
        // Skip completed tasks
        if (task.completed) return

        // Check if task has a reminder time set
        if (task.reminder_time) {
          const taskDateTime = parseTaskReminderDateTime(task.date, task.reminder_time)
          
          if (taskDateTime) {
            // Check if reminder is due (within the last minute)
            const diffMs = now.getTime() - taskDateTime.getTime()

            if (diffMs >= 0 && diffMs < 60000) { // Within last minute
              try {
                // Check if we've already notified (using localStorage)
                const notifiedKey = `wkly_notified_${userId || 'anon'}_${task.id}-${task.date}-${task.reminder_time}`
                if (!localStorage.getItem(notifiedKey)) {
                  onReminder(task)
                  localStorage.setItem(notifiedKey, 'true')

                  // Clean up old notification records after 24 hours
                  setTimeout(() => {
                    try {
                      localStorage.removeItem(notifiedKey)
                    } catch {
                      // ignore storage cleanup failures
                    }
                  }, 24 * 60 * 60 * 1000)
                }
              } catch {
                // In private mode or quota exceeded, deliver reminder
                onReminder(task)
              }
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

              if (hour === 9 && minute === 0) {
                try {
                  const notifiedKey = `wkly_daily_${userId || 'anon'}_${task.id}-${task.date}`
                  if (!localStorage.getItem(notifiedKey)) {
                    onReminder(task)
                    localStorage.setItem(notifiedKey, 'true')
                  }
                } catch {
                  onReminder(task)
                }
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
    
    // Check immediately on mount
    checkReminders()

    return () => {
      clearInterval(interval)
    }
  }, [tasks, onReminder, userId])
}
