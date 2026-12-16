import { useMemo } from 'react'
import { Task } from '@/types'
import { format } from 'date-fns'
import { motion, AnimatePresence } from 'framer-motion'
import { getFocusHistoryStorageKey, loadFocusHistory } from '@/utils/focusTimer'
import {
  computeWeeklyFocusStats,
  computeWeeklyTaskStats,
  formatFocusedDuration,
  getDailyBarHeights,
} from '@/utils/statsUtils'

interface StatsPanelProps {
  tasks: Task[]
  weekStart: Date
  isOpen: boolean
  onToggle: () => void
  userId?: string | null
  focusVersion?: number
}

export default function StatsPanel({
  tasks,
  weekStart,
  isOpen,
  onToggle,
  userId,
  focusVersion = 0,
}: StatsPanelProps) {
  const taskStats = useMemo(
    () => computeWeeklyTaskStats(tasks, weekStart),
    [tasks, weekStart]
  )

  const focusStats = useMemo(() => {
    void focusVersion
    const storage = typeof window !== 'undefined' ? window.localStorage : null
    const history = loadFocusHistory(storage, getFocusHistoryStorageKey(userId))
    return computeWeeklyFocusStats(history, weekStart)
  }, [userId, weekStart, focusVersion])

  const maxTasks = Math.max(...taskStats.tasksByDay.map((d) => d.total), 1)
  const isEmptyWeek =
    taskStats.totalWeekTasks === 0 && focusStats.sessionsCompleted === 0

  return (
    <div className="border-b border-gray-200 dark:border-gray-800 bg-white dark:bg-black">
      <div className="max-w-[1600px] mx-auto px-4 sm:px-6">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={isOpen}
          aria-controls="weekly-stats-content"
          className="w-full py-3 flex items-center justify-between text-sm hover:opacity-70 transition-opacity focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white rounded"
        >
          <span className="font-medium">Weekly Stats</span>
          <motion.span
            animate={{ rotate: isOpen ? 180 : 0 }}
            transition={{ duration: 0.2 }}
            className="material-symbols-outlined text-lg"
            aria-hidden="true"
          >
            expand_more
          </motion.span>
        </button>

        <AnimatePresence>
          {isOpen && (
            <motion.div
              id="weekly-stats-content"
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="overflow-y-auto max-h-[45vh] sm:max-h-none sm:overflow-hidden"
            >
              <div className="pb-6 pt-2">
                {isEmptyWeek ? (
                  <div className="card p-6 text-center text-sm text-gray-500 dark:text-gray-400">
                    No tasks or focus sessions recorded for this week yet.
                  </div>
                ) : (
                  <>
                    {/* Metrics Grid */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4 mb-4">
                      {/* Completion Rate */}
                      <div className="card p-3 sm:p-4" data-testid="stats-completion-rate">
                        <div className="text-xs text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-1">
                          Completion Rate
                        </div>
                        <div className="text-2xl font-light tabular-nums">{taskStats.completionRate}%</div>
                        <div className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                          {taskStats.completedWeekTasks} of {taskStats.totalWeekTasks} tasks
                          {taskStats.highPriorityTotal > 0 && (
                            <span> · {taskStats.highPriorityCompleted}/{taskStats.highPriorityTotal} high</span>
                          )}
                        </div>
                      </div>

                      {/* Average Tasks Per Day */}
                      <div className="card p-3 sm:p-4" data-testid="stats-avg-tasks">
                        <div className="text-xs text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-1">
                          Avg Tasks / Day
                        </div>
                        <div className="text-2xl font-light tabular-nums">{taskStats.avgTasksPerDay}</div>
                        <div className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                          {taskStats.recurringTotalCount > 0
                            ? `${taskStats.recurringCompletedCount}/${taskStats.recurringTotalCount} recurring`
                            : 'this week'}
                        </div>
                      </div>

                      {/* Focus Time */}
                      <div className="card p-3 sm:p-4" data-testid="stats-focus-time">
                        <div className="text-xs text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-1">
                          Focus Time
                        </div>
                        <div className="text-2xl font-light tabular-nums">{focusStats.formattedDuration}</div>
                        <div className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                          {focusStats.sessionsCompleted}{' '}
                          {focusStats.sessionsCompleted === 1 ? 'session' : 'sessions'} · this browser
                        </div>
                      </div>

                      {/* Streak */}
                      <div className="card p-3 sm:p-4" data-testid="stats-streak">
                        <div className="text-xs text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-1">
                          Active Streak
                        </div>
                        <div className="text-2xl font-light tabular-nums">
                          {taskStats.streak} {taskStats.streak === 1 ? 'day' : 'days'}
                        </div>
                        <div className="text-xs text-gray-500 dark:text-gray-400 mt-1">in loaded view</div>
                      </div>
                    </div>

                    {/* Daily Breakdown Bar Chart */}
                    <div className="card p-3 sm:p-4">
                      <div className="text-xs text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-3">
                        Daily Breakdown
                      </div>
                      <div
                        className="flex items-end justify-between gap-1.5 sm:gap-2 h-24"
                        role="list"
                        aria-label="Weekly daily task completion breakdown"
                      >
                        {taskStats.tasksByDay.map((day, idx) => {
                          const { outerHeightPercent, completedInnerPercent } =
                            getDailyBarHeights(day.total, day.completed, maxTasks)

                          return (
                            <div
                              key={idx}
                              role="listitem"
                              aria-label={`${format(day.date, 'EEEE')}: ${day.completed} of ${day.total} tasks completed`}
                              className="flex-1 flex flex-col items-center gap-1"
                            >
                              <div className="w-full h-16 flex flex-col justify-end relative" aria-hidden="true">
                                <div
                                  style={{ height: `${outerHeightPercent}%` }}
                                  className="w-full bg-gray-200 dark:bg-gray-800 rounded-t transition-all duration-300 relative overflow-hidden"
                                >
                                  <div
                                    style={{ height: `${completedInnerPercent}%` }}
                                    className="w-full bg-black dark:bg-white absolute bottom-0 transition-all duration-300"
                                  />
                                </div>
                              </div>
                              <div className="text-xs text-gray-500 dark:text-gray-400">
                                {format(day.date, 'EEE')}
                              </div>
                              <div className="text-xs font-medium">
                                {day.completed}/{day.total}
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    </div>

                    {/* Top Focused Tasks */}
                    {Object.keys(focusStats.taskDurationSeconds).length > 0 && (
                      <div className="card p-3 sm:p-4" data-testid="stats-top-focused-tasks">
                        <div className="text-xs text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-3">
                          Top Focused Tasks
                        </div>
                        <ul className="space-y-2" aria-label="Top focused tasks this week">
                          {Object.entries(focusStats.taskDurationSeconds)
                            .filter(([, seconds]) => seconds > 0)
                            .sort(([, a], [, b]) => b - a)
                            .slice(0, 3)
                            .map(([taskId, seconds]) => {
                              const matchedTask = tasks.find((t) => t.id === taskId)
                              return (
                                <li
                                  key={taskId}
                                  className="flex items-center justify-between gap-3 text-sm"
                                >
                                  <span className="truncate text-gray-900 dark:text-gray-100">
                                    {matchedTask ? matchedTask.title : 'Deleted or outside view'}
                                  </span>
                                  <span className="text-xs font-medium tabular-nums text-gray-500 dark:text-gray-400 flex-shrink-0">
                                    {formatFocusedDuration(seconds)}
                                  </span>
                                </li>
                              )
                            })}
                        </ul>
                      </div>
                    )}
                  </>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  )
}
