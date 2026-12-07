import { format, isSameMonth, isToday, addMonths, subMonths } from 'date-fns'
import { getMonthViewGridDays } from '@/utils/calendarGrid'
import { Task } from '@/types'
import { DndContext, DragStartEvent, DragEndEvent, DragCancelEvent, useSensor, useSensors, PointerSensor, TouchSensor, KeyboardSensor, DragOverlay, closestCorners } from '@dnd-kit/core'
import { sortableKeyboardCoordinates, useSortable, SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { useDroppable } from '@dnd-kit/core'
import TaskCard from './TaskCard'
import { useState } from 'react'
import { sortTasks, resolveMonthDropTarget, createDndAnnouncements, isReorderNoop } from '@/utils/dndUtils'
import { sortTasksByPriority } from '@/utils/priorityUtils'
import { useDndFocusRestore } from '@/hooks/useDndFocusRestore'

interface MonthViewProps {
  currentDate: Date
  tasks: Task[]
  onDateChange: (date: Date) => void
  onTaskEdit: (task: Task) => void
  onTaskToggle: (id: string, completed: boolean) => void
  onTaskDelete: (id: string) => void
  onAddTask: (date: string) => void
  onTaskReorder: (taskId: string, newDate: string, newOrderIndex: number, newTime?: string | null, overTaskId?: string) => void
  sortByPriority?: boolean
}

interface CalendarDayProps {
  date: Date
  currentMonth: Date
  tasks: Task[]
  onTaskEdit: (task: Task) => void
  onTaskToggle: (id: string, completed: boolean) => void
  onAddTask: (date: string) => void
  sortByPriority?: boolean
}

interface MonthTaskItemProps {
  task: Task
  onEdit: (task: Task) => void
  onToggle: (id: string, completed: boolean) => void
}

function MonthTaskItem({ task, onEdit, onToggle }: MonthTaskItemProps) {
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

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`text-xs p-1.5 rounded hover:shadow-sm transition-shadow
                 bg-gray-100 dark:bg-gray-900 border border-gray-200 dark:border-gray-800
                 flex items-center gap-1.5 ${isDragging ? 'opacity-50 shadow-md z-20' : ''}`}
    >
      <button
        type="button"
        {...attributes}
        {...listeners}
        aria-label={`Drag task: ${task.title}`}
        data-testid="month-task-drag-handle"
        data-task-id={task.id}
        className="touch-none text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 cursor-grab active:cursor-grabbing p-0.5 -m-0.5 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white flex-shrink-0"
      >
        <span className="material-symbols-outlined text-sm leading-none select-none pointer-events-none" aria-hidden="true">
          drag_indicator
        </span>
      </button>

      <label className="w-6 h-6 inline-flex items-center justify-center cursor-pointer flex-shrink-0">
        <input
          type="checkbox"
          checked={task.completed}
          onChange={(e) => {
            e.stopPropagation()
            onToggle(task.id, !task.completed)
          }}
          aria-label={`Toggle ${task.title}`}
          className="w-3.5 h-3.5 rounded cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white"
        />
      </label>

      <button
        onClick={() => onEdit(task)}
        className="flex-1 min-w-[24px] text-left truncate outline-none rounded py-0.5 focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white cursor-pointer"
        aria-label={`Edit task: ${task.title}`}
      >
        <span className={`${task.completed ? 'line-through text-gray-500' : ''}`}>
          {task.title}
        </span>
      </button>

      {task.priority && (
        <span
          aria-label={`Priority: ${task.priority}`}
          className={`text-[10px] font-bold px-1 rounded flex-shrink-0 ${
            task.priority === 'high'
              ? 'bg-black dark:bg-white text-white dark:text-black'
              : task.priority === 'medium'
              ? 'bg-gray-200 dark:bg-gray-800 text-gray-800 dark:text-gray-200'
              : 'bg-gray-100 dark:bg-gray-900 text-gray-600 dark:text-gray-400'
          }`}
        >
          {task.priority === 'high' ? '!!!' : task.priority === 'medium' ? '!!' : '!'}
        </span>
      )}
    </div>
  )
}

