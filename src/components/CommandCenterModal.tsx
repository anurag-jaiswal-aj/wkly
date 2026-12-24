import { useMemo, useRef, useState } from 'react'
import { scheduleWorkspaceCategorySync } from '@/lib/workspaceSyncScheduler'
import { useModalFocusTrap } from '@/hooks/useModalFocusTrap'
import QuickAddTask, { type QuickAddParsedTask } from './QuickAddTask'
import type { Task } from '@/types'
import type { TaskPriority } from '@/utils/priorityUtils'
import type { FocusSessionRecord } from '@/utils/focusTimer'
import type { TimeBlock } from '@/utils/timeBlocks'
import { stepCalendarDate } from '@/utils/timeBlocks'
import { buildAutoSchedulePlan, buildDailyWorkspaceSummary, buildScheduleRecoveryPlan } from '@/utils/dailyWorkspace'
import { createEmptyProjectsGoalsState, type ProjectsGoalsState } from '@/utils/projectsAndGoals'
import { createEmptyHabitsRoutinesState, type HabitsRoutinesState } from '@/utils/habitsAndRoutines'
import type { TaskEstimateMap } from '@/utils/timeBudget'
import type { WorkPreferences } from '@/utils/workPreferences'
import { getAvailableWorkingMinutes } from '@/utils/workPreferences'
import { computeSmartDailyCapacity } from '@/utils/smartPlanner'
import { computeWeeklyReviewSummary } from '@/utils/weeklyReview'
import { formatFocusedDuration } from '@/utils/statsUtils'
import { Button, Card, Checkbox, IconButton } from './ui'

