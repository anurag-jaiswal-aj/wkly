import { useState } from 'react'
import { DailyPlanSummary } from '@/utils/dailyPlan'
import { reconcilePersonalPlan } from '@/utils/personalPlan'
import {
  computeTimeBudget,
  formatMinutes,
  type TaskEstimateMap,
} from '@/utils/timeBudget'
import { formatFocusedDuration } from '@/utils/statsUtils'
import type {
  PlanningInsight,
  TaskEstimateAccuracy,
  WeeklyExecutionSummary,
} from '@/utils/planningInsights'

const DURATION_OPTIONS = [
  { label: 'Not estimated', value: '' },
  { label: '15m', value: '15' },
  { label: '30m', value: '30' },
  { label: '45m', value: '45' },
  { label: '1h', value: '60' },
  { label: '1h 30m', value: '90' },
  { label: '2h', value: '120' },
  { label: '3h', value: '180' },
]

const CAPACITY_OPTIONS = [
  { label: 'Not set', value: '' },
  { label: '1h', value: '60' },
  { label: '2h', value: '120' },
  { label: '3h', value: '180' },
  { label: '4h', value: '240' },
  { label: '5h', value: '300' },
  { label: '6h', value: '360' },
  { label: '8h', value: '480' },
]

interface DailyPlanBarProps {
  plan: DailyPlanSummary
  personalPlanIds: string[]
  taskEstimates: TaskEstimateMap
  dailyCapacityMinutes: number | null
  focusedSecondsToday?: number
  insights?: PlanningInsight[]
  weeklySummary?: WeeklyExecutionSummary | null
  calibrationSuggestions?: TaskEstimateAccuracy[]
  onAcceptCalibration?: (taskId: string, suggestedMinutes: number) => void
  onDismissCalibration?: (taskId: string, sessionCount: number) => void
  onSetTaskEstimate: (taskId: string, minutes: number | null) => void
  onSetDailyCapacity: (minutes: number | null) => void
  onAddToPlan: (taskId: string) => void
  onRemoveFromPlan: (taskId: string) => void
  onMovePlanItem: (index: number, direction: 'up' | 'down') => void
  onResetPlan: () => void
  onFocusTask: (taskId: string) => void
  onToggleTask: (taskId: string, completed: boolean) => void
}