function CalendarDay({ date, currentMonth, tasks, onTaskEdit, onTaskToggle, onAddTask, sortByPriority = false }: CalendarDayProps) {
  const [expanded, setExpanded] = useState(false)
  const dateStr = format(date, 'yyyy-MM-dd')
  const isCurrentMonth = isSameMonth(date, currentMonth)
  const today = isToday(date)
  
  const { setNodeRef, isOver } = useDroppable({
    id: dateStr,
  })

  const rawDayTasks = tasks.filter(t => t.date === dateStr)
  const dayTasks = sortByPriority ? sortTasksByPriority(rawDayTasks) : sortTasks(rawDayTasks)

  const displayedTasks = expanded ? dayTasks : dayTasks.slice(0, 3)
  const remainingCount = dayTasks.length - 3

  return (
    <div
      ref={setNodeRef}
      className={`
        min-h-[120px] ${expanded ? '' : 'max-h-[200px]'} border border-gray-200 dark:border-gray-800 p-2 flex flex-col
        ${!isCurrentMonth ? 'bg-gray-50/60 dark:bg-gray-950 opacity-50' : 'bg-white dark:bg-black'}
        ${today ? 'ring-2 ring-inset ring-black dark:ring-white' : ''}
        ${isOver ? 'bg-gray-100 dark:bg-gray-800/70' : ''}
        transition-colors group
      `}
    >
      <div className="flex items-center justify-between mb-1 flex-shrink-0">
        <span className={
          today
            ? 'w-6 h-6 rounded-full bg-black text-white dark:bg-white dark:text-black inline-flex items-center justify-center text-xs font-semibold'
            : `text-sm font-medium ${isCurrentMonth ? 'text-gray-900 dark:text-gray-100' : 'text-gray-400 dark:text-gray-600'}`
        }>
          {format(date, 'd')}
        </span>
        {isCurrentMonth && (
          <button
            onClick={() => onAddTask(dateStr)}
            className="opacity-60 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 focus-visible:opacity-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white p-1 rounded text-gray-500 dark:text-gray-400 hover:text-black dark:hover:text-white transition-opacity"
            aria-label={`Add task for ${format(date, 'MMMM d')}`}
          >
            <span className="material-symbols-outlined text-sm">add</span>
          </button>
        )}
      </div>

      <div className="space-y-1 flex-1 min-h-0 overflow-y-auto">
        <SortableContext items={displayedTasks.map(t => t.id)} strategy={verticalListSortingStrategy}>
          {displayedTasks.map(task => (
            <MonthTaskItem
              key={task.id}
              task={task}
              onEdit={onTaskEdit}
              onToggle={onTaskToggle}
            />
          ))}
        </SortableContext>
        
        {dayTasks.length > 3 && (
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            aria-expanded={expanded}
            className="w-full text-left text-xs font-medium text-gray-600 dark:text-gray-300 hover:text-black dark:hover:text-white pl-1 py-0.5 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white transition-colors"
          >
            {expanded ? 'Show less' : `+${remainingCount} more`}
          </button>
        )}
      </div>
    </div>
  )
}

