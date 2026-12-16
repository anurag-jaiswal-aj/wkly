import { useState } from 'react'
import { DailyPlanSummary } from '@/utils/dailyPlan'

interface DailyPlanBarProps {
  plan: DailyPlanSummary
  onFocusTask: (taskId: string) => void
  onToggleTask: (taskId: string, completed: boolean) => void
}

export default function DailyPlanBar({
  plan,
  onFocusTask,
  onToggleTask,
}: DailyPlanBarProps) {
  const [expanded, setExpanded] = useState(false)

  if (plan.totalPendingCount === 0) {
    return null
  }

  const top = plan.topRecommendation

  return (
    <section
      aria-label="Daily plan"
      className="flex-shrink-0 border-b border-gray-200 dark:border-gray-800 bg-gray-50/70 dark:bg-gray-900/40 px-4 py-2"
    >
      <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            aria-expanded={expanded}
            aria-controls="daily-plan-list"
            className="inline-flex items-center gap-1 font-medium text-gray-800 dark:text-gray-200 hover:text-black dark:hover:text-white rounded px-1.5 py-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white"
          >
            <span className="material-symbols-outlined text-sm" aria-hidden="true">
              {expanded ? 'expand_less' : 'expand_more'}
            </span>
            <span>Daily Plan</span>
          </button>

          <span className="text-gray-600 dark:text-gray-400">
            {plan.dueTodayPendingCount} today · {plan.overdueCount} overdue
            {plan.highPriorityPendingCount > 0 ? ` · ${plan.highPriorityPendingCount} high priority` : ''}
          </span>

          {plan.isOverloaded && (
            <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300 font-medium">
              Heavy load
            </span>
          )}
        </div>

        {top && (
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-gray-500 dark:text-gray-400 hidden sm:inline">Next:</span>
            <span className="font-medium text-gray-900 dark:text-gray-100 truncate max-w-[180px] sm:max-w-[260px]">
              {top.task.title}
            </span>
            <span className="text-gray-500 dark:text-gray-400 hidden md:inline">
              ({top.reason})
            </span>
            <button
              type="button"
              onClick={() => onFocusTask(top.task.id)}
              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-black text-white dark:bg-white dark:text-black font-medium hover:opacity-85 transition-opacity focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white"
              aria-label={`Focus on next recommended task: ${top.task.title}`}
            >
              <span className="material-symbols-outlined text-xs" aria-hidden="true">center_focus_strong</span>
              <span>Focus</span>
            </button>
          </div>
        )}
      </div>

      {expanded && (
        <ul
          id="daily-plan-list"
          className="max-w-7xl mx-auto mt-2 pt-2 border-t border-gray-200 dark:border-gray-800 space-y-1.5"
        >
          {plan.recommendations.slice(0, 5).map(({ task, reason }) => (
            <li
              key={task.id}
              className="flex items-center justify-between gap-2 text-xs py-1 px-1.5 rounded hover:bg-gray-100 dark:hover:bg-gray-800/60"
            >
              <div className="flex items-center gap-2 min-w-0">
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={false}
                  aria-label={`Mark "${task.title}" as complete`}
                  onClick={() => onToggleTask(task.id, true)}
                  className="w-4 h-4 rounded border border-gray-400 dark:border-gray-600 flex-shrink-0 hover:border-black dark:hover:border-white focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white"
                />
                <span className="font-medium text-gray-900 dark:text-gray-100 truncate">
                  {task.title}
                </span>
                <span className="text-gray-500 dark:text-gray-400 truncate hidden sm:inline">
                  {reason}
                </span>
              </div>
              <button
                type="button"
                onClick={() => onFocusTask(task.id)}
                className="text-gray-700 dark:text-gray-300 hover:text-black dark:hover:text-white px-2 py-0.5 rounded border border-gray-300 dark:border-gray-700 flex-shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white"
                aria-label={`Focus on task: ${task.title}`}
              >
                Focus
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
