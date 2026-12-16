import { Task } from '@/types'
import { motion } from 'framer-motion'
import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { format, parseISO } from 'date-fns'
import { parseTaskReminderDateTime } from '@/utils/reminderUtils'
import { useState, memo, lazy, Suspense } from 'react'
import { getTagContrastColor } from '@/utils/tagUtils'

const ConfirmDialog = lazy(() => import('./ConfirmDialog'))

interface TaskCardProps {
  task: Task
  onEdit: (task: Task) => void
  onToggle: (id: string, completed: boolean) => void
  onDelete: (id: string) => void
  onToggleSubtask?: (taskId: string, subtaskId: string) => void | Promise<void>
  onFocusTask?: (taskId: string) => void
  showDate?: boolean
}

// Memoize TaskCard to prevent unnecessary re-renders
const TaskCard = memo(function TaskCard({ task, onEdit, onToggle, onDelete, onToggleSubtask, onFocusTask, showDate }: TaskCardProps) {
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

  return (
    <motion.div
      ref={setNodeRef}
      style={style}
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: isDragging ? 0.5 : 1, y: 0 }}
      exit={{ opacity: 0, y: -10 }}
      transition={{ duration: 0.2 }}
      data-tour="task-card"
      className={`
        group p-3 md:p-4 mb-2 card
        hover:shadow-md hover:border-gray-400 dark:hover:border-gray-500
        transition-all duration-150
        ${task.completed ? 'opacity-60' : ''}
        ${isDragging ? 'shadow-xl z-50 scale-[1.02]' : ''}
        ${getPriorityColor()}
      `}
    >
      <div className="flex items-start gap-2 sm:gap-3">
        {/* Dedicated Accessible Drag Handle */}
        <button
          type="button"
          {...attributes}
          {...listeners}
          aria-label={`Drag task: ${task.title}`}
          data-testid="drag-handle"
          data-task-id={task.id}
          className="mt-1 flex-shrink-0 p-1 -m-1 rounded text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-200 cursor-grab active:cursor-grabbing touch-none focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white transition-colors"
        >
          <span className="material-symbols-outlined text-base leading-none select-none pointer-events-none" aria-hidden="true">
            drag_indicator
          </span>
        </button>

        <button
          onClick={(e) => {
            e.stopPropagation()
            onToggle(task.id, !task.completed)
          }}
          aria-label={task.completed ? `Mark "${task.title}" as incomplete` : `Mark "${task.title}" as complete`}
          aria-checked={task.completed}
          role="checkbox"
          className="relative mt-1 flex-shrink-0 w-5 h-5 rounded border-2 border-gray-400 dark:border-gray-600
                     hover:border-black dark:hover:border-white hover:scale-110 transition-all duration-150
                     flex items-center justify-center
                     focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white
                     after:absolute after:-inset-2 after:content-['']"
        >
          {task.completed && (
            <motion.div 
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              className="w-2.5 h-2.5 bg-black dark:bg-white rounded-sm" 
            />
          )}
        </button>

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
          {(showDate || formattedReminderTime || (task.recurrence && task.recurrence !== 'none')) && (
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

        <div className="flex items-center gap-1 flex-shrink-0">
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
              <span className="material-symbols-outlined text-lg" aria-hidden="true">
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
            <span className="material-symbols-outlined text-xl" aria-hidden="true">close</span>
          </button>
          {onFocusTask && !task.completed && (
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
              <span className="material-symbols-outlined text-lg" aria-hidden="true">center_focus_strong</span>
            </button>
          )}
        </div>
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