function formatClock(minutes: number): string {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

interface CommandCenterModalProps {
  isOpen: boolean
  onClose: () => void
  variant?: 'modal' | 'page'
  tasks: Task[]
  todayTasks: Task[]
  overdueTasks: Task[]
  focusHistory: FocusSessionRecord[]
  timeBlocks?: TimeBlock[]
  estimates?: TaskEstimateMap
  dailyCapacityMinutes?: number | null
  workPreferences?: WorkPreferences
  todayStr: string
  weekStart: Date
  userId?: string | null
  projectsGoals?: ProjectsGoalsState
  habitsRoutines?: HabitsRoutinesState
  onToggleHabit?: (habitId: string, dateStr: string, completed: boolean) => void
  onStartRoutine?: (routineId: string, dateStr: string) => void
  onOpenRoutines?: () => void
  onQuickCapture: (title: string, priority: TaskPriority | null) => Promise<void>
  onQuickCaptureParsed?: (task: QuickAddParsedTask) => Promise<boolean | void> | boolean | void
  onToggleTask: (taskId: string, completed: boolean) => void
  onRescheduleTask: (taskId: string, newDate: string) => void
  onScheduleTimeBlock?: (taskId: string, date: string, startMinutes: number, durationMinutes: number) => void
  onFocusTask: (taskId: string) => void
  onOpenInbox: () => void
  onOpenCalendar?: () => void
  onOpenWeeklyReview: () => void
  onOpenTimeline: () => void
  onEnterFocusMode: () => void
  onOpenQuickCapture?: () => void
}

export default function CommandCenterModal({
  isOpen,
  onClose,
  variant = 'modal',
  onOpenQuickCapture,
  tasks,
  todayTasks,
  overdueTasks,
  focusHistory,
  timeBlocks = [],
  estimates = {},
  dailyCapacityMinutes = null,
  workPreferences,
  todayStr,
  weekStart,
  userId,
  projectsGoals,
  habitsRoutines,
  onToggleHabit,
  onStartRoutine,
  onOpenRoutines,
  onQuickCapture,
  onQuickCaptureParsed,
  onToggleTask,
  onRescheduleTask,
  onScheduleTimeBlock,
  onFocusTask,
  onOpenInbox,
  onOpenCalendar,
  onOpenWeeklyReview,
  onOpenTimeline,
  onEnterFocusMode,
}: CommandCenterModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const isPage = variant === 'page'
  useModalFocusTrap(isOpen && !isPage, dialogRef, onClose, inputRef)

  const [captureTitle, setCaptureTitle] = useState('')
  const [capturePriority, setCapturePriority] = useState<TaskPriority | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [selectedDateStr, setSelectedDateStr] = useState(todayStr)
  const [showEndOfDayReview, setShowEndOfDayReview] = useState(false)
  const [showSchedulePreview, setShowSchedulePreview] = useState(false)
  const [selectedRecoveryIds, setSelectedRecoveryIds] = useState<Record<string, boolean>>({})
  const [showCustomizeHome, setShowCustomizeHome] = useState(false)
  const homeSectionsKey = `wkly_home_sections_v1_${userId ?? 'anon'}`
  const [homeSections, setHomeSections] = useState<{
    recovery: boolean
    unscheduled: boolean
    habits: boolean
    capacity: boolean
  }>(() => {
    if (typeof window === 'undefined') return { recovery: true, unscheduled: true, habits: true, capacity: true }
    try {
      const raw = window.localStorage.getItem(`wkly_home_sections_v1_${userId ?? 'anon'}`)
      if (raw) return { recovery: true, unscheduled: true, habits: true, capacity: true, ...JSON.parse(raw) }
    } catch {
      // ignore storage errors
    }
    return { recovery: true, unscheduled: true, habits: true, capacity: true }
  })

  const updateHomeSection = (key: keyof typeof homeSections, value: boolean) => {
    setHomeSections((prev) => {
      const next = { ...prev, [key]: value }
      try {
        window.localStorage.setItem(homeSectionsKey, JSON.stringify(next))
      } catch {
        // ignore storage errors
      }
      scheduleWorkspaceCategorySync(userId, 'home_sections', next)
      return next
    })
  }

  const workspaceSummary = useMemo(
    () =>
      buildDailyWorkspaceSummary({
        dateStr: selectedDateStr,
        todayStr,
        tasks: [...tasks, ...todayTasks],
        overdueTasks,
        timeBlocks,
        estimates,
        focusHistory,
        projectsGoals: projectsGoals ?? createEmptyProjectsGoalsState(),
        habitsRoutines: habitsRoutines ?? createEmptyHabitsRoutinesState(),
        workPreferences,
        dailyCapacityMinutes,
      }),
    [selectedDateStr, todayStr, tasks, todayTasks, overdueTasks, timeBlocks, estimates, focusHistory, projectsGoals, habitsRoutines, workPreferences, dailyCapacityMinutes]
  )

  const data = useMemo(() => {
    const activeDateStr = selectedDateStr || todayStr
    const activeDateTasks =
      activeDateStr === todayStr ? todayTasks : tasks.filter((t) => t.date === activeDateStr)
    const todayDone = activeDateTasks.filter((t) => t.completed).length
    const todayOpen = activeDateTasks.filter((t) => !t.completed)
    const highPriorityOpen = todayOpen.filter((t) => t.priority === 'high')
    const activeOverdue = overdueTasks.filter((t) => !t.completed && t.date < todayStr)
    const focusTodaySeconds = focusHistory
      .filter((s) => s.date === activeDateStr && s.durationSeconds > 0)
      .reduce((sum, s) => sum + s.durationSeconds, 0)
    const weekSummary = computeWeeklyReviewSummary(
      [...tasks, ...todayTasks],
      overdueTasks,
      focusHistory,
      weekStart,
      todayStr
    )
    const todayBlocks = timeBlocks
      .filter((b) => b.date === activeDateStr)
      .sort((a, b) => a.startMinutes - b.startMinutes)
    const scheduledTaskIds = new Set(todayBlocks.map((b) => b.taskId))
    const availableMinutes = workPreferences
      ? getAvailableWorkingMinutes(workPreferences, activeDateStr)
      : null
    const effectiveCapacity = dailyCapacityMinutes ?? workPreferences?.maxDailyWorkloadMinutes ?? availableMinutes
    const smartCapacity = computeSmartDailyCapacity(
      activeDateTasks,
      timeBlocks,
      estimates,
      focusHistory,
      activeDateStr,
      effectiveCapacity
    )
    const taskTitleById = new Map<string, string>()
    for (const t of [...tasks, ...todayTasks]) {
      taskTitleById.set(t.id, t.title)
    }
    return {
      todayDone,
      todayTotal: todayTasks.length,
      todayOpen,
      highPriorityOpen,
      activeOverdue,
      focusTodaySeconds,
      weekSummary,
      todayBlocks,
      scheduledTaskIds,
      smartCapacity,
      effectiveCapacity,
      taskTitleById,
    }
  }, [tasks, todayTasks, overdueTasks, focusHistory, timeBlocks, estimates, dailyCapacityMinutes, workPreferences, todayStr, selectedDateStr, weekStart])

  if (!isOpen) return null

  const handleCapture = async (e: React.FormEvent) => {
    e.preventDefault()
    const trimmed = captureTitle.trim()
    if (!trimmed || submitting) return
    setSubmitting(true)
    try {
      await onQuickCapture(trimmed, capturePriority)
      setCaptureTitle('')
      setCapturePriority(null)
      inputRef.current?.focus()
    } finally {
      setSubmitting(false)
    }
  }

  const Wrapper = isPage ? 'main' : 'div'

  return (
    <Wrapper
      ref={dialogRef}
      role={isPage ? undefined : 'dialog'}
      aria-modal={isPage ? undefined : true}
      aria-labelledby="command-center-title"
      onClick={(e) => {
        if (!isPage && e.target === e.currentTarget) onClose()
      }}
      className={
        isPage
          ? 'flex-1 overflow-y-auto px-4 py-6 sm:px-6 lg:px-8'
          : 'fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-3 sm:p-4 overflow-y-auto'
      }
    >
      <div
        className={
          isPage
            ? 'w-full max-w-4xl mx-auto bg-landing-card border border-landing-border-subtle rounded-landing-window overflow-hidden flex flex-col'
            : 'w-full max-w-3xl bg-landing-card border border-landing-border-strong rounded-landing-window shadow-landing-elevated overflow-hidden flex flex-col max-h-[92dvh]'
        }
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-4 border-b border-landing-border-subtle">
          <div>
            <h2
              id="command-center-title"
              className="text-lg font-semibold tracking-tight text-landing-text-primary"
            >
              Daily Workspace
            </h2>
            <p className="text-xs font-landing-mono text-landing-text-secondary tabular-nums">
              {selectedDateStr}{selectedDateStr === todayStr ? ' · Today' : ''}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              size="xs"
              variant="secondary"
              onClick={() => setSelectedDateStr((d) => stepCalendarDate(d, -1))}
              aria-label="Previous day"
            >
              Prev
            </Button>
            {selectedDateStr !== todayStr && (
              <Button
                size="xs"
                variant="secondary"
                onClick={() => setSelectedDateStr(todayStr)}
              >
                Today
              </Button>
            )}
            <Button
              size="xs"
              variant="secondary"
              onClick={() => setSelectedDateStr((d) => stepCalendarDate(d, 1))}
              aria-label="Next day"
            >
              Next
            </Button>
            <Button
              size="xs"
              variant={showEndOfDayReview ? 'primary' : 'secondary'}
              onClick={() => setShowEndOfDayReview((v) => !v)}
            >
              End-of-Day Review
            </Button>
            <Button
              size="xs"
              variant={showCustomizeHome ? 'primary' : 'secondary'}
              onClick={() => setShowCustomizeHome((v) => !v)}
            >
              Customize
            </Button>
            {!isPage && (
              <IconButton size="sm" onClick={onClose} aria-label="Close overview">
                <span className="material-symbols-outlined text-lg" aria-hidden="true">
                  close
                </span>
              </IconButton>
            )}
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
          {onOpenQuickCapture && (
            <div className="flex justify-end">
              <Button
                size="xs"
                variant="secondary"
                onClick={onOpenQuickCapture}
                data-testid="daily-workspace-quick-capture-btn"
              >
                + Quick Note
              </Button>
            </div>
          )}
          {showCustomizeHome && (
            <Card className="p-4 space-y-2.5 border border-landing-border-strong text-xs">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-landing-text-primary">
                  Customize Daily Workspace
                </h3>
                <Button
                  size="xs"
                  variant="ghost"
                  onClick={() => {
                    const defaults = { recovery: true, unscheduled: true, habits: true, capacity: true }
                    setHomeSections(defaults)
                    try {
                      window.localStorage.setItem(homeSectionsKey, JSON.stringify(defaults))
                    } catch {
                      // ignore
                    }
                    scheduleWorkspaceCategorySync(userId, 'home_sections', defaults)
                  }}
                >
                  Reset
                </Button>
              </div>
              <div className="flex flex-wrap gap-3">
                {(
                  [
                    ['recovery', 'Schedule Recovery'],
                    ['unscheduled', 'Unscheduled Priorities'],
                    ['habits', 'Habits & Routines'],
                    ['capacity', 'Daily Capacity'],
                  ] as const
                ).map(([key, label]) => (
                  <label key={key} className="inline-flex items-center gap-1.5 cursor-pointer text-landing-text-secondary">
                    <Checkbox
                      checked={homeSections[key]}
                      onCheckedChange={(checked) => updateHomeSection(key, Boolean(checked))}
                      aria-label={`Show ${label}`}
                    />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
            </Card>
          )}
          {showEndOfDayReview && (
            <Card className="p-4 space-y-3 border border-landing-border-strong">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-landing-text-primary">
                  End-of-Day Review ({workspaceSummary.dateStr})
                </h3>
                <span className="text-xs font-landing-mono text-landing-text-secondary tabular-nums">
                  {workspaceSummary.review.completedTasks.length}/{workspaceSummary.totalTasks} tasks · {workspaceSummary.review.focusMinutes}m focused
                </span>
              </div>
              <p className="text-xs text-landing-text-secondary">
                {workspaceSummary.review.summaryText}
              </p>
              {workspaceSummary.overloadAdvice && (
                <p className="text-xs text-landing-text-secondary border-l-2 border-landing-border-strong pl-2.5">
                  {workspaceSummary.overloadAdvice}
                </p>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <div className="font-medium text-landing-text-primary mb-1">
                    Completed ({workspaceSummary.review.completedTasks.length})
                  </div>
                  {workspaceSummary.review.completedTasks.length === 0 ? (
                    <p className="text-landing-text-tertiary">No completed tasks for this day.</p>
                  ) : (
                    <ul className="space-y-1">
                      {workspaceSummary.review.completedTasks.slice(0, 5).map((t) => (
                        <li key={t.id} className="truncate text-landing-text-secondary">
                          ✓ {t.title}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                <div>
                  <div className="font-medium text-landing-text-primary mb-1">
                    Unfinished ({workspaceSummary.review.unfinishedTasks.length})
                  </div>
                  {workspaceSummary.review.unfinishedTasks.length === 0 ? (
                    <p className="text-landing-text-tertiary">All tasks for this day are complete.</p>
                  ) : (
                    <ul className="space-y-1">
                      {workspaceSummary.review.unfinishedTasks.slice(0, 5).map((t) => (
                        <li key={t.id} className="flex items-center justify-between gap-2 text-landing-text-secondary">
                          <span className="truncate">{t.title}</span>
                          <button
                            type="button"
                            onClick={() => onRescheduleTask(t.id, workspaceSummary.nextDateStr)}
                            className="shrink-0 underline hover:text-landing-text-primary"
                          >
                            Move to next day
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </Card>
          )}
          {/* Quick Capture */}
          {onQuickCaptureParsed ? (
            <QuickAddTask
              onCreateTask={onQuickCaptureParsed}
              defaultDate={selectedDateStr}
              projects={projectsGoals?.projects ?? []}
              placeholder="Quick capture (e.g. 'Review RFC tomorrow 2pm high')..."
            />
          ) : (
            <form onSubmit={handleCapture} className="flex flex-wrap sm:flex-nowrap items-center gap-2">
              <input
                ref={inputRef}
                type="text"
                value={captureTitle}
                onChange={(e) => setCaptureTitle(e.target.value)}
                placeholder="Quick capture a task for today..."
                aria-label="Quick capture task title"
                className="input-base flex-1 min-w-[200px] py-2 text-sm"
              />
              <select
                value={capturePriority ?? ''}
                onChange={(e) => setCapturePriority((e.target.value as TaskPriority) || null)}
                aria-label="Quick capture priority"
                className="h-9 px-2.5 text-xs rounded-landing-control border border-landing-border-default bg-landing-card text-landing-text-primary"
              >
                <option value="">No priority</option>
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>
              <Button type="submit" variant="primary" size="md" isLoading={submitting}>
                Capture
              </Button>
            </form>
          )}

          {/* Progress Metrics */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Card variant="inset" padding="sm">
              <div className="text-[11px] font-landing-mono uppercase tracking-wider text-landing-text-tertiary">
                {workspaceSummary.isToday ? 'Today' : workspaceSummary.dateStr}
              </div>
              <div className="text-xl font-semibold font-landing-mono tabular-nums text-landing-text-primary mt-0.5">
                {workspaceSummary.completedCount}/{workspaceSummary.totalTasks}
              </div>
              <div className="text-[11px] text-landing-text-secondary">
                {workspaceSummary.remainingCount} remaining
              </div>
              <div
                role="progressbar"
                aria-label="Daily task completion"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={workspaceSummary.completionPercent}
                className="mt-2 h-1.5 w-full rounded-full bg-landing-border-subtle overflow-hidden"
              >
                <div
                  className="h-full bg-black dark:bg-white transition-all"
                  style={{ width: `${workspaceSummary.completionPercent}%` }}
                />
              </div>
            </Card>
            <Card variant="inset" padding="sm">
              <div className="text-[11px] font-landing-mono uppercase tracking-wider text-landing-text-tertiary">
                High Priority
              </div>
              <div className="text-xl font-semibold font-landing-mono tabular-nums text-landing-text-primary mt-0.5">
                {workspaceSummary.priorities.filter((p) => p.task.priority === 'high').length}
              </div>
              <div className="text-[11px] text-landing-text-secondary">
                {workspaceSummary.isToday ? 'open today' : 'open on day'}
              </div>
            </Card>
            <Card variant="inset" padding="sm">
              <div className="text-[11px] font-landing-mono uppercase tracking-wider text-landing-text-tertiary">
                Overdue
              </div>
              <div className="text-xl font-semibold font-landing-mono tabular-nums text-landing-text-primary mt-0.5">
                {data.activeOverdue.length}
              </div>
              <div className="text-[11px] text-landing-text-secondary">
                need attention
              </div>
            </Card>
            <Card variant="inset" padding="sm">
              <div className="text-[11px] font-landing-mono uppercase tracking-wider text-landing-text-tertiary">
                {workspaceSummary.isToday ? 'Focus Today' : 'Focus'}
              </div>
              <div className="text-xl font-semibold font-landing-mono tabular-nums text-landing-text-primary mt-0.5">
                {formatFocusedDuration(workspaceSummary.review.focusMinutes * 60)}
              </div>
              <div className="text-[11px] text-landing-text-secondary tabular-nums">
                Week: {data.weekSummary.completionRate}%
              </div>
            </Card>
          </div>

          {homeSections.habits && (workspaceSummary.habitsToday.length > 0 || workspaceSummary.routinesToday.length > 0) && (
            <Card className="p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-landing-text-primary">
                  Habits &amp; Routines
                </h3>
                {onOpenRoutines && (
                  <Button size="xs" variant="secondary" onClick={() => { onClose(); onOpenRoutines() }}>
                    Manage
                  </Button>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                {workspaceSummary.habitsToday.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="font-medium text-landing-text-secondary">
                      Habits ({workspaceSummary.review.habitsCompleted}/{workspaceSummary.review.habitsTotal})
                    </div>
                    {workspaceSummary.habitsToday.map(({ habit, completed }) => (
                      <div key={habit.id} className="flex items-center gap-2">
                        <Checkbox
                          checked={completed}
                          onCheckedChange={(checked) => onToggleHabit?.(habit.id, workspaceSummary.dateStr, Boolean(checked))}
                          aria-label={`Mark habit "${habit.name}" as ${completed ? 'incomplete' : 'complete'}`}
                        />
                        <span className={completed ? 'line-through text-landing-text-tertiary' : 'text-landing-text-primary'}>
                          {habit.name}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
                {workspaceSummary.routinesToday.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="font-medium text-landing-text-secondary">
                      Routines ({workspaceSummary.review.routinesCompleted}/{workspaceSummary.review.routinesTotal})
                    </div>
                    {workspaceSummary.routinesToday.map(({ routine, completed }) => (
                      <div key={routine.id} className="flex items-center justify-between gap-2">
                        <span className={completed ? 'line-through text-landing-text-tertiary truncate' : 'text-landing-text-primary truncate'}>
                          {routine.name}
                        </span>
                        {(onStartRoutine || onOpenRoutines) && (
                          <Button
                            size="xs"
                            variant="secondary"
                            onClick={() => {
                              onClose()
                              if (!completed && onStartRoutine) {
                                onStartRoutine(routine.id, workspaceSummary.dateStr)
                              } else {
                                onOpenRoutines?.()
                              }
                            }}
                          >
                            {completed ? 'View' : 'Start'}
                          </Button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </Card>
          )}

          {homeSections.recovery && onScheduleTimeBlock && (() => {
            const recovery = buildScheduleRecoveryPlan({
              tasks: [...tasks, ...todayTasks, ...overdueTasks],
              timeBlocks,
              todayStr,
              estimates,
            })
            if (recovery.proposals.length === 0) return null
            const selectedProposals = recovery.proposals.filter((p) => selectedRecoveryIds[p.task.id] !== false)
            return (
              <Card className="p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-landing-text-primary">
                    Schedule Recovery
                  </h3>
                  {selectedProposals.length > 0 && (
                    <Button
                      size="xs"
                      variant="primary"
                      onClick={() => {
                        for (const p of selectedProposals) {
                          if (p.targetDate !== p.task.date) {
                            onRescheduleTask(p.task.id, p.targetDate)
                          }
                          onScheduleTimeBlock(p.task.id, p.targetDate, p.startMinutes, p.durationMinutes)
                        }
                      }}
                    >
                      Recover Selected ({selectedProposals.length})
                    </Button>
                  )}
                </div>
                <ul className="space-y-1.5 text-xs">
                  {recovery.proposals.map((p) => {
                    const isChecked = selectedRecoveryIds[p.task.id] !== false
                    return (
                      <li key={p.task.id} className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <Checkbox
                            checked={isChecked}
                            onCheckedChange={(checked) =>
                              setSelectedRecoveryIds((prev) => ({ ...prev, [p.task.id]: Boolean(checked) }))
                            }
                            aria-label={`Select recovery for ${p.task.title}`}
                          />
                          <div className="min-w-0">
                            <span className="truncate block text-landing-text-primary font-medium">{p.task.title}</span>
                            <span className="text-[11px] text-landing-text-tertiary">{p.reason}</span>
                          </div>
                        </div>
                        <span className="shrink-0 font-landing-mono text-landing-text-secondary tabular-nums">
                          {formatClock(p.startMinutes)}
                        </span>
                      </li>
                    )
                  })}
                </ul>
              </Card>
            )
          })()}

          {homeSections.unscheduled && onScheduleTimeBlock && workspaceSummary.unscheduledTasks.some((u) => u.nextFreeSlotStart !== null) && (
            <Card className="p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-landing-text-primary">
                  Unscheduled Priorities
                </h3>
                <Button
                  size="xs"
                  variant={showSchedulePreview ? 'primary' : 'secondary'}
                  onClick={() => setShowSchedulePreview((v) => !v)}
                >
                  {showSchedulePreview ? 'Hide Plan Preview' : 'Preview Auto-Schedule'}
                </Button>
              </div>
              {showSchedulePreview ? (
                (() => {
                  const plan = buildAutoSchedulePlan({
                    unscheduledTasks: workspaceSummary.unscheduledTasks,
                    timeBlocks,
                    dateStr: workspaceSummary.dateStr,
                    estimates,
                  })
                  return (
                    <div className="space-y-2.5 text-xs">
                      <p className="text-landing-text-secondary">
                        Proposed {plan.proposals.length} block{plan.proposals.length === 1 ? '' : 's'} ({plan.totalProposedMinutes}m total).
                        {plan.unschedulable.length > 0 ? ` ${plan.unschedulable.length} could not fit today.` : ''}
                      </p>
                      <ul className="space-y-1.5">
                        {plan.proposals.map((p) => (
                          <li key={p.task.id} className="flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <span className="truncate block text-landing-text-primary font-medium">{p.task.title}</span>
                              <span className="text-[11px] text-landing-text-tertiary">{p.reason}</span>
                            </div>
                            <span className="shrink-0 font-landing-mono text-landing-text-secondary tabular-nums">
                              {formatClock(p.startMinutes)} ({p.durationMinutes}m)
                            </span>
                          </li>
                        ))}
                      </ul>
                      {plan.proposals.length > 0 && (
                        <Button
                          size="xs"
                          variant="primary"
                          onClick={() => {
                            for (const p of plan.proposals) {
                              onScheduleTimeBlock(p.task.id, workspaceSummary.dateStr, p.startMinutes, p.durationMinutes)
                            }
                            setShowSchedulePreview(false)
                          }}
                        >
                          Confirm Schedule ({plan.proposals.length})
                        </Button>
                      )}
                    </div>
                  )
                })()
              ) : (
                <ul className="space-y-1.5 text-xs">
                  {workspaceSummary.unscheduledTasks
                    .filter((u) => u.nextFreeSlotStart !== null)
                    .slice(0, 4)
                    .map(({ task, nextFreeSlotStart }) => {
                      const duration = estimates[task.id] ?? 30
                      return (
                        <li key={task.id} className="flex items-center justify-between gap-2">
                          <span className="truncate text-landing-text-primary">{task.title}</span>
                          <Button
                            size="xs"
                            variant="secondary"
                            onClick={() =>
                              onScheduleTimeBlock(task.id, workspaceSummary.dateStr, nextFreeSlotStart!, duration)
                            }
                          >
                            Schedule {formatClock(nextFreeSlotStart!)}
                          </Button>
                        </li>
                      )
                    })}
                </ul>
              )}
            </Card>
          )}

          {/* Quick Shortcuts */}
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                onClose()
                onOpenInbox()
              }}
            >
              Open Inbox
            </Button>
            {onOpenCalendar && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  onClose()
                  onOpenCalendar()
                }}
              >
                Calendar
              </Button>
            )}
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                onClose()
                onOpenTimeline()
              }}
            >
              Time-Block Schedule
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                onClose()
                onEnterFocusMode()
              }}
            >
              Focus Mode
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                onClose()
                onOpenWeeklyReview()
              }}
            >
              Weekly Review
            </Button>
          </div>

          {/* Next Best Action */}
          {(() => {
            const topPriority = workspaceSummary.priorities[0] ?? null
            const topOverdue = !topPriority ? (data.activeOverdue[0] ?? null) : null
            const recommendedTask = topPriority?.task ?? topOverdue
            const reasonText = topPriority
              ? (topPriority.reasons.length > 0 ? topPriority.reasons.join(' · ') : 'Highest priority for selected date')
              : topOverdue
                ? `Overdue since ${topOverdue.date}`
                : null

            return (
              <Card className="p-4 space-y-2" data-testid="daily-workspace-next-action">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-landing-text-primary">
                    Next Best Action
                  </h3>
                  {recommendedTask && (
                    <span className="text-xs font-landing-mono text-landing-text-tertiary">
                      {topPriority?.scheduledBlock
                        ? `Scheduled ${formatClock(topPriority.scheduledBlock.startMinutes)}`
                        : 'Recommended'}
                    </span>
                  )}
                </div>
                {recommendedTask ? (
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-landing-text-primary truncate">
                        {recommendedTask.title}
                      </p>
                      {reasonText && (
                        <p className="text-xs text-landing-text-tertiary truncate">
                          {reasonText}
                          {topPriority?.estimatedMinutes ? ` · ${topPriority.estimatedMinutes}m` : ''}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {topPriority && !topPriority.scheduledBlock && onScheduleTimeBlock && workspaceSummary.scheduleGaps[0] && (
                        <Button
                          size="xs"
                          variant="ghost"
                          onClick={() => {
                            const gap = workspaceSummary.scheduleGaps[0]
                            const dur = Math.min(topPriority.estimatedMinutes ?? 30, gap.durationMinutes)
                            onScheduleTimeBlock(recommendedTask.id, workspaceSummary.dateStr, gap.startMinutes, dur)
                          }}
                        >
                          Schedule {formatClock(workspaceSummary.scheduleGaps[0].startMinutes)}
                        </Button>
                      )}
                      <Button
                        size="xs"
                        variant="secondary"
                        onClick={() => onToggleTask(recommendedTask.id, true)}
                      >
                        Done
                      </Button>
                      <Button
                        size="xs"
                        variant="primary"
                        onClick={() => {
                          onClose()
                          onFocusTask(recommendedTask.id)
                        }}
                      >
                        Start Focus
                      </Button>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-landing-text-tertiary">
                    No open unblocked tasks for this date. Add a task or review upcoming work.
                  </p>
                )}
              </Card>
            )
          })()}

          {/* Today's Priorities */}
          {workspaceSummary.priorities.length > 0 && (
            <Card className="p-4 space-y-2.5" data-testid="daily-workspace-priorities">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-landing-text-primary">
                  Today&apos;s Priorities
                </h3>
                <span className="text-xs font-landing-mono tabular-nums text-landing-text-tertiary">
                  Top {Math.min(5, workspaceSummary.priorities.length)} of {workspaceSummary.priorities.length}
                </span>
              </div>
              <ul className="divide-y divide-landing-border-subtle">
                {workspaceSummary.priorities.slice(0, 5).map((item) => (
                  <li key={item.task.id} className="py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-landing-text-primary truncate">
                        {item.task.title}
                      </p>
                      {item.reasons.length > 0 && (
                        <p className="text-xs text-landing-text-tertiary truncate">
                          {item.reasons.join(' · ')}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <Button
                        size="xs"
                        variant="secondary"
                        onClick={() => onToggleTask(item.task.id, true)}
                      >
                        Done
                      </Button>
                      <Button
                        size="xs"
                        variant="secondary"
                        onClick={() => {
                          onClose()
                          onFocusTask(item.task.id)
                        }}
                      >
                        Focus
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          {/* Blocked & At-Risk Work */}
          {(workspaceSummary.blockedTasks.length > 0 || data.activeOverdue.length > 0) && (
            <Card className="p-4 space-y-2.5" data-testid="daily-workspace-at-risk">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-landing-text-primary">
                  Blocked &amp; At-Risk Work
                </h3>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-landing-mono tabular-nums text-landing-text-tertiary">
                    {workspaceSummary.blockedTasks.length} blocked · {data.activeOverdue.length} overdue
                  </span>
                  {data.activeOverdue.length > 1 && (
                    <Button
                      variant="outline"
                      size="xs"
                      onClick={() => {
                        data.activeOverdue.forEach((task) => onRescheduleTask(task.id, todayStr))
                      }}
                    >
                      Move all to Today
                    </Button>
                  )}
                </div>
              </div>
              <ul className="divide-y divide-landing-border-subtle">
                {workspaceSummary.blockedTasks.slice(0, 3).map((b) => (
                  <li key={b.id} className="py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-landing-text-primary truncate">
                        {b.title}
                      </p>
                      <p className="text-xs text-landing-text-tertiary truncate">
                        Blocked by incomplete dependency
                      </p>
                    </div>
                  </li>
                ))}
                {data.activeOverdue.slice(0, 3).map((t) => (
                  <li key={t.id} className="py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-landing-text-primary truncate">
                        {t.title}
                      </p>
                      <p className="text-xs text-landing-text-tertiary truncate">
                        Overdue since {t.date}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <Button
                        size="xs"
                        variant="secondary"
                        onClick={() => onRescheduleTask(t.id, todayStr)}
                      >
                        Today
                      </Button>
                      <Button
                        size="xs"
                        variant="secondary"
                        onClick={() => onToggleTask(t.id, true)}
                      >
                        Done
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          {/* Daily Capacity Snapshot */}
          {homeSections.capacity && (data.smartCapacity.totalWorkloadMinutes > 0 || (data.effectiveCapacity !== null && data.effectiveCapacity > 0)) && (
            <div className="rounded-landing-control bg-landing-inset border border-landing-border-subtle px-3 py-2.5 text-xs space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold uppercase tracking-wider font-landing-mono text-landing-text-tertiary">
                  Daily Capacity
                </span>
                <span className="font-landing-mono tabular-nums text-landing-text-secondary">
                  {formatFocusedDuration(data.smartCapacity.totalWorkloadMinutes * 60)} planned
                  {data.effectiveCapacity ? ` / ${formatFocusedDuration(data.effectiveCapacity * 60)} capacity` : ''}
                  {data.smartCapacity.remainingCapacityMinutes !== null && !data.smartCapacity.isOverloaded && (
                    <span className="ml-2 text-landing-text-tertiary">
                      ({formatFocusedDuration(data.smartCapacity.remainingCapacityMinutes * 60)} left)
                    </span>
                  )}
                  {data.smartCapacity.isOverloaded && (
                    <span className="ml-2 px-1.5 py-0.5 rounded bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900 font-semibold">
                      Over capacity
                    </span>
                  )}
                </span>
              </div>
              {data.effectiveCapacity !== null && data.effectiveCapacity > 0 && (
                <div className="h-1.5 w-full rounded-full bg-neutral-200 dark:bg-neutral-800 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${
                      data.smartCapacity.isOverloaded
                        ? 'bg-neutral-900 dark:bg-neutral-100'
                        : 'bg-neutral-600 dark:bg-neutral-400'
                    }`}
                    style={{
                      width: `${Math.min(100, Math.round((data.smartCapacity.totalWorkloadMinutes / data.effectiveCapacity) * 100))}%`,
                    }}
                  />
                </div>
              )}
            </div>
          )}

          {/* Today's Time Blocks */}
          {data.todayBlocks.length === 0 && (
            <div className="rounded-landing-control border border-landing-border-subtle px-3 py-2.5 flex items-center justify-between gap-3 text-xs text-landing-text-tertiary">
              <span>No time blocks scheduled for this date.</span>
              {onOpenCalendar && (
                <Button size="xs" variant="secondary" onClick={() => { onClose(); onOpenCalendar() }}>
                  Open Calendar
                </Button>
              )}
            </div>
          )}
          {data.todayBlocks.length > 0 && (
            <div>
              <div className="flex items-center justify-between gap-2 mb-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider font-landing-mono text-landing-text-tertiary">
                  Today&apos;s Schedule ({data.todayBlocks.length})
                </h3>
                <div className="flex items-center gap-3">
                  {onOpenCalendar && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose()
                        onOpenCalendar()
                      }}
                      className="text-xs font-medium text-landing-text-secondary hover:text-landing-text-primary underline-offset-2 hover:underline"
                    >
                      Open Calendar
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      onClose()
                      onOpenTimeline()
                    }}
                    className="text-xs font-medium text-landing-text-secondary hover:text-landing-text-primary underline-offset-2 hover:underline"
                  >
                    Open timeline
                  </button>
                </div>
              </div>
              <ul className="space-y-1.5">
                {data.todayBlocks.slice(0, 4).map((blk) => {
                  const linkedTask = [...tasks, ...todayTasks].find((t) => t.id === blk.taskId)
                  const isDone = Boolean(linkedTask?.completed)
                  return (
                    <li
                      key={blk.id}
                      className="flex items-center justify-between gap-2 px-3 py-2 rounded-landing-control bg-landing-inset border border-landing-border-subtle text-xs"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="font-landing-mono tabular-nums text-[11px] text-landing-text-secondary shrink-0">
                          {formatClock(blk.startMinutes)}–{formatClock(blk.startMinutes + blk.durationMinutes)} ({blk.durationMinutes}m)
                        </span>
                        <span className={`font-medium truncate ${isDone ? 'line-through text-landing-text-tertiary' : 'text-landing-text-primary'}`}>
                          {data.taskTitleById.get(blk.taskId) ?? 'Scheduled task'}
                        </span>
                      </div>
                      {!isDone && (
                        <Button
                          variant="outline"
                          size="xs"
                          onClick={() => {
                            onClose()
                            onFocusTask(blk.taskId)
                          }}
                        >
                          Focus
                        </Button>
                      )}
                    </li>
                  )
                })}
              </ul>
            </div>
          )}

          {/* Today's Focus List */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider font-landing-mono text-landing-text-tertiary">
                Open Tasks ({data.todayOpen.length})
              </h3>
              {data.todayOpen.length > 6 && (
                <button
                  type="button"
                  onClick={() => {
                    onClose()
                  }}
                  className="text-xs font-medium text-landing-text-secondary hover:text-landing-text-primary underline"
                >
                  View All
                </button>
              )}
            </div>
            {data.todayOpen.length === 0 ? (
              <Card variant="inset" padding="md" className="text-center text-xs text-landing-text-secondary">
                No open tasks scheduled for today.
              </Card>
            ) : (
              <ul className="space-y-1.5">
                {data.todayOpen.slice(0, 6).map((task) => (
                  <li
                    key={task.id}
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-landing-control bg-landing-inset border border-landing-border-subtle text-xs"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Checkbox
                        size="sm"
                        checked={task.completed}
                        onCheckedChange={(next) => onToggleTask(task.id, next)}
                        aria-label={`Mark "${task.title}" as complete`}
                      />
                      <span className="font-medium text-landing-text-primary truncate">
                        {task.title}
                      </span>
                      {data.scheduledTaskIds.has(task.id) && (
                        <span className="shrink-0 px-1.5 py-0.5 rounded bg-neutral-200 dark:bg-neutral-800 text-[10px] font-landing-mono text-landing-text-secondary">
                          Scheduled
                        </span>
                      )}
                      {estimates[task.id] !== undefined && (
                        <span className="shrink-0 text-[10px] font-landing-mono tabular-nums text-landing-text-tertiary">
                          ~{estimates[task.id]}m
                        </span>
                      )}
                    </div>
                    <Button
                      variant="outline"
                      size="xs"
                      onClick={() => {
                        onClose()
                        onFocusTask(task.id)
                      }}
                    >
                      Focus
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>

        </div>
      </div>
    </Wrapper>
  )
}
