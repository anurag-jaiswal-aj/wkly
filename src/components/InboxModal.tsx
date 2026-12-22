import { useMemo, useRef, useState } from 'react'
import { addDays, format, startOfWeek } from 'date-fns'
import { useModalFocusTrap } from '@/hooks/useModalFocusTrap'
import type { Task } from '@/types'
import type { TaskPriority } from '@/utils/priorityUtils'
import { Button, Card, Checkbox, IconButton } from './ui'

interface InboxModalProps {
  isOpen: boolean
  onClose: () => void
  variant?: 'modal' | 'page'
  tasks: Task[]
  todayStr: string
  onCapture: (title: string, priority: TaskPriority | null) => Promise<void>
  onUpdateTask: (taskId: string, patch: Partial<Task>) => void
  onToggleTask: (taskId: string, completed: boolean) => void
  onEditTask: (task: Task) => void
  onFocusTask: (taskId: string) => void
}

export default function InboxModal({
  isOpen,
  onClose,
  variant = 'modal',
  tasks,
  todayStr,
  onCapture,
  onUpdateTask,
  onToggleTask,
  onEditTask,
  onFocusTask,
}: InboxModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const isPage = variant === 'page'
  useModalFocusTrap(isOpen && !isPage, dialogRef, onClose, inputRef)

  const [title, setTitle] = useState('')
  const [priority, setPriority] = useState<TaskPriority | null>(null)
  const [search, setSearch] = useState('')
  const [priorityFilter, setPriorityFilter] = useState<'all' | TaskPriority | 'none'>('all')
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [submitting, setSubmitting] = useState(false)

  const tomorrowStr = format(addDays(new Date(), 1), 'yyyy-MM-dd')
  const nextMondayStr = format(addDays(startOfWeek(new Date(), { weekStartsOn: 1 }), 7), 'yyyy-MM-dd')

  const inboxTasks = useMemo(() => {
    const seen = new Set<string>()
    const q = search.trim().toLowerCase()
    return tasks.filter((t) => {
      if (t.completed || seen.has(t.id)) return false
      seen.add(t.id)
      if (q && !t.title.toLowerCase().includes(q) && !(t.description ?? '').toLowerCase().includes(q)) {
        return false
      }
      if (priorityFilter === 'none') return !t.priority
      if (priorityFilter !== 'all') return t.priority === priorityFilter
      return true
    })
  }, [tasks, search, priorityFilter])

  if (!isOpen) return null

  const handleCapture = async (e: React.FormEvent) => {
    e.preventDefault()
    const trimmed = title.trim()
    if (!trimmed || submitting) return
    setSubmitting(true)
    try {
      await onCapture(trimmed, priority)
      setTitle('')
      setPriority(null)
      inputRef.current?.focus()
    } finally {
      setSubmitting(false)
    }
  }

  const toggleSelected = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const handleBulkComplete = () => {
    for (const id of selectedIds) {
      onToggleTask(id, true)
    }
    setSelectedIds(new Set())
  }

  const handleBulkMoveToday = () => {
    for (const id of selectedIds) {
      onUpdateTask(id, { date: todayStr })
    }
    setSelectedIds(new Set())
  }

  return (
    <div
      ref={dialogRef}
      role={isPage ? undefined : 'dialog'}
      aria-modal={isPage ? undefined : true}
      aria-labelledby="inbox-modal-title"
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
              id="inbox-modal-title"
              className="text-lg font-semibold tracking-tight text-landing-text-primary"
            >
              Inbox &amp; Triage
            </h2>
            <p className="text-xs text-landing-text-secondary">
              Capture tasks quickly, set priority, and schedule them into your planner.
            </p>
          </div>
          {!isPage && (
            <IconButton size="sm" onClick={onClose} aria-label="Close inbox">
              <span className="material-symbols-outlined text-lg" aria-hidden="true">
                close
              </span>
            </IconButton>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
          {/* Fast Capture */}
          <form onSubmit={handleCapture} className="flex flex-wrap sm:flex-nowrap items-center gap-2">
            <input
              ref={inputRef}
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Capture a task..."
              aria-label="Inbox task title"
              className="input-base flex-1 min-w-[200px] py-2 text-sm"
            />
            <select
              value={priority ?? ''}
              onChange={(e) => setPriority((e.target.value as TaskPriority) || null)}
              aria-label="Inbox task priority"
              className="h-9 px-2.5 text-xs rounded-landing-control border border-landing-border-default bg-landing-card text-landing-text-primary"
            >
              <option value="">No priority</option>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </select>
            <Button type="submit" variant="primary" size="md" isLoading={submitting}>
              Add
            </Button>
          </form>

          {/* Filters */}
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter inbox..."
              aria-label="Filter inbox tasks"
              className="input-base flex-1 min-w-[160px] py-1.5 text-xs"
            />
            <select
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value as 'all' | TaskPriority | 'none')}
              aria-label="Filter inbox by priority"
              className="h-8 px-2.5 text-xs rounded-landing-control border border-landing-border-default bg-landing-card text-landing-text-primary"
            >
              <option value="all">All priorities</option>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
              <option value="none">No priority</option>
            </select>
          </div>

          {/* Bulk actions bar */}
          {selectedIds.size > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-landing-control bg-landing-inset border border-landing-border-default text-xs">
              <span className="font-medium font-landing-mono tabular-nums text-landing-text-primary">
                {selectedIds.size} selected
              </span>
              <div className="flex items-center gap-1.5">
                <Button variant="secondary" size="xs" onClick={handleBulkMoveToday}>
                  Move to Today
                </Button>
                <Button variant="primary" size="xs" onClick={handleBulkComplete}>
                  Complete
                </Button>
                <Button variant="ghost" size="xs" onClick={() => setSelectedIds(new Set())}>
                  Clear
                </Button>
              </div>
            </div>
          )}

          {/* Task list */}
          {inboxTasks.length === 0 ? (
            <Card variant="inset" padding="lg" className="text-center text-xs text-landing-text-secondary">
              Your inbox is clear. Capture a task above or adjust filters.
            </Card>
          ) : (
            <ul className="space-y-1.5">
              {inboxTasks.map((task) => {
                const isSelected = selectedIds.has(task.id)
                return (
                  <li
                    key={task.id}
                    className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 px-3 py-2 rounded-landing-control bg-landing-inset border border-landing-border-subtle text-xs"
                  >
                    <div className="flex items-center gap-2.5 min-w-0 w-full sm:w-auto sm:flex-1">
                      <Checkbox
                        size="sm"
                        checked={isSelected}
                        onCheckedChange={() => toggleSelected(task.id)}
                        aria-label={`Select "${task.title}"`}
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (variant === 'modal') onClose()
                          onEditTask(task)
                        }}
                        className="text-left min-w-0 flex-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white rounded"
                      >
                        <span className="font-medium text-landing-text-primary truncate block">
                          {task.title}
                        </span>
                        <div className="flex items-center gap-1.5 mt-0.5">
                          <span className="text-[11px] font-landing-mono text-landing-text-tertiary tabular-nums">
                            {task.date}
                          </span>
                          {task.priority && (
                            <span className="text-[10px] font-landing-mono uppercase px-1.5 py-0.5 rounded bg-landing-inset border border-landing-border-subtle text-landing-text-secondary">
                              {task.priority}
                            </span>
                          )}
                        </div>
                      </button>
                    </div>
                    <div className="flex flex-wrap items-center gap-1 flex-shrink-0">
                      <Button
                        variant="secondary"
                        size="xs"
                        onClick={() => onUpdateTask(task.id, { date: todayStr })}
                      >
                        Today
                      </Button>
                      <Button
                        variant="secondary"
                        size="xs"
                        onClick={() => onUpdateTask(task.id, { date: tomorrowStr })}
                      >
                        Tomorrow
                      </Button>
                      <Button
                        variant="secondary"
                        size="xs"
                        onClick={() => onUpdateTask(task.id, { date: nextMondayStr })}
                      >
                        Next Mon
                      </Button>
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
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  )
}
