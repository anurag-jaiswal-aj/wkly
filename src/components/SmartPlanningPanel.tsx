import { useMemo, useState } from 'react'
import { addDays, format, parseISO } from 'date-fns'
import type { Task } from '@/types'
import type { TimeBlock } from '@/utils/timeBlocks'
import type { TaskEstimateMap } from '@/utils/timeBudget'
import type { FocusSessionRecord } from '@/utils/focusTimer'
import type { Goal, Project } from '@/utils/projectsAndGoals'
import { getDayScheduleForDate, type WorkPreferences } from '@/utils/workPreferences'
import {
  categorizeTasksForPlanning,
  computePlanningInsights,
  computeSmartDailyCapacity,
  computeWeeklyWorkload,
  generateSchedulingSuggestions,
  SMART_PLAN_GROUP_LABELS,
  validateSchedulingSuggestion,
  type SchedulingSuggestion,
  type SmartPlanGroupId,
} from '@/utils/smartPlanner'
import { Button, Card } from './ui'

interface SmartPlanningPanelProps {
  tasks: Task[]
  timeBlocks: TimeBlock[]
  estimates: TaskEstimateMap
  focusHistory: FocusSessionRecord[]
  todayStr: string
  weekStart: Date
  dailyCapacityMinutes: number | null
  taskProjectMap: Record<string, string>
  projects: Project[]
  goals: Goal[]
  workPreferences?: WorkPreferences
  onAcceptSuggestion: (suggestion: SchedulingSuggestion) => void
  onFocusTask: (taskId: string) => void
}