export default function DailyPlanBar({
  plan,
  personalPlanIds,
  taskEstimates,
  dailyCapacityMinutes,
  focusedSecondsToday = 0,
  insights = [],
  weeklySummary = null,
  calibrationSuggestions = [],
  onAcceptCalibration,
  onDismissCalibration,
  onSetTaskEstimate,
  onSetDailyCapacity,
  onAddToPlan,
  onRemoveFromPlan,
  onMovePlanItem,
  onResetPlan,
  onFocusTask,
  onToggleTask,
}: DailyPlanBarProps) {
  const [expanded, setExpanded] = useState(false)
  const [insightsOpen, setInsightsOpen] = useState(false)

  if (plan.totalPendingCount === 0) {
    return null
  }

  const { myPlan, suggested, nextRecommended } = reconcilePersonalPlan(
    personalPlanIds,
    plan.recommendations
  )

  const budget = computeTimeBudget(
    myPlan.map((r) => r.task),
    taskEstimates,
    dailyCapacityMinutes
  )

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
            {myPlan.length > 0 ? `${myPlan.length} planned · ` : ''}
            {plan.dueTodayPendingCount} today · {plan.overdueCount} overdue
            {plan.highPriorityPendingCount > 0 ? ` · ${plan.highPriorityPendingCount} high priority` : ''}
          </span>

          {myPlan.length > 0 && (
            <span
              role="status"
              aria-live="polite"
              className={`px-1.5 py-0.5 rounded font-medium tabular-nums ${
                budget.status === 'over_capacity'
                  ? 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300'
                  : budget.status === 'estimates_incomplete'
                  ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'
                  : 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300'
              }`}
            >
              {formatMinutes(budget.estimatedMinutes)}
              {budget.capacityMinutes !== null
                ? budget.remainingMinutes !== null && budget.remainingMinutes < 0
                  ? ` / ${formatMinutes(budget.capacityMinutes)} (Over by ${formatMinutes(Math.abs(budget.remainingMinutes))})`
                  : ` / ${formatMinutes(budget.capacityMinutes)} (${formatMinutes(budget.remainingMinutes ?? 0)} left)`
                : ' · Capacity not set'}
              {budget.unestimatedCount > 0 ? ` · ${budget.unestimatedCount} unestimated` : ''}
            </span>
          )}

          {focusedSecondsToday > 0 && (
            <span
              className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300 font-medium tabular-nums"
              data-testid="daily-plan-focused-today"
            >
              Focused: {formatFocusedDuration(focusedSecondsToday)}
            </span>
          )}

          {plan.isOverloaded && budget.status !== 'over_capacity' && (
            <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300 font-medium">
              Heavy load
            </span>
          )}
        </div>

        {nextRecommended && (
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-gray-500 dark:text-gray-400 hidden sm:inline">Next:</span>
            <span className="font-medium text-gray-900 dark:text-gray-100 truncate max-w-[180px] sm:max-w-[260px]">
              {nextRecommended.task.title}
            </span>
            <span className="text-gray-500 dark:text-gray-400 hidden md:inline">
              ({nextRecommended.reason})
            </span>
            <button
              type="button"
              onClick={() => onFocusTask(nextRecommended.task.id)}
              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-black text-white dark:bg-white dark:text-black font-medium hover:opacity-85 transition-opacity focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white"
              aria-label={`Focus on next recommended task: ${nextRecommended.task.title}`}
            >
              <span className="material-symbols-outlined text-xs" aria-hidden="true">center_focus_strong</span>
              <span>Focus</span>
            </button>
          </div>
        )}
      </div>

      {expanded && (
        <div
          id="daily-plan-list"
          className="max-w-7xl mx-auto mt-2 pt-2 border-t border-gray-200 dark:border-gray-800 space-y-3"
        >
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">
                My Plan ({myPlan.length})
              </span>
              <div className="flex items-center gap-2">
                <label htmlFor="daily-capacity-select" className="text-[11px] text-gray-500 dark:text-gray-400">
                  Available:
                </label>
                <select
                  id="daily-capacity-select"
                  value={dailyCapacityMinutes !== null ? String(dailyCapacityMinutes) : ''}
                  onChange={(e) => onSetDailyCapacity(e.target.value ? Number(e.target.value) : null)}
                  aria-label="Daily available capacity"
                  className="text-[11px] rounded border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 px-1.5 py-0.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white"
                >
                  {CAPACITY_OPTIONS.map((opt) => (
                    <option key={opt.label} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
                {myPlan.length > 0 && (
                  <button
                    type="button"
                    onClick={onResetPlan}
                    className="text-[11px] text-gray-500 hover:text-black dark:text-gray-400 dark:hover:text-white rounded px-1.5 py-0.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white"
                  >
                    Clear plan
                  </button>
                )}
              </div>
            </div>
            {myPlan.length === 0 ? (
              <p className="text-xs text-gray-500 dark:text-gray-400 py-1">
                No tasks selected yet. Add tasks from Suggested below to build your plan.
              </p>
            ) : (
              <ul className="space-y-1">
                {myPlan.map(({ task, reason }, index) => (
                  <li
                    key={task.id}
                    className="flex items-center justify-between gap-2 text-xs py-1 px-1.5 rounded bg-white/80 dark:bg-black/40 border border-gray-200/70 dark:border-gray-800"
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
                    <div className="flex items-center gap-1 flex-shrink-0">
                      <select
                        value={taskEstimates[task.id] ? String(taskEstimates[task.id]) : ''}
                        onChange={(e) => onSetTaskEstimate(task.id, e.target.value ? Number(e.target.value) : null)}
                        aria-label={`Estimated duration for ${task.title}`}
                        className="text-[11px] rounded border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 px-1 py-0.5 tabular-nums focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white"
                      >
                        {DURATION_OPTIONS.map((opt) => (
                          <option key={opt.label} value={opt.value}>{opt.label}</option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => onMovePlanItem(index, 'up')}
                        disabled={index === 0}
                        aria-label={`Move "${task.title}" up in My Plan`}
                        className="p-1 rounded text-gray-500 hover:text-black dark:hover:text-white disabled:opacity-30 focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white"
                      >
                        <span className="material-symbols-outlined text-sm" aria-hidden="true">arrow_upward</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onMovePlanItem(index, 'down')}
                        disabled={index === myPlan.length - 1}
                        aria-label={`Move "${task.title}" down in My Plan`}
                        className="p-1 rounded text-gray-500 hover:text-black dark:hover:text-white disabled:opacity-30 focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white"
                      >
                        <span className="material-symbols-outlined text-sm" aria-hidden="true">arrow_downward</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemoveFromPlan(task.id)}
                        aria-label={`Remove "${task.title}" from My Plan`}
                        className="p-1 rounded text-gray-500 hover:text-black dark:hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white"
                      >
                        <span className="material-symbols-outlined text-sm" aria-hidden="true">close</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onFocusTask(task.id)}
                        className="text-gray-700 dark:text-gray-300 hover:text-black dark:hover:text-white px-2 py-0.5 rounded border border-gray-300 dark:border-gray-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white"
                        aria-label={`Focus on task: ${task.title}`}
                      >
                        Focus
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {suggested.length > 0 && (
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400 mb-1">
                Suggested ({suggested.length})
              </div>
              <ul className="space-y-1">
                {suggested.slice(0, 5).map(({ task, reason }) => (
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
                    <div className="flex items-center gap-1 flex-shrink-0">
                      <button
                        type="button"
                        onClick={() => onAddToPlan(task.id)}
                        aria-label={`Add "${task.title}" to My Plan`}
                        className="text-gray-700 dark:text-gray-300 hover:text-black dark:hover:text-white px-2 py-0.5 rounded border border-gray-300 dark:border-gray-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white"
                      >
                        + Add
                      </button>
                      <button
                        type="button"
                        onClick={() => onFocusTask(task.id)}
                        className="text-gray-700 dark:text-gray-300 hover:text-black dark:hover:text-white px-2 py-0.5 rounded border border-gray-300 dark:border-gray-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white"
                        aria-label={`Focus on task: ${task.title}`}
                      >
                        Focus
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="pt-2 border-t border-gray-200 dark:border-gray-800">
            <button
              type="button"
              onClick={() => setInsightsOpen((v) => !v)}
              aria-expanded={insightsOpen}
              aria-controls="daily-plan-insights"
              className="flex items-center gap-1.5 text-xs font-medium text-gray-700 dark:text-gray-300 hover:text-black dark:hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white rounded px-1 py-0.5"
            >
              <span className="material-symbols-outlined text-sm" aria-hidden="true">
                {insightsOpen ? 'expand_more' : 'chevron_right'}
              </span>
              <span>Planning Insights</span>
              {calibrationSuggestions.length > 0 && (
                <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300 text-[10px] tabular-nums">
                  {calibrationSuggestions.length} calibration
                </span>
              )}
            </button>

            {insightsOpen && (
              <div id="daily-plan-insights" className="mt-2 space-y-2 text-xs">
                {weeklySummary && weeklySummary.sessionCount > 0 ? (
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-gray-600 dark:text-gray-400 tabular-nums">
                    <span>
                      This week: {formatFocusedDuration(weeklySummary.totalFocusedSeconds)} ({weeklySummary.sessionCount}{' '}
                      {weeklySummary.sessionCount === 1 ? 'session' : 'sessions'})
                    </span>
                    {weeklySummary.activeDaysCount > 0 && (
                      <span>
                        Avg active day: {formatFocusedDuration(weeklySummary.avgDailyFocusedSeconds)}
                      </span>
                    )}
                  </div>
                ) : (
                  <p className="text-gray-500 dark:text-gray-400">
                    No completed focus sessions recorded yet. Complete a Focus Mode session to unlock execution insights.
                  </p>
                )}

                {insights.length > 0 && (
                  <ul className="space-y-1 text-gray-700 dark:text-gray-300">
                    {insights.map((insight) => (
                      <li key={insight.id} className="flex items-start gap-1.5">
                        <span className="text-gray-400" aria-hidden="true">•</span>
                        <span>{insight.text}</span>
                      </li>
                    ))}
                  </ul>
                )}

                {calibrationSuggestions.length > 0 && (
                  <div className="space-y-1.5 pt-1">
                    <div className="text-[11px] font-medium uppercase tracking-wider text-gray-500 dark:text-gray-400">
                      Estimate Calibration
                    </div>
                    <ul className="space-y-1.5">
                      {calibrationSuggestions.map((item) => (
                        <li
                          key={item.taskId}
                          className="flex flex-wrap items-center justify-between gap-2 rounded border border-gray-200 dark:border-gray-800 px-2.5 py-1.5 bg-white dark:bg-gray-900"
                        >
                          <div className="min-w-0">
                            <span className="font-medium text-gray-900 dark:text-gray-100 truncate block">
                              {item.taskTitle}
                            </span>
                            <span className="text-[11px] text-gray-500 dark:text-gray-400 tabular-nums">
                              Est: {item.currentEstimateMinutes}m · Actual: {item.totalActualMinutes}m ({item.sessionCount} sessions)
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 flex-shrink-0">
                            {item.suggestedMinutes !== null && onAcceptCalibration && (
                              <button
                                type="button"
                                onClick={() => onAcceptCalibration(item.taskId, item.suggestedMinutes!)}
                                className="px-2 py-0.5 rounded bg-black dark:bg-white text-white dark:text-black font-medium hover:opacity-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white tabular-nums"
                                aria-label={`Accept suggested ${item.suggestedMinutes}m estimate for ${item.taskTitle}`}
                              >
                                Accept {item.suggestedMinutes}m
                              </button>
                            )}
                            {onDismissCalibration && (
                              <button
                                type="button"
                                onClick={() => onDismissCalibration(item.taskId, item.sessionCount)}
                                className="px-2 py-0.5 rounded border border-gray-300 dark:border-gray-700 text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white"
                                aria-label={`Keep current estimate for ${item.taskTitle}`}
                              >
                                Keep
                              </button>
                            )}
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  )
}