export default function MonthView({
  currentDate,
  tasks,
  onDateChange,
  onTaskEdit,
  onTaskToggle,
  onAddTask,
  onTaskReorder,
  sortByPriority = false,
}: MonthViewProps) {
  const [activeTask, setActiveTask] = useState<Task | null>(null)
  const { registerDragStart, registerDragEnd, registerDragCancel } = useDndFocusRestore(tasks)

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 8,
      },
    }),
    useSensor(TouchSensor, {
      activationConstraint: {
        delay: 250,
        tolerance: 5,
      },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  )

  const days = getMonthViewGridDays(currentDate)
  const weekDays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

  const goToPreviousMonth = () => {
    onDateChange(subMonths(currentDate, 1))
  }

  const goToNextMonth = () => {
    onDateChange(addMonths(currentDate, 1))
  }

  const goToToday = () => {
    onDateChange(new Date())
  }

  const handleDragStart = (event: DragStartEvent) => {
    registerDragStart(event)
    const task = tasks.find(t => t.id === event.active.id)
    setActiveTask(task || null)
  }

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event
    setActiveTask(null)

    if (!over || active.id === over.id) {
      registerDragEnd(event, true)
      return
    }

    const taskId = active.id as string
    const overId = over.id as string

    const resolved = resolveMonthDropTarget(taskId, overId, tasks)
    if (!resolved) {
      registerDragEnd(event, true)
      return
    }

    const currentTask = tasks.find(t => t.id === taskId)
    if (!currentTask) {
      registerDragEnd(event, true)
      return
    }

    const targetOverId = resolved.overTaskId || (resolved.targetOrderIndex >= 0 ? resolved.overTaskId : resolved.targetDate) || resolved.targetDate
    if (isReorderNoop(tasks, taskId, targetOverId, resolved.targetDate, undefined)) {
      registerDragEnd(event, true)
      return
    }

    registerDragEnd(event)
    onTaskReorder(taskId, resolved.targetDate, resolved.targetOrderIndex, undefined, resolved.overTaskId)
  }

  const handleDragCancel = (event: DragCancelEvent) => {
    registerDragCancel(event, activeTask?.id)
    setActiveTask(null)
  }

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="border-b border-gray-200 dark:border-gray-800 p-3 md:p-4 flex flex-col sm:flex-row items-center justify-between gap-3 flex-shrink-0">
        <div className="flex items-center gap-2 md:gap-4">
          <button
            onClick={goToPreviousMonth}
            className="text-gray-500 hover:text-black dark:hover:text-white p-1"
            aria-label="Previous month"
          >
            <span className="material-symbols-outlined text-xl md:text-2xl">chevron_left</span>
          </button>
          <h2 className="text-base md:text-lg font-light whitespace-nowrap min-w-[150px] text-center">
            {format(currentDate, 'MMMM yyyy')}
          </h2>
          <button
            onClick={goToNextMonth}
            className="text-gray-500 hover:text-black dark:hover:text-white p-1"
            aria-label="Next month"
          >
            <span className="material-symbols-outlined text-xl md:text-2xl">chevron_right</span>
          </button>
        </div>

        <button
          onClick={goToToday}
          className="btn-secondary text-xs md:text-sm px-3 py-1.5 md:py-2 w-full sm:w-auto"
        >
          Today
        </button>
      </div>

      {/* Calendar Grid */}
      <div className="flex-1 min-h-0 overflow-auto p-2 md:p-4">
        <DndContext
          sensors={sensors}
          collisionDetection={closestCorners}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
          onDragCancel={handleDragCancel}
          accessibility={{ announcements: createDndAnnouncements(tasks) }}
        >
          <div role="region" aria-label="Monthly calendar" className="h-full min-w-[600px]">
            {/* Week day headers */}
            <div className="grid grid-cols-7 mb-2 sticky top-0 z-10 bg-white dark:bg-black">
              {weekDays.map(day => (
                <div
                  key={day}
                  className="text-center text-xs font-medium text-gray-500 dark:text-gray-400 py-2"
                >
                  {day}
                </div>
              ))}
            </div>

            {/* Calendar days */}
            <div className="grid grid-cols-7 gap-0 auto-rows-fr group">
              {days.map(day => (
                <CalendarDay
                  key={day.toISOString()}
                  date={day}
                  currentMonth={currentDate}
                  tasks={tasks}
                  onTaskEdit={onTaskEdit}
                  onTaskToggle={onTaskToggle}
                  onAddTask={onAddTask}
                  sortByPriority={sortByPriority}
                />
              ))}
            </div>
          </div>

          <DragOverlay>
            {activeTask && (
              <div className="w-64">
                <TaskCard
                  task={activeTask}
                  onEdit={() => {}}
                  onToggle={() => {}}
                  onDelete={() => {}}
                  showDate={true}
                />
              </div>
            )}
          </DragOverlay>
        </DndContext>
      </div>
    </div>
  )
}
