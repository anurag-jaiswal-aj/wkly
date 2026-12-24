import React, { useEffect, useMemo, useState } from 'react'
import { format } from 'date-fns'
import type { Task } from '../types'
import type { TimeBlock } from '../utils/timeBlocks'
import type { ProjectsGoalsState } from '../utils/projectsAndGoals'
import type { WorkPreferences } from '../utils/workPreferences'
import {
  buildUpcomingOverdueOverview,
  generateNotifications,
  getReminderStatus,
  type NotificationCategory,
  type NotificationNavTarget,
  type NotificationState,
  type WklyNotification,
} from '../utils/notificationCenter'
import { formatReminderInstant, parseTaskReminderDateTime } from '../utils/reminderUtils'

export type NotificationCenterTab = 'feed' | 'reminders' | 'upcoming' | 'preferences'

interface NotificationCenterModalProps {
  isOpen: boolean
  onClose: () => void
  tasks: Task[]
  timeBlocks: TimeBlock[]
  projectsGoalsState: ProjectsGoalsState
  workPreferences: WorkPreferences
  notificationState: NotificationState
  browserPermission: NotificationPermission
  isBrowserSupported: boolean
  onRequestBrowserPermission: () => Promise<boolean>
  onUpdateWorkPreferences: (next: WorkPreferences) => void
  onMarkRead: (id: string, read: boolean) => void
  onMarkAllRead: (ids: string[]) => void
  onDismissNotification: (id: string) => void
  onClearDismissed: () => void
  onNavigateTarget: (target: NotificationNavTarget) => void
  onUpdateTaskReminder: (taskId: string, date: string, reminderTime: string | null, enabled: boolean) => Promise<void>
  onToggleTaskComplete?: (taskId: string) => Promise<void> | void
}

const CATEGORY_LABELS: Record<NotificationCategory | 'all', string> = {
  all: 'All',
  task_reminder: 'Reminders',
  task_deadline: 'Deadlines',
  overdue: 'Overdue',
  milestone: 'Milestones',
  scheduled: 'Scheduled',
}

