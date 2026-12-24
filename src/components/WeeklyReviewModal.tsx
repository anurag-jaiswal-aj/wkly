import { useMemo, useRef } from 'react'
import { format, parseISO } from 'date-fns'
import { useModalFocusTrap } from '@/hooks/useModalFocusTrap'
import type { Task } from '@/types'
import type { FocusSessionRecord } from '@/utils/focusTimer'
import { computeWeeklyReviewSummary } from '@/utils/weeklyReview'
import { Button, Card, IconButton } from './ui'

interface WeeklyReviewModalProps {
  isOpen: boolean
  onClose: () => void
  variant?: 'modal' | 'page'
  tasks: Task[]
  overdueTasks: Task[]
  focusHistory: FocusSessionRecord[]
  weekStart: Date
  todayStr: string
  onRescheduleTask: (taskId: string, newDate: string) => void
  onFocusTask: (taskId: string) => void
  onJumpToNextWeek: (nextMondayStr: string) => void
  onPrevWeek?: () => void
  onNextWeek?: () => void
  onCurrentWeek?: () => void
  userId?: string | null
}

export default function WeeklyReviewModal({
  isOpen,
  onClose,
  variant = 'modal',
  tasks,
  overdueTasks,
  focusHistory,
  weekStart,
  todayStr,
  onRescheduleTask,
  onFocusTask,
  onJumpToNextWeek,
  onPrevWeek,
  onNextWeek,
  onCurrentWeek,
  userId,
}: WeeklyReviewModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null)
  const closeBtnRef = useRef<HTMLButtonElement>(null)
  const isPage = variant === 'page'
  useModalFocusTrap(isOpen && !isPage, dialogRef, onClose, closeBtnRef)

  const summary = useMemo(
    () => computeWeeklyReviewSummary(tasks, overdueTasks, focusHistory, weekStart, todayStr),
    [tasks, overdueTasks, focusHistory, weekStart, todayStr]
  )

  if (!isOpen) return null

  const rangeLabel = `${format(parseISO(summary.weekStartStr), 'MMM d')} – ${format(
    parseISO(summary.weekEndStr),
    'MMM d, yyyy'
  )}`

  return (
    <div
      ref={dialogRef}
      role={isPage ? undefined : 'dialog'}
      aria-modal={isPage ? undefined : true}
      aria-labelledby="weekly-review-title"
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
        <div className="flex items-center justify-between gap-3 px-4 sm:px-6 py-4 border-b border-landing-border-subtle">
          <div>
            <h2
              id="weekly-review-title"
              className="text-lg font-semibold tracking-tight text-landing-text-primary"
            >
              Weekly Review
            </h2>
            <p className="text-xs font-landing-mono text-landing-text-secondary tabular-nums">
              {rangeLabel}
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            {onPrevWeek && onNextWeek && (
              <div className="flex items-center gap-1" role="group" aria-label="Week navigation">
                <Button variant="secondary" size="xs" onClick={onPrevWeek} aria-label="Previous week">
                  &lt;
                </Button>
                {onCurrentWeek && (
                  <Button variant="ghost" size="xs" onClick={onCurrentWeek}>
                    This week
                  </Button>
                )}
                <Button variant="secondary" size="xs" onClick={onNextWeek} aria-label="Next week">
                  &gt;
                </Button>
              </div>
            )}
            {!isPage && (
              <IconButton
                ref={closeBtnRef}
                size="sm"
                onClick={onClose}
                aria-label="Close weekly review"
              >
                <span className="material-symbols-outlined text-lg" aria-hidden="true">
                  close
                </span>
              </IconButton>
            )}
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
          {/* Metrics */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Card variant="inset" padding="sm">
              <div className="text-[11px] font-landing-mono uppercase tracking-wider text-landing-text-tertiary">
                Completed
              </div>
              <div className="text-xl font-semibold font-landing-mono tabular-nums text-landing-text-primary mt-0.5">
                {summary.completedTasks.length}/{summary.totalWeekTasks}
              </div>
              <div className="text-[11px] text-landing-text-secondary tabular-nums">
                {summary.completionRate}% done
              </div>
            </Card>
            <Card variant="inset" padding="sm">
              <div className="text-[11px] font-landing-mono uppercase tracking-wider text-landing-text-tertiary">
                High Priority
              </div>
              <div className="text-xl font-semibold font-landing-mono tabular-nums text-landing-text-primary mt-0.5">
                {summary.highPriorityCompleted}/{summary.highPriorityTotal}
              </div>
              <div className="text-[11px] text-landing-text-secondary">
                finished this week
              </div>
            </Card>
            <Card variant="inset" padding="sm">
              <div className="text-[11px] font-landing-mono uppercase tracking-wider text-landing-text-tertiary">
                Focus Time
              </div>
              <div className="text-xl font-semibold font-landing-mono tabular-nums text-landing-text-primary mt-0.5">
                {summary.focusFormatted}
              </div>
              <div className="text-[11px] text-landing-text-secondary tabular-nums">
                {summary.focusSessions} {summary.focusSessions === 1 ? 'session' : 'sessions'}
              </div>
            </Card>
            <Card variant="inset" padding="sm">
              <div className="text-[11px] font-landing-mono uppercase tracking-wider text-landing-text-tertiary">
                Overdue
              </div>
              <div className="text-xl font-semibold font-landing-mono tabular-nums text-landing-text-primary mt-0.5">
                {summary.overdueTasks.length}
              </div>
              <div className="text-[11px] text-landing-text-secondary">
                need attention
              </div>
            </Card>
          </div>

          {/* Highlights & Attention */}
          {(summary.highlights.length > 0 || summary.attentionItems.length > 0) && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              {summary.highlights.length > 0 && (
                <Card variant="default" padding="md">
                  <h3 className="text-xs font-semibold uppercase tracking-wider font-landing-mono text-landing-text-tertiary mb-2">
                    Highlights
                  </h3>
                  <ul className="space-y-1.5 text-landing-text-primary">
                    {summary.highlights.map((item, i) => (
                      <li key={i} className="flex items-start gap-2">
                        <span className="text-landing-accent-text" aria-hidden="true">•</span>
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </Card>
              )}
              {summary.attentionItems.length > 0 && (
                <Card variant="default" padding="md">
                  <h3 className="text-xs font-semibold uppercase tracking-wider font-landing-mono text-landing-text-tertiary mb-2">
                    Needs Attention
                  </h3>
                  <ul className="space-y-1.5 text-landing-text-primary">
                    {summary.attentionItems.map((item, i) => (
                      <li key={i} className="flex items-start gap-2">
                        <span className="text-amber-600 dark:text-amber-400" aria-hidden="true">•</span>
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </Card>
              )}
            </div>
          )}

          {/* Open tasks to carry over or focus */}
          {summary.incompleteTasks.length > 0 ? (
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider font-landing-mono text-landing-text-tertiary mb-2">
                Open This Week ({summary.incompleteTasks.length})
              </h3>
              <ul className="space-y-1.5">
                {summary.incompleteTasks.slice(0, 8).map((task) => (
                  <li
                    key={task.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-landing-control bg-landing-inset border border-landing-border-subtle text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <span className="font-medium text-landing-text-primary truncate block">
                        {task.title}
                      </span>
                      <span className="text-[11px] font-landing-mono text-landing-text-tertiary tabular-nums">
                        {task.date}
                        {task.priority ? ` · ${task.priority}` : ''}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 flex-shrink-0">
                      <Button
                        variant="secondary"
                        size="xs"
                        onClick={() => onRescheduleTask(task.id, summary.nextMondayStr)}
                      >
                        Next Mon
                      </Button>
                      <Button
                        variant="outline"
                        size="xs"
                        onClick={() => {
                          onFocusTask(task.id)
                          onClose()
                        }}
                      >
                        Focus
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <Card variant="inset" padding="md" className="text-center text-xs text-landing-text-secondary">
              {summary.totalWeekTasks === 0
                ? 'No tasks recorded for this week yet. Add tasks in the Planner to build your weekly plan.'
                : 'Every task in this week is complete.'}
            </Card>
          )}

          {/* Weekly Reflection */}
          <div className="space-y-1.5 pt-2 border-t border-landing-border-subtle">
            <label
              htmlFor="weekly-review-reflection"
              className="block text-xs font-semibold text-landing-text-primary"
            >
              Weekly Reflection &amp; Next-Week Priorities
            </label>
            <textarea
              id="weekly-review-reflection"
              rows={3}
              key={`${userId ?? 'anon'}-${summary.weekStartStr}`}
              defaultValue={(() => {
                if (typeof localStorage === 'undefined') return ''
                try {
                  return localStorage.getItem(`wkly_weekly_reflection_v1_${userId ?? 'anon'}_${summary.weekStartStr}`) ?? ''
                } catch {
                  return ''
                }
              })()}
              onChange={(e) => {
                if (typeof localStorage === 'undefined') return
                try {
                  localStorage.setItem(
                    `wkly_weekly_reflection_v1_${userId ?? 'anon'}_${summary.weekStartStr}`,
                    e.target.value
                  )
                } catch {
                  // Ignore storage quota errors
                }
              }}
              placeholder="What went well, main blockers, and top priorities for next week..."
              className="w-full px-3 py-2 text-xs rounded-landing-control border border-landing-border-subtle bg-landing-inset text-landing-text-primary placeholder:text-landing-text-tertiary focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white"
            />
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-3.5 border-t border-landing-border-subtle bg-landing-card">
          <Button variant="secondary" size="sm" onClick={onClose}>
            Close
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={() => {
              onJumpToNextWeek(summary.nextMondayStr)
              onClose()
            }}
          >
            Plan Next Week
          </Button>
        </div>
      </div>
    </div>
  )
}
