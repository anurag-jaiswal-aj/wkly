import { Task } from '@/types'
import TaskCard from './TaskCard'
import EmptyState from './EmptyState'
import { useDroppable } from '@dnd-kit/core'
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { format, isToday } from 'date-fns'
import { memo, useMemo } from 'react'

interface DayColumnProps {
  date: Date
  tasks: Task[]
  onTaskEdit: (task: Task) => void
  onTaskToggle: (id: string, completed: boolean) => void
  onTaskDelete: (id: string) => void
  onToggleSubtask?: (taskId: string, subtaskId: string) => void | Promise<void>
  onFocusTask?: (taskId: string) => void
  onAddTask: (date: string) => void
  showDatesOnTasks?: boolean
}

// Memoize DayColumn to prevent unnecessary re-renders
const DayColumn = memo(function DayColumn({
  date,
  tasks,
  onTaskEdit,
  onTaskToggle,
  onTaskDelete,
  onToggleSubtask,
  onFocusTask,
  onAddTask,
  showDatesOnTasks,
}: DayColumnProps) {
  const dateStr = format(date, 'yyyy-MM-dd')
  const { setNodeRef, isOver } = useDroppable({
    id: dateStr,
  })

  const today = isToday(date)

  const taskIds = useMemo(() => tasks.map(t => t.id), [tasks])

  return (
    <div
      ref={setNodeRef}
      role="region"
      aria-label={`Tasks for ${format(date, 'EEEE, MMMM d, yyyy')}`}
      className={`
        w-full sm:w-[320px] md:w-[280px] lg:w-[260px] xl:w-auto xl:min-w-0
        snap-start shrink-0
        border-r border-gray-200 dark:border-gray-800 xl:border-r-0 last:border-r-0
        flex flex-col h-full
        ${today ? 'bg-gray-50 dark:bg-gray-900' : ''}
        ${isOver ? 'bg-gray-100 dark:bg-gray-800' : ''}
        transition-colors
      `}
    >
      <div className="p-2.5 sm:p-3 border-b border-gray-200 dark:border-gray-800 flex-shrink-0
                      bg-white dark:bg-black">
        <div className="flex flex-col items-center gap-1">
          <div className="text-[11px] uppercase tracking-wider text-gray-500 dark:text-gray-400 flex items-center gap-1">
            <span>{format(date, 'EEE')}</span>
            {tasks.length > 0 && (
              <span className="text-[10px] font-medium text-gray-500 dark:text-gray-400">
                ({tasks.length})
              </span>
            )}
          </div>
          <div
            data-today={today ? 'true' : undefined}
            className={`w-8 h-8 flex items-center justify-center rounded-full text-base md:text-lg transition-colors ${
              today
                ? 'bg-black text-white dark:bg-white dark:text-black font-semibold'
                : 'font-light text-gray-900 dark:text-gray-100'
            }`}
          >
            {format(date, 'd')}
          </div>
        </div>
      </div>

      <div className="p-2 sm:p-2 md:p-3 flex-1 min-h-0 overflow-y-auto">
        <SortableContext items={taskIds} strategy={verticalListSortingStrategy}>
          {tasks.map((task) => (
            <TaskCard
              key={task.id}
              task={task}
              onEdit={onTaskEdit}
              onToggle={onTaskToggle}
              onDelete={onTaskDelete}
              onToggleSubtask={onToggleSubtask}
              onFocusTask={onFocusTask}
              showDate={showDatesOnTasks}
            />
          ))}
        </SortableContext>

        {tasks.length === 0 && !isOver && (
          <EmptyState
            icon="event_available"
            title={today ? "Start your day" : "No tasks"}
            description={today ? "Add tasks to organize your day" : "Plan ahead by adding tasks"}
          />
        )}

        <button
          onClick={() => onAddTask(dateStr)}
          aria-label={`Add task for ${format(date, 'EEEE, MMMM d')}`}
          data-tour="add-task"
          className="w-full py-2 md:py-2.5 text-xs md:text-sm text-gray-600 dark:text-gray-300 hover:text-black dark:hover:text-white
                     border border-dashed border-gray-300 dark:border-gray-700
                     hover:border-gray-500 dark:hover:border-gray-500
                     hover:bg-gray-50 dark:hover:bg-gray-900
                     focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white
                     transition-all mt-2 rounded"
        >
          + Add task
        </button>
      </div>
    </div>
  )
})

export default DayColumn