export const NotificationCenterModal: React.FC<NotificationCenterModalProps> = ({
  isOpen,
  onClose,
  tasks,
  timeBlocks,
  projectsGoalsState,
  workPreferences,
  notificationState,
  browserPermission,
  isBrowserSupported,
  onRequestBrowserPermission,
  onUpdateWorkPreferences,
  onMarkRead,
  onMarkAllRead,
  onDismissNotification,
  onClearDismissed,
  onNavigateTarget,
  onUpdateTaskReminder,
  onToggleTaskComplete,
}) => {
  const [activeTab, setActiveTab] = useState<NotificationCenterTab>('feed')
  const [categoryFilter, setCategoryFilter] = useState<NotificationCategory | 'all'>('all')
  const [unreadOnly, setUnreadOnly] = useState(false)
  const [selectedTaskIdForReminder, setSelectedTaskIdForReminder] = useState<string>('')
  const [newReminderTime, setNewReminderTime] = useState<string>('09:00')
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null)
  const [editingTime, setEditingTime] = useState<string>('09:00')
  const [feedback, setFeedback] = useState<string | null>(null)

  useEffect(() => {
    if (!isOpen) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, onClose])

  useEffect(() => {
    if (!feedback) return
    const timer = window.setTimeout(() => setFeedback(null), 3000)
    return () => window.clearTimeout(timer)
  }, [feedback])

  const now = useMemo(() => new Date(), [])

  const allNotifications = useMemo(
    () =>
      generateNotifications({
        tasks,
        timeBlocks,
        projectsGoalsState,
        prefs: workPreferences,
        state: notificationState,
        now,
      }),
    [tasks, timeBlocks, projectsGoalsState, workPreferences, notificationState, now]
  )

  const activeNotifications = useMemo(
    () => allNotifications.filter((n) => !n.isDismissed),
    [allNotifications]
  )

  const filteredNotifications = useMemo(() => {
    return activeNotifications.filter((n) => {
      if (categoryFilter !== 'all' && n.category !== categoryFilter) return false
      if (unreadOnly && n.isRead) return false
      return true
    })
  }, [activeNotifications, categoryFilter, unreadOnly])

  const unreadCount = useMemo(
    () => activeNotifications.filter((n) => !n.isRead).length,
    [activeNotifications]
  )

  const overview = useMemo(
    () => buildUpcomingOverdueOverview(tasks, projectsGoalsState, now),
    [tasks, projectsGoalsState, now]
  )

  const tasksWithReminders = useMemo(
    () => tasks.filter((t) => Boolean(t.reminder_time)),
    [tasks]
  )

  const tasksWithoutReminders = useMemo(
    () => tasks.filter((t) => !t.completed && !t.reminder_time),
    [tasks]
  )

  if (!isOpen) return null

  const handleAddReminder = async (e: React.FormEvent) => {
    e.preventDefault()
    const target = tasks.find((t) => t.id === selectedTaskIdForReminder)
    if (!target || !newReminderTime) return
    const iso = formatReminderInstant(target.date, newReminderTime)
    await onUpdateTaskReminder(target.id, target.date, iso, true)
    setSelectedTaskIdForReminder('')
    setFeedback(`Reminder set for "${target.title}" at ${newReminderTime}`)
  }

  const handleSaveReminderEdit = async (task: Task) => {
    if (!editingTime) return
    const iso = formatReminderInstant(task.date, editingTime)
    await onUpdateTaskReminder(task.id, task.date, iso, true)
    setEditingTaskId(null)
    setFeedback(`Updated reminder for "${task.title}"`)
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Notification & Reminder Center"
      data-testid="notification-center-modal"
    >
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-zinc-200 bg-white text-zinc-900 shadow-2xl dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-4 dark:border-zinc-800">
          <div>
            <h2 className="text-lg font-semibold tracking-tight">Notification &amp; Reminder Center</h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              {unreadCount > 0 ? `${unreadCount} unread` : 'All caught up'} · Stay on top of reminders, deadlines &amp; milestones
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Notification Center"
            className="rounded-lg border border-zinc-200 px-2.5 py-1.5 text-xs font-medium text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
          >
            Close
          </button>
        </div>

        {/* Tabs */}
        <div className="flex flex-wrap gap-1 border-b border-zinc-200 px-5 py-2.5 dark:border-zinc-800" role="tablist">
          {([
            { id: 'feed', label: `Feed (${activeNotifications.length})` },
            { id: 'reminders', label: `Reminders (${tasksWithReminders.length})` },
            { id: 'upcoming', label: 'Upcoming & Overdue' },
            { id: 'preferences', label: 'Preferences' },
          ] as Array<{ id: NotificationCenterTab; label: string }>).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                activeTab === tab.id
                  ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                  : 'text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {feedback && (
          <div className="border-b border-zinc-200 bg-zinc-50 px-5 py-2 text-xs font-medium text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300">
            {feedback}
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {activeTab === 'feed' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1">
                  {(Object.keys(CATEGORY_LABELS) as Array<NotificationCategory | 'all'>).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCategoryFilter(cat)}
                      className={`rounded-md border px-2.5 py-1 text-xs ${
                        categoryFilter === cat
                          ? 'border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900'
                          : 'border-zinc-200 text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800'
                      }`}
                    >
                      {CATEGORY_LABELS[cat]}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-2">
                  <label className="flex cursor-pointer items-center gap-1.5 text-xs text-zinc-600 dark:text-zinc-300">
                    <input
                      type="checkbox"
                      checked={unreadOnly}
                      onChange={(e) => setUnreadOnly(e.target.checked)}
                      className="rounded border-zinc-300"
                    />
                    Unread only
                  </label>
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={() => onMarkAllRead(activeNotifications.map((n) => n.id))}
                      className="rounded-md border border-zinc-200 px-2.5 py-1 text-xs font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
                    >
                      Mark all read
                    </button>
                  )}
                  {Object.keys(notificationState.dismissedIds).length > 0 && (
                    <button
                      type="button"
                      onClick={onClearDismissed}
                      className="rounded-md border border-zinc-200 px-2.5 py-1 text-xs text-zinc-500 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
                    >
                      Restore dismissed
                    </button>
                  )}
                </div>
              </div>

              {filteredNotifications.length === 0 ? (
                <div className="rounded-lg border border-dashed border-zinc-200 p-8 text-center text-sm text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
                  No notifications match the current filter.
                </div>
              ) : (
                <ul className="space-y-2">
                  {filteredNotifications.map((item: WklyNotification) => (
                    <li
                      key={item.id}
                      className={`flex flex-col justify-between gap-3 rounded-lg border p-3.5 sm:flex-row sm:items-center ${
                        item.isRead
                          ? 'border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950'
                          : 'border-zinc-400 bg-zinc-50 dark:border-zinc-600 dark:bg-zinc-900'
                      }`}
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center gap-2">
                          {!item.isRead && (
                            <span className="h-2 w-2 shrink-0 rounded-full bg-zinc-900 dark:bg-zinc-100" aria-label="Unread" />
                          )}
                          <span className="rounded border border-zinc-200 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-zinc-600 dark:border-zinc-700 dark:text-zinc-300">
                            {CATEGORY_LABELS[item.category]}
                          </span>
                          <span className="truncate text-sm font-medium">{item.title}</span>
                        </div>
                        <p className="text-xs text-zinc-500 dark:text-zinc-400">{item.description}</p>
                      </div>
                      <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            onMarkRead(item.id, true)
                            onNavigateTarget(item.navTarget)
                            onClose()
                          }}
                          className="rounded-md bg-zinc-900 px-2.5 py-1 text-xs font-medium text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
                        >
                          Open
                        </button>
                        <button
                          type="button"
                          onClick={() => onMarkRead(item.id, !item.isRead)}
                          className="rounded-md border border-zinc-200 px-2.5 py-1 text-xs hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
                        >
                          {item.isRead ? 'Mark unread' : 'Mark read'}
                        </button>
                        <button
                          type="button"
                          onClick={() => onDismissNotification(item.id)}
                          className="rounded-md border border-zinc-200 px-2.5 py-1 text-xs text-zinc-500 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
                        >
                          Dismiss
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {activeTab === 'reminders' && (
            <div className="space-y-5">
              {/* Create Reminder */}
              <form onSubmit={handleAddReminder} className="rounded-lg border border-zinc-200 p-4 dark:border-zinc-800">
                <h3 className="mb-2.5 text-sm font-medium">Set Task Reminder</h3>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <select
                    value={selectedTaskIdForReminder}
                    onChange={(e) => setSelectedTaskIdForReminder(e.target.value)}
                    aria-label="Select task for reminder"
                    className="flex-1 rounded-md border border-zinc-200 bg-white px-3 py-1.5 text-xs dark:border-zinc-700 dark:bg-zinc-900"
                  >
                    <option value="">Select an incomplete task...</option>
                    {tasksWithoutReminders.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.title} ({t.date})
                      </option>
                    ))}
                  </select>
                  <input
                    type="time"
                    value={newReminderTime}
                    onChange={(e) => setNewReminderTime(e.target.value)}
                    aria-label="Reminder time"
                    className="rounded-md border border-zinc-200 bg-white px-3 py-1.5 text-xs dark:border-zinc-700 dark:bg-zinc-900"
                  />
                  <button
                    type="submit"
                    disabled={!selectedTaskIdForReminder}
                    className="rounded-md bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-40 dark:bg-zinc-100 dark:text-zinc-900"
                  >
                    Set Reminder
                  </button>
                </div>
              </form>

              {/* Existing Reminders */}
              {tasksWithReminders.length === 0 ? (
                <div className="rounded-lg border border-dashed border-zinc-200 p-8 text-center text-sm text-zinc-500 dark:border-zinc-800">
                  No task reminders configured yet.
                </div>
              ) : (
                <ul className="space-y-2">
                  {tasksWithReminders.map((task) => {
                    const status = getReminderStatus(task, now, notificationState)
                    const dt = parseTaskReminderDateTime(task.date, task.reminder_time)
                    const localHHMM = dt ? format(dt, 'HH:mm') : '09:00'
                    const isEditing = editingTaskId === task.id

                    return (
                      <li
                        key={task.id}
                        className="flex flex-col justify-between gap-3 rounded-lg border border-zinc-200 p-3.5 sm:flex-row sm:items-center dark:border-zinc-800"
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center gap-2">
                            <span className="rounded border border-zinc-200 px-1.5 py-0.5 text-[10px] font-medium uppercase dark:border-zinc-700">
                              {status}
                            </span>
                            <span className={`truncate text-sm font-medium ${task.completed ? 'line-through text-zinc-400' : ''}`}>
                              {task.title}
                            </span>
                          </div>
                          <p className="text-xs text-zinc-500 dark:text-zinc-400">
                            {task.date} · {dt ? format(dt, 'h:mm a') : task.reminder_time}
                          </p>
                        </div>

                        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                          {isEditing ? (
                            <>
                              <input
                                type="time"
                                value={editingTime}
                                onChange={(e) => setEditingTime(e.target.value)}
                                aria-label="Edit reminder time"
                                className="rounded border border-zinc-200 px-2 py-1 text-xs dark:border-zinc-700 dark:bg-zinc-900"
                              />
                              <button
                                type="button"
                                onClick={() => handleSaveReminderEdit(task)}
                                className="rounded bg-zinc-900 px-2.5 py-1 text-xs text-white dark:bg-zinc-100 dark:text-zinc-900"
                              >
                                Save
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingTaskId(null)}
                                className="rounded border border-zinc-200 px-2.5 py-1 text-xs dark:border-zinc-700"
                              >
                                Cancel
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingTaskId(task.id)
                                  setEditingTime(localHHMM)
                                }}
                                className="rounded border border-zinc-200 px-2.5 py-1 text-xs hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  onUpdateTaskReminder(
                                    task.id,
                                    task.date,
                                    task.reminder_time,
                                    task.reminder_enabled === false
                                  )
                                }
                                className="rounded border border-zinc-200 px-2.5 py-1 text-xs hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
                              >
                                {task.reminder_enabled === false ? 'Enable' : 'Disable'}
                              </button>
                              <button
                                type="button"
                                onClick={() => onUpdateTaskReminder(task.id, task.date, null, false)}
                                className="rounded border border-zinc-200 px-2.5 py-1 text-xs text-zinc-500 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
                              >
                                Remove
                              </button>
                              {!task.completed && onToggleTaskComplete && (
                                <button
                                  type="button"
                                  onClick={() => onToggleTaskComplete(task.id)}
                                  className="rounded bg-zinc-900 px-2.5 py-1 text-xs text-white dark:bg-zinc-100 dark:text-zinc-900"
                                >
                                  Complete
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </li>
                    )
                  })}
                </ul>
              )}
            </div>
          )}

          {activeTab === 'upcoming' && (
            <div className="space-y-5">
              {/* Overdue */}
              <section className="space-y-2">
                <h3 className="text-sm font-semibold">
                  Overdue ({overview.overdueTasks.length + overview.overdueMilestones.length})
                </h3>
                {overview.overdueTasks.length === 0 && overview.overdueMilestones.length === 0 ? (
                  <p className="text-xs text-zinc-500">Nothing overdue.</p>
                ) : (
                  <ul className="space-y-1.5">
                    {overview.overdueTasks.map((t) => (
                      <li key={t.id} className="flex items-center justify-between rounded-md border border-zinc-200 px-3 py-2 text-xs dark:border-zinc-800">
                        <span>{t.title} · <span className="text-zinc-500">{t.date}</span></span>
                        <button
                          type="button"
                          onClick={() => {
                            onNavigateTarget({ view: 'planner', date: t.date, taskId: t.id })
                            onClose()
                          }}
                          className="font-medium underline"
                        >
                          Planner
                        </button>
                      </li>
                    ))}
                    {overview.overdueMilestones.map(({ project, milestone }) => (
                      <li key={milestone.id} className="flex items-center justify-between rounded-md border border-zinc-200 px-3 py-2 text-xs dark:border-zinc-800">
                        <span>{project.name}: {milestone.title} · <span className="text-zinc-500">{milestone.targetDate}</span></span>
                        <button
                          type="button"
                          onClick={() => {
                            onNavigateTarget({ view: 'projects', projectId: project.id, milestoneId: milestone.id })
                            onClose()
                          }}
                          className="font-medium underline"
                        >
                          Project
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              {/* Due Today */}
              <section className="space-y-2">
                <h3 className="text-sm font-semibold">Due Today ({overview.dueTodayTasks.length})</h3>
                {overview.dueTodayTasks.length === 0 ? (
                  <p className="text-xs text-zinc-500">No tasks due today.</p>
                ) : (
                  <ul className="space-y-1.5">
                    {overview.dueTodayTasks.map((t) => (
                      <li key={t.id} className="flex items-center justify-between rounded-md border border-zinc-200 px-3 py-2 text-xs dark:border-zinc-800">
                        <span>{t.title}</span>
                        <button
                          type="button"
                          onClick={() => {
                            onNavigateTarget({ view: 'planner', date: t.date, taskId: t.id })
                            onClose()
                          }}
                          className="font-medium underline"
                        >
                          Open
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              {/* Tomorrow & Next 7 Days */}
              <section className="space-y-2">
                <h3 className="text-sm font-semibold">
                  Upcoming 7 Days ({overview.dueTomorrowTasks.length + overview.dueNext7DaysTasks.length + overview.upcomingMilestones.length})
                </h3>
                {overview.dueTomorrowTasks.length === 0 &&
                overview.dueNext7DaysTasks.length === 0 &&
                overview.upcomingMilestones.length === 0 ? (
                  <p className="text-xs text-zinc-500">No upcoming deadlines in the next 7 days.</p>
                ) : (
                  <ul className="space-y-1.5">
                    {[...overview.dueTomorrowTasks, ...overview.dueNext7DaysTasks].map((t) => (
                      <li key={t.id} className="flex items-center justify-between rounded-md border border-zinc-200 px-3 py-2 text-xs dark:border-zinc-800">
                        <span>{t.title} · <span className="text-zinc-500">{t.date}</span></span>
                        <button
                          type="button"
                          onClick={() => {
                            onNavigateTarget({ view: 'planner', date: t.date, taskId: t.id })
                            onClose()
                          }}
                          className="font-medium underline"
                        >
                          Planner
                        </button>
                      </li>
                    ))}
                    {overview.upcomingMilestones.map(({ project, milestone }) => (
                      <li key={milestone.id} className="flex items-center justify-between rounded-md border border-zinc-200 px-3 py-2 text-xs dark:border-zinc-800">
                        <span>{project.name}: {milestone.title} · <span className="text-zinc-500">{milestone.targetDate}</span></span>
                        <button
                          type="button"
                          onClick={() => {
                            onNavigateTarget({ view: 'projects', projectId: project.id, milestoneId: milestone.id })
                            onClose()
                          }}
                          className="font-medium underline"
                        >
                          Project
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          )}

          {activeTab === 'preferences' && (
            <div className="space-y-4 text-xs">
              <div className="rounded-lg border border-zinc-200 p-4 space-y-3 dark:border-zinc-800">
                <h3 className="text-sm font-medium">Delivery Channels</h3>
                <label className="flex items-center justify-between">
                  <span>In-app notifications</span>
                  <input
                    type="checkbox"
                    checked={workPreferences.notificationsInAppEnabled !== false}
                    onChange={(e) =>
                      onUpdateWorkPreferences({ ...workPreferences, notificationsInAppEnabled: e.target.checked })
                    }
                  />
                </label>
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p>Browser notifications (foreground only)</p>
                    <p className="text-[11px] text-zinc-500">
                      {!isBrowserSupported
                        ? 'Not supported in this browser.'
                        : browserPermission === 'granted'
                          ? 'Permission granted. Delivered while Wkly is open.'
                          : browserPermission === 'denied'
                            ? 'Permission denied in browser settings.'
                            : 'Requires explicit browser permission.'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {isBrowserSupported && browserPermission !== 'granted' && browserPermission !== 'denied' && (
                      <button
                        type="button"
                        onClick={async () => {
                          const granted = await onRequestBrowserPermission()
                          if (granted) {
                            onUpdateWorkPreferences({ ...workPreferences, notificationsBrowserEnabled: true })
                          }
                        }}
                        className="rounded border border-zinc-200 px-2.5 py-1 text-xs font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
                      >
                        Enable Browser Permission
                      </button>
                    )}
                    <input
                      type="checkbox"
                      disabled={!isBrowserSupported || browserPermission === 'denied'}
                      checked={Boolean(workPreferences.notificationsBrowserEnabled) && browserPermission === 'granted'}
                      onChange={(e) =>
                        onUpdateWorkPreferences({ ...workPreferences, notificationsBrowserEnabled: e.target.checked })
                      }
                    />
                  </div>
                </div>
              </div>

              <div className="rounded-lg border border-zinc-200 p-4 space-y-2.5 dark:border-zinc-800">
                <h3 className="text-sm font-medium">Categories</h3>
                {([
                  { key: 'notificationsTaskReminders', label: 'Task reminders' },
                  { key: 'notificationsUpcomingDeadlines', label: 'Upcoming task deadlines' },
                  { key: 'notificationsOverdue', label: 'Overdue tasks & milestones' },
                  { key: 'notificationsMilestones', label: 'Project milestones' },
                ] as const).map(({ key, label }) => (
                  <label key={key} className="flex items-center justify-between">
                    <span>{label}</span>
                    <input
                      type="checkbox"
                      checked={workPreferences[key] !== false}
                      onChange={(e) => onUpdateWorkPreferences({ ...workPreferences, [key]: e.target.checked })}
                    />
                  </label>
                ))}
              </div>

              <div className="rounded-lg border border-zinc-200 p-4 space-y-3 dark:border-zinc-800">
                <h3 className="text-sm font-medium">Quiet Hours &amp; Focus Mode</h3>
                <label className="flex items-center justify-between">
                  <span>Silence notifications during active Focus sessions</span>
                  <input
                    type="checkbox"
                    checked={workPreferences.notificationsRespectFocusMode !== false}
                    onChange={(e) =>
                      onUpdateWorkPreferences({ ...workPreferences, notificationsRespectFocusMode: e.target.checked })
                    }
                  />
                </label>
                <label className="flex items-center justify-between">
                  <span>Enable quiet hours</span>
                  <input
                    type="checkbox"
                    checked={Boolean(workPreferences.notificationsQuietHoursEnabled)}
                    onChange={(e) =>
                      onUpdateWorkPreferences({ ...workPreferences, notificationsQuietHoursEnabled: e.target.checked })
                    }
                  />
                </label>
                {workPreferences.notificationsQuietHoursEnabled && (
                  <div className="flex items-center gap-3">
                    <label className="flex items-center gap-1.5">
                      <span>From</span>
                      <input
                        type="time"
                        value={workPreferences.notificationsQuietHoursStart || '22:00'}
                        onChange={(e) =>
                          onUpdateWorkPreferences({ ...workPreferences, notificationsQuietHoursStart: e.target.value })
                        }
                        className="rounded border border-zinc-200 px-2 py-1 dark:border-zinc-700 dark:bg-zinc-900"
                      />
                    </label>
                    <label className="flex items-center gap-1.5">
                      <span>To</span>
                      <input
                        type="time"
                        value={workPreferences.notificationsQuietHoursEnd || '08:00'}
                        onChange={(e) =>
                          onUpdateWorkPreferences({ ...workPreferences, notificationsQuietHoursEnd: e.target.value })
                        }
                        className="rounded border border-zinc-200 px-2 py-1 dark:border-zinc-700 dark:bg-zinc-900"
                      />
                    </label>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