function formatClock(minutes: number): string {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

export default function SmartPlanningPanel({
  tasks,
  timeBlocks,
  estimates,
  focusHistory,
  todayStr,
  weekStart,
  dailyCapacityMinutes,
  taskProjectMap,
  projects,
  goals,
  workPreferences,
  onAcceptSuggestion,
  onFocusTask,
}: SmartPlanningPanelProps) {
  const [targetOffset, setTargetOffset] = useState<0 | 1>(0)
  const [dismissedIds, setDismissedIds] = useState<Set<string>>(() => new Set())

  const targetDate = targetOffset === 0 ? todayStr : format(addDays(parseISO(todayStr), 1), 'yyyy-MM-dd')

  const groups = useMemo(
    () =>
      categorizeTasksForPlanning(tasks, {
        todayStr,
        estimates,
        timeBlocks,
        taskProjectMap,
        projects,
        goals,
      }),
    [tasks, todayStr, estimates, timeBlocks, taskProjectMap, projects, goals]
  )

  const capacity = useMemo(
    () =>
      computeSmartDailyCapacity(
        tasks.filter((t) => t.date === todayStr),
        timeBlocks,
        estimates,
        focusHistory,
        todayStr,
        dailyCapacityMinutes
      ),
    [tasks, timeBlocks, estimates, focusHistory, todayStr, dailyCapacityMinutes]
  )

  const targetDateSchedule = workPreferences
    ? getDayScheduleForDate(workPreferences, targetDate)
    : null
  const isTargetDayDisabled = Boolean(targetDateSchedule && !targetDateSchedule.enabled)

  const weekly = useMemo(
    () =>
      computeWeeklyWorkload(
        format(weekStart, 'yyyy-MM-dd'),
        tasks,
        timeBlocks,
        estimates,
        dailyCapacityMinutes,
        todayStr,
        workPreferences
      ),
    [weekStart, tasks, timeBlocks, estimates, dailyCapacityMinutes, todayStr, workPreferences]
  )

  const suggestions = useMemo(
    () =>
      generateSchedulingSuggestions(tasks, timeBlocks, estimates, {
        targetDate,
        todayStr,
        maxSuggestions: 5,
        workPreferences,
      }).filter((s) => !dismissedIds.has(`${s.taskId}-${s.date}`)),
    [tasks, timeBlocks, estimates, targetDate, todayStr, dismissedIds, workPreferences]
  )

  const tasksById = useMemo(() => new Map(tasks.map((t) => [t.id, t])), [tasks])

  const insights = useMemo(() => {
    const blockedIds = new Set(timeBlocks.map((b) => b.taskId))
    const unscheduledHighPriority = tasks.filter(
      (t) => !t.completed && t.priority === 'high' && !blockedIds.has(t.id)
    ).length
    return computePlanningInsights(weekly, unscheduledHighPriority)
  }, [tasks, timeBlocks, weekly])

  const handleAcceptAll = () => {
    for (const s of suggestions) {
      if (validateSchedulingSuggestion(s, timeBlocks, tasksById).ok) {
        onAcceptSuggestion(s)
      }
    }
  }

  const activeGroups: SmartPlanGroupId[] = ['must_do', 'important', 'quick_wins', 'upcoming', 'deferred']

  return (
    <div className="px-4 pb-10 sm:px-6 lg:px-8 space-y-4">
      <div className="max-w-4xl mx-auto space-y-4">
        {/* Actionable Planning Observations */}
        {insights.length > 0 && (
          <Card className="p-4 sm:p-5 space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider font-landing-mono text-landing-text-tertiary">
              Planning Observations
            </h3>
            <ul className="space-y-1.5 text-xs text-landing-text-secondary">
              {insights.map((item) => (
                <li key={item.id} className="flex items-start gap-2">
                  <span aria-hidden="true" className="text-landing-text-tertiary mt-0.5">•</span>
                  <span>{item.message}</span>
                </li>
              ))}
            </ul>
          </Card>
        )}

        {/* Daily Capacity & Actual Focus Breakdown */}
        <Card className="p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-landing-text-primary">
              Today&apos;s Capacity &amp; Workload
            </h3>
            {capacity.isOverloaded && (
              <span className="text-[11px] font-medium px-2 py-0.5 rounded-full border border-landing-border-strong bg-landing-inset text-landing-text-primary">
                Over capacity
              </span>
            )}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div>
              <div className="text-landing-text-tertiary">Blocked</div>
              <div className="text-base font-semibold tabular-nums">{capacity.blockedMinutes}m</div>
            </div>
            <div>
              <div className="text-landing-text-tertiary">Est. Unblocked</div>
              <div className="text-base font-semibold tabular-nums">{capacity.estimatedUnblockedMinutes}m</div>
            </div>
            <div>
              <div className="text-landing-text-tertiary">Actual Focus</div>
              <div className="text-base font-semibold tabular-nums">{capacity.actualFocusMinutes}m</div>
            </div>
            <div>
              <div className="text-landing-text-tertiary">Remaining Capacity</div>
              <div className="text-base font-semibold tabular-nums">
                {capacity.remainingCapacityMinutes !== null ? `${capacity.remainingCapacityMinutes}m` : 'Not set'}
              </div>
            </div>
          </div>
        </Card>

        {/* Smart Scheduling Assistant */}
        <Card className="p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-landing-text-primary">
                Smart Scheduling Suggestions
              </h3>
              <p className="text-xs text-landing-text-secondary">
                Deterministic free slots respecting existing time blocks. Preview before applying.
              </p>
            </div>
            <div className="flex items-center gap-1 bg-landing-inset p-0.5 rounded-landing-control border border-landing-border-subtle">
              <button
                type="button"
                aria-pressed={targetOffset === 0}
                onClick={() => setTargetOffset(0)}
                className={`px-2.5 py-1 text-xs font-medium rounded-landing-control transition-colors ${
                  targetOffset === 0 ? 'bg-black text-white dark:bg-white dark:text-black' : 'text-landing-text-secondary'
                }`}
              >
                Today
              </button>
              <button
                type="button"
                aria-pressed={targetOffset === 1}
                onClick={() => setTargetOffset(1)}
                className={`px-2.5 py-1 text-xs font-medium rounded-landing-control transition-colors ${
                  targetOffset === 1 ? 'bg-black text-white dark:bg-white dark:text-black' : 'text-landing-text-secondary'
                }`}
              >
                Tomorrow
              </button>
            </div>
          </div>

          {suggestions.length === 0 ? (
            <p className="text-xs text-landing-text-secondary">
              {isTargetDayDisabled
                ? `${targetDate} is marked as a non-working day in Work Preferences.`
                : `No unscheduled suggestions available for ${targetDate}.`}
            </p>
          ) : (
            <div className="space-y-2">
              {suggestions.length > 1 && (
                <div className="flex justify-end">
                  <Button size="xs" variant="secondary" onClick={handleAcceptAll}>
                    Accept all ({suggestions.length})
                  </Button>
                </div>
              )}
              <ul className="divide-y divide-landing-border-subtle">
              {suggestions.map((s) => (
                <li key={`${s.taskId}-${s.date}`} className="py-2 flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium text-landing-text-primary truncate">{s.taskTitle}</div>
                    <div className="text-xs font-landing-mono text-landing-text-tertiary tabular-nums">
                      {formatClock(s.startMinutes)} · {s.durationMinutes}m · {s.reason}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <Button
                      size="xs"
                      variant="secondary"
                      onClick={() =>
                        setDismissedIds((prev) => {
                          const next = new Set(prev)
                          next.add(`${s.taskId}-${s.date}`)
                          return next
                        })
                      }
                    >
                      Skip
                    </Button>
                    <Button
                      size="xs"
                      onClick={() => {
                        if (validateSchedulingSuggestion(s, timeBlocks, tasksById).ok) {
                          onAcceptSuggestion(s)
                        }
                      }}
                    >
                      Accept
                    </Button>
                  </div>
                </li>
              ))}
              </ul>
            </div>
          )}
        </Card>

        {/* Weekly Workload Overview */}
        <Card className="p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-landing-text-primary">
              Weekly Workload
            </h3>
            <span className="text-xs font-landing-mono tabular-nums text-landing-text-tertiary">
              {weekly.completedTasks}/{weekly.totalTasks} tasks completed
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-7 gap-2 text-xs">
            {weekly.days.map((d) => (
              <div
                key={d.date}
                className={`rounded-landing-control border p-2 space-y-1 ${
                  !d.isWorkingDay
                    ? 'border-dashed border-landing-border-subtle opacity-70 bg-landing-inset/40'
                    : d.isOverloaded
                      ? 'border-black dark:border-white bg-landing-inset'
                      : 'border-landing-border-subtle bg-landing-card'
                }`}
              >
                <div className="flex items-center justify-between font-landing-mono text-[11px] text-landing-text-tertiary">
                  <span>{format(parseISO(d.date), 'EEE d')}</span>
                  {!d.isWorkingDay && <span>Off</span>}
                </div>
                <div className="font-semibold tabular-nums text-landing-text-primary">
                  {d.taskCount} {d.taskCount === 1 ? 'task' : 'tasks'}
                </div>
                <div className="text-[11px] font-landing-mono tabular-nums text-landing-text-secondary">
                  {d.totalMinutes}m
                  {d.availableMinutes !== null && d.isWorkingDay ? ` / ${d.availableMinutes}m` : ''}
                  {d.isOverloaded ? ' !' : ''}
                </div>
              </div>
            ))}
          </div>
          {weekly.overloadedDays.length > 0 && weekly.lighterAlternativeDays.length > 0 && (
            <p className="text-xs text-landing-text-secondary">
              Overloaded: {weekly.overloadedDays.join(', ')}. Lighter alternatives:{' '}
              {weekly.lighterAlternativeDays.slice(0, 2).join(', ')}.
            </p>
          )}
        </Card>

        {/* Transparent Task Groupings */}
        <Card className="p-4 sm:p-5 space-y-3">
          <h3 className="text-sm font-semibold text-landing-text-primary">
            Prioritized Task Breakdown
          </h3>
          <div className="space-y-3">
            {activeGroups.map((gid) => {
              const items = groups[gid]
              if (items.length === 0) return null
              return (
                <div key={gid} className="space-y-1.5">
                  <div className="text-xs font-medium text-landing-text-secondary">
                    {SMART_PLAN_GROUP_LABELS[gid]} ({items.length})
                  </div>
                  <ul className="space-y-1">
                    {items.slice(0, 5).map((item) => (
                      <li
                        key={item.task.id}
                        className="flex items-center justify-between gap-2 text-xs py-1 px-2 rounded-landing-control bg-landing-inset/60"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-medium text-landing-text-primary">
                            {item.task.title}
                          </div>
                          <div className="truncate text-[11px] text-landing-text-tertiary">
                            {item.reasons.join(' · ')}
                          </div>
                        </div>
                        <Button size="xs" variant="ghost" onClick={() => onFocusTask(item.task.id)}>
                          Focus
                        </Button>
                      </li>
                    ))}
                  </ul>
                </div>
              )
            })}
          </div>
        </Card>
      </div>
    </div>
  )
}
