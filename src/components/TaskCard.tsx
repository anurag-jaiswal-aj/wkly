import { Task } from '@/types'
import { motion } from 'framer-motion'
import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { format, parseISO } from 'date-fns'
import { parseTaskReminderDateTime } from '@/utils/reminderUtils'
import { useState, memo, lazy, Suspense } from 'react'
import { getTagContrastColor } from '@/utils/tagUtils'
import { getProjectSwatchClass, type ProjectSwatchId } from '@/utils/projectsAndGoals'
import { formatMinutesOfDay } from '@/utils/timeBlocks'
import { Checkbox } from './ui'

const ConfirmDialog = lazy(() => import('./ConfirmDialog'))

interface TaskCardProps {
  task: Task
  onEdit: (task: Task) => void
  onToggle: (id: string, completed: boolean) => void
  onDelete: (id: string) => void
  onToggleSubtask?: (taskId: string, subtaskId: string) => void | Promise<void>
  onFocusTask?: (taskId: string) => void
  showDate?: boolean
  projectName?: string | null
  projectSwatch?: ProjectSwatchId | null
  isBlocked?: boolean
  blockingCount?: number
  scheduledBlock?: { startMinutes: number; durationMinutes: number } | null
}

// Memoize TaskCard to prevent unnecessary re-renders
const TaskCard = memo(function TaskCard({
  task,
  onEdit,
  onToggle,
  onDelete,
  onToggleSubtask,
  onFocusTask,
  showDate,
  projectName,
  projectSwatch,
  isBlocked = false,
  blockingCount = 0,
  scheduledBlock = null,
}: TaskCardProps) {
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false)
  const [subtasksExpanded, setSubtasksExpanded] = useState(false)
  const [togglingSubtaskId, setTogglingSubtaskId] = useState<string | null>(null)
  
  const subtasks = task.subtasks || []
  const completedSubtasks = subtasks.filter(st => st.completed).length
  const totalSubtasks = subtasks.length
  
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: task.id })

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  }

  const getPriorityColor = () => {
    if (!task.priority) return ''
    switch (task.priority) {
      case 'high': return 'border-l-4 border-l-black dark:border-l-white'
      case 'medium': return 'border-l-4 border-l-gray-600 dark:border-l-gray-400'
      case 'low': return 'border-l-4 border-l-gray-300 dark:border-l-gray-700'
      default: return ''
    }
  }

  const reminderDt = task.reminder_time
    ? parseTaskReminderDateTime(task.date, task.reminder_time)
    : null
  const formattedReminderTime = reminderDt ? format(reminderDt, 'h:mm a') : null
  const formattedBlockTime =
    !formattedReminderTime && scheduledBlock
      ? `${formatMinutesOfDay(scheduledBlock.startMinutes)} · ${scheduledBlock.durationMinutes}m`
      : null

  return (
    <motion.div
      ref={setNodeRef}
      style={style}
      onPointerDown={listeners?.onPointerDown as React.PointerEventHandler<HTMLDivElement> | undefined}
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: isDragging ? 0.5 : 1, y: 0 }}
      exit={{ opacity: 0, y: -10 }}
      transition={{ duration: 0.2 }}
      data-tour="task-card"
      className={`
        group relative p-2.5 mb-2 rounded-landing-control border bg-landing-card border-landing-border-default
        hover:shadow-landing-card hover:border-landing-border-strong
        transition-all duration-150
        ${task.completed ? 'opacity-65 bg-landing-inset/50 border-landing-border-subtle' : 'shadow-landing-sm'}
        ${isDragging ? 'shadow-landing-elevated z-50 scale-[1.02] cursor-grabbing' : ''}
        ${getPriorityColor()}
      `}
    >
      <div className="flex items-start gap-2 min-w-0">
        {/* Keyboard-accessible drag handle (hidden visually at rest, visible on keyboard focus) */}
        <button
          type="button"
          {...attributes}
          {...listeners}
          aria-label={`Drag task: ${task.title}`}
          data-testid="drag-handle"
          data-task-id={task.id}
          className="sr-only focus:not-sr-only focus:mt-0.5 focus:flex-shrink-0 focus:p-1 focus:rounded focus:text-landing-text-primary focus:ring-2 focus:ring-black dark:focus:ring-white"
        >
          <span className="material-symbols-outlined text-base leading-none select-none pointer-events-none" aria-hidden="true">
            drag_indicator
          </span>
        </button>

        <Checkbox
          checked={task.completed}
          stopPropagation
          indicator="dot"
          onCheckedChange={(next) => onToggle(task.id, next)}
          aria-label={task.completed ? `Mark "${task.title}" as incomplete` : `Mark "${task.title}" as complete`}
          className="mt-1 hover:scale-110 transition-all duration-150 after:-inset-2"
        />

        <button
          className="flex-1 min-w-0 text-left cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white rounded p-1 -m-1"
          onClick={() => onEdit(task)}
          aria-label={`Edit task: ${task.title}`}
        >
          {/* Primary Row: Title & Priority */}
          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
            <p className={`text-sm font-medium leading-snug break-words min-w-0 ${task.completed ? 'line-through text-gray-500' : 'text-gray-900 dark:text-gray-100'}`}>
              {task.title}
            </p>
            {task.priority && (
              <span
                aria-label={`Priority: ${task.priority}`}
                title={`Priority: ${task.priority}`}
                className={`text-xs px-1.5 py-0.5 rounded font-medium flex-shrink-0 ${
                  task.priority === 'high' ? 'bg-gray-900 dark:bg-gray-100 text-white dark:text-black' :
                  task.priority === 'medium' ? 'bg-gray-600 dark:bg-gray-400 text-white dark:text-black' :
                  'bg-gray-200 dark:bg-gray-700 text-gray-800 dark:text-gray-200'
                }`}
              >
                {task.priority === 'high' ? '!!!' : task.priority === 'medium' ? '!!' : '!'}
              </span>
            )}
          </div>
          {task.description && (
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1 line-clamp-2">
              {task.description}
            </p>
          )}
          {/* Secondary Metadata Row: Due Date, Scheduled Time & Recurrence */}
          {(showDate || formattedReminderTime || formattedBlockTime || (task.recurrence && task.recurrence !== 'none')) && (
            <div className="flex flex-wrap items-center gap-2 mt-1.5 text-xs text-gray-500 dark:text-gray-400">
              {showDate && (
                <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300">
                  {format(parseISO(task.date), 'MMM d')}
                </span>
              )}
              {formattedReminderTime && (
                <span
                  className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300"
                  title={`Scheduled at ${formattedReminderTime}`}
                >
                  <span className="material-symbols-outlined text-[13px]" aria-hidden="true">schedule</span>
                  {formattedReminderTime}
                </span>
              )}
              {formattedBlockTime && (
                <span
                  data-testid="task-scheduled-badge"
                  className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300"
                  title={`Scheduled block: ${formattedBlockTime}`}
                >
                  <span className="material-symbols-outlined text-[13px]" aria-hidden="true">schedule</span>
                  {formattedBlockTime}
                </span>
              )}
              {task.recurrence && task.recurrence !== 'none' && (
                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300" title={`Repeats ${task.recurrence}`}>
                  <span className="material-symbols-outlined text-[13px]" aria-hidden="true">loop</span>
                  {task.recurrence === 'daily' ? 'Daily' : 
                   task.recurrence === 'weekly' ? 'Weekly' :
                   task.recurrence === 'biweekly' ? 'Bi-weekly' : 'Monthly'}
                </span>
              )}
            </div>
          )}
          {task.tags && task.tags.length > 0 && (
            <div className="flex flex-wrap gap-1 mt-2">
              {task.tags.map((tag) => (
                <span
                  key={tag.id}
                  className="inline-flex items-center px-1.5 py-0.5 rounded text-xs font-medium truncate max-w-[140px]"
                  style={{ backgroundColor: tag.color, color: getTagContrastColor(tag.color) }}
                >
                  {tag.name}
                </span>
              ))}
            </div>
          )}
          {(projectName || isBlocked) && (
            <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
              {projectName && (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] font-medium bg-landing-inset border border-landing-border-subtle text-landing-text-secondary max-w-[160px] truncate">
                  {projectSwatch && (
                    <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${getProjectSwatchClass(projectSwatch)}`} aria-hidden="true" />
                  )}
                  <span className="truncate">{projectName}</span>
                </span>
              )}
              {isBlocked && (
                <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-landing-mono uppercase border border-landing-border-strong bg-landing-inset text-landing-text-primary shrink-0">
                  Blocked{blockingCount > 1 ? ` (${blockingCount})` : ''}
                </span>
              )}
            </div>
          )}
          {totalSubtasks > 0 && (
            <div className="flex items-center gap-2 mt-2">
              <div className="flex-1 h-1.5 bg-gray-200 dark:bg-gray-800 rounded-full overflow-hidden">
                <motion.div 
                  initial={{ width: 0 }}
                  animate={{ width: `${(completedSubtasks / totalSubtasks) * 100}%` }}
                  transition={{ duration: 0.3, ease: 'easeOut' }}
                  className="h-full bg-gray-900 dark:bg-gray-100 rounded-full"
                />
              </div>
              <span className={`text-xs font-medium ${completedSubtasks === totalSubtasks ? 'text-gray-900 dark:text-gray-100' : 'text-gray-500'}`}>
                {completedSubtasks}/{totalSubtasks}
              </span>
            </div>
          )}
        </button>

      </div>

      {/* Reserved non-overlapping action row */}
      <div
        onPointerDown={(e) => e.stopPropagation()}
        className="flex items-center justify-end gap-1 mt-1.5 pt-1 border-t border-landing-border-subtle/40 sm:opacity-60 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 transition-opacity"
      >
          {totalSubtasks > 0 && onToggleSubtask && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                setSubtasksExpanded((prev) => !prev)
              }}
              aria-expanded={subtasksExpanded}
              aria-label={subtasksExpanded ? `Collapse subtasks for ${task.title}` : `Expand subtasks for ${task.title}`}
              title={subtasksExpanded ? 'Hide subtasks' : 'Show subtasks'}
              className="text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-100 p-1 rounded transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white"
            >
              <span className="material-symbols-outlined text-lg w-6 h-6 overflow-hidden inline-flex items-center justify-center" aria-hidden="true">
                {subtasksExpanded ? 'expand_less' : 'expand_more'}
              </span>
            </button>
          )}
          <button
            onClick={(e) => {
              e.stopPropagation()
              setShowDeleteConfirm(true)
            }}
            className="sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 focus-visible:opacity-100 text-gray-600 dark:text-gray-400 hover:text-gray-900
                       dark:hover:text-gray-100 p-1 rounded transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white"
            aria-label={`Delete task: ${task.title}`}
            title="Delete task"
          >
            <span className="material-symbols-outlined text-xl w-6 h-6 overflow-hidden inline-flex items-center justify-center" aria-hidden="true">close</span>
          </button>
          {onFocusTask && !task.completed && !isBlocked && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                onFocusTask(task.id)
              }}
              className="sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 focus-visible:opacity-100 text-gray-600 dark:text-gray-400 hover:text-gray-900
                         dark:hover:text-gray-100 p-1 rounded transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white"
              aria-label={`Focus on task: ${task.title}`}
              title="Focus on task"
            >
              <span className="material-symbols-outlined text-lg w-6 h-6 overflow-hidden inline-flex items-center justify-center" aria-hidden="true">center_focus_strong</span>
            </button>
          )}
      </div>

      {subtasksExpanded && totalSubtasks > 0 && onToggleSubtask && (
        <ul
          className="mt-2 pt-2 border-t border-gray-100 dark:border-gray-800 space-y-1 pl-6"
          aria-label={`Subtasks for ${task.title}`}
        >
          {subtasks.map((sub) => (
            <li key={sub.id}>
              <button
                type="button"
                role="checkbox"
                aria-checked={sub.completed}
                aria-label={`${sub.completed ? 'Reopen' : 'Complete'} subtask: ${sub.title}`}
                disabled={togglingSubtaskId === sub.id}
                onClick={async (e) => {
                  e.stopPropagation()
                  if (togglingSubtaskId === sub.id) return
                  setTogglingSubtaskId(sub.id)
                  try {
                    await onToggleSubtask(task.id, sub.id)
                  } finally {
                    setTogglingSubtaskId(null)
                  }
                }}
                className={`w-full flex items-center gap-1.5 text-left text-xs py-1 px-1 rounded hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white disabled:opacity-60 ${
                  sub.completed ? 'line-through text-gray-400' : 'text-gray-700 dark:text-gray-200'
                }`}
              >
                <span className="material-symbols-outlined text-[14px] flex-shrink-0" aria-hidden="true">
                  {sub.completed ? 'check_box' : 'check_box_outline_blank'}
                </span>
                <span className="truncate">{sub.title}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {showDeleteConfirm && (
        <Suspense fallback={null}>
          <ConfirmDialog
            isOpen={showDeleteConfirm}
            onClose={() => setShowDeleteConfirm(false)}
            onConfirm={() => {
              setShowDeleteConfirm(false)
              onDelete(task.id)
            }}
            title={task.recurrence && task.recurrence !== 'none' ? 'Delete Recurring Occurrence' : 'Delete Task'}
            message={
              task.recurrence && task.recurrence !== 'none'
                ? 'This is a recurring task. Deleting it removes only this occurrence and stops future occurrences from being generated from it.'
                : 'Are you sure you want to delete this task? This action cannot be undone.'
            }
            confirmText="Delete"
            cancelText="Cancel"
          />
        </Suspense>
      )}
    </motion.div>
  )
})

export default TaskCard
