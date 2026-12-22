import { format, isSameMonth, isToday } from 'date-fns'
import { getMonthViewGridDays } from '@/utils/calendarGrid'
import { getTagContrastColor } from '@/utils/tagUtils'
import { Task } from '@/types'
import { DndContext, DragStartEvent, DragEndEvent, DragCancelEvent, useSensor, useSensors, PointerSensor, TouchSensor, KeyboardSensor, DragOverlay, closestCorners } from '@dnd-kit/core'
import { sortableKeyboardCoordinates, useSortable, SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { useDroppable } from '@dnd-kit/core'
import TaskCard from './TaskCard'
import { useState, useEffect, lazy, Suspense } from 'react'
const ConfirmDialog = lazy(() => import('./ConfirmDialog'))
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
  onSelectDay?: (dateStr: string) => void
  sortByPriority?: boolean
}

interface CalendarDayProps {
  date: Date
  currentMonth: Date
  tasks: Task[]
  onTaskEdit: (task: Task) => void
  onTaskToggle: (id: string, completed: boolean) => void
  onAddTask: (date: string) => void
  onSelectDay?: (dateStr: string) => void
  onTaskDelete?: (id: string) => void
  sortByPriority?: boolean
}

interface MonthTaskItemProps {
  task: Task
  onEdit: (task: Task) => void
  onToggle: (id: string, completed: boolean) => void
  onDelete?: (task: Task) => void
}

function MonthTaskItem({ task, onEdit, onToggle, onDelete }: MonthTaskItemProps) {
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
      className={`group/task text-xs p-1.5 rounded-landing-control hover:shadow-landing-sm transition-shadow
                 bg-landing-card border border-landing-border-subtle
                 flex items-center gap-1.5 ${isDragging ? 'opacity-50 shadow-md z-20' : ''}`}
    >
      <button
        type="button"
        {...attributes}
        {...listeners}
        aria-label={`Drag task: ${task.title}`}
        data-testid="month-task-drag-handle"
        data-task-id={task.id}
        className="touch-none text-landing-text-muted hover:text-landing-text-primary cursor-grab active:cursor-grabbing p-1 -m-0.5 min-w-[24px] min-h-[24px] inline-flex items-center justify-center rounded-landing-control focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white flex-shrink-0"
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

      {task.recurrence && task.recurrence !== 'none' && (
        <span
          title={`Repeats ${task.recurrence}`}
          aria-label={`Repeats ${task.recurrence}`}
          className="material-symbols-outlined text-[12px] text-gray-500 dark:text-gray-400 flex-shrink-0"
        >
          loop
        </span>
      )}

      {task.subtasks && task.subtasks.length > 0 && (
        <span
          aria-label={`${task.subtasks.filter(s => s.completed).length} of ${task.subtasks.length} subtasks completed`}
          className="text-[10px] font-medium font-landing-mono text-gray-500 dark:text-gray-400 flex-shrink-0 tabular-nums"
        >
          {task.subtasks.filter(s => s.completed).length}/{task.subtasks.length}
        </span>
      )}

      {task.tags && task.tags.length > 0 && (
        <span className="flex items-center gap-0.5 flex-shrink-0" aria-label={`Tags: ${task.tags.map(t => t.name).join(', ')}`}>
          {task.tags.slice(0, 3).map(tag => (
            <span
              key={tag.id}
              title={tag.name}
              className="w-2 h-2 rounded-full flex-shrink-0"
              style={{ backgroundColor: tag.color }}
            />
          ))}
        </span>
      )}

      {task.priority && (
        <span
          aria-label={`Priority: ${task.priority}`}
          className={`text-[10px] font-bold font-landing-mono px-1 rounded flex-shrink-0 ${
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
      {onDelete && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            onDelete(task)
          }}
          className="opacity-60 sm:opacity-0 sm:group-hover/task:opacity-100 focus-visible:opacity-100 text-landing-text-muted hover:text-landing-text-primary p-1 min-w-[24px] min-h-[24px] inline-flex items-center justify-center rounded-landing-control focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white flex-shrink-0"
          aria-label={`Delete task: ${task.title}`}
          title="Delete task"
        >
          <span className="material-symbols-outlined text-[12px]" aria-hidden="true">close</span>
        </button>
      )}
    </div>
  )
}

function CalendarDay({ date, currentMonth, tasks, onTaskEdit, onTaskToggle, onAddTask, onSelectDay, onTaskDelete, sortByPriority = false }: CalendarDayProps) {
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
        {onSelectDay ? (
          <button
            type="button"
            onClick={() => onSelectDay(dateStr)}
            aria-label={`Open Day view for ${dateStr}`}
            className={
              today
                ? 'w-6 h-6 rounded-full bg-black text-white dark:bg-white dark:text-black inline-flex items-center justify-center text-xs font-semibold hover:opacity-80 focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white'
                : `text-sm font-medium hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white rounded px-0.5 ${isCurrentMonth ? 'text-gray-900 dark:text-gray-100' : 'text-gray-400 dark:text-gray-600'}`
            }
          >
            {format(date, 'd')}
          </button>
        ) : (
          <span className={
            today
              ? 'w-6 h-6 rounded-full bg-black text-white dark:bg-white dark:text-black inline-flex items-center justify-center text-xs font-semibold'
              : `text-sm font-medium ${isCurrentMonth ? 'text-gray-900 dark:text-gray-100' : 'text-gray-400 dark:text-gray-600'}`
          }>
            {format(date, 'd')}
          </span>
        )}
        {isCurrentMonth && (
          <button
            type="button"
            onClick={() => onAddTask(dateStr)}
            className="opacity-60 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 focus-visible:opacity-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white p-1 min-w-[24px] min-h-[24px] inline-flex items-center justify-center rounded-landing-control text-landing-text-secondary hover:text-landing-text-primary transition-opacity"
            aria-label={`Add task for ${format(date, 'MMMM d')}`}
          >
            <span className="material-symbols-outlined text-sm" aria-hidden="true">add</span>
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
              onDelete={onTaskDelete ? (t) => onTaskDelete(t.id) : undefined}
            />
          ))}
        </SortableContext>
        
        {dayTasks.length > 3 && (
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            aria-expanded={expanded}
            className="w-full text-left text-xs font-medium text-landing-text-secondary hover:text-landing-text-primary pl-1 py-1 min-h-[24px] rounded-landing-control focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white transition-colors"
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
  onTaskEdit,
  onTaskToggle,
  onTaskDelete,
  onAddTask,
  onTaskReorder,
  onSelectDay,
  sortByPriority = false,
}: MonthViewProps) {
  const [activeTask, setActiveTask] = useState<Task | null>(null)
  const [pendingDeleteTask, setPendingDeleteTask] = useState<{
    id: string
    title: string
    recurrence?: string | null
  } | null>(null)
  const [selectedDateStr, setSelectedDateStr] = useState<string>(() => format(currentDate, 'yyyy-MM-dd'))
  const { registerDragStart, registerDragEnd, registerDragCancel } = useDndFocusRestore(tasks)

  useEffect(() => {
    setSelectedDateStr(format(currentDate, 'yyyy-MM-dd'))
  }, [currentDate])

  const selectedDayTasks = (sortByPriority ? sortTasksByPriority : sortTasks)(
    tasks.filter(t => t.date === selectedDateStr)
  )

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

    if (sortByPriority && resolved.targetDate === currentTask.date) {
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
      {/* Mobile Selected-Day Month View (< md) */}
      <div className="md:hidden flex-1 min-h-0 flex flex-col overflow-hidden">
        <div className="p-2 border-b border-gray-200 dark:border-gray-800 flex-shrink-0">
          <div className="grid grid-cols-7 mb-1">
            {weekDays.map(day => (
              <div
                key={day}
                className="text-center text-[11px] font-medium text-gray-500 dark:text-gray-400 py-1"
              >
                {day.slice(0, 2)}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1" role="grid" aria-label="Select a day">
            {days.map(day => {
              const dStr = format(day, 'yyyy-MM-dd')
              const dayTasks = tasks.filter(t => t.date === dStr)
              const isSelected = dStr === selectedDateStr
              const isInMonth = isSameMonth(day, currentDate)
              const hasHigh = dayTasks.some(t => !t.completed && t.priority === 'high')
              return (
                <button
                  key={dStr}
                  type="button"
                  onClick={() => setSelectedDateStr(dStr)}
                  aria-pressed={isSelected}
                  aria-label={`${format(day, 'MMMM d, yyyy')}, ${dayTasks.length} tasks`}
                  className={`min-h-[44px] flex flex-col items-center justify-center rounded-lg text-xs transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white ${
                    isSelected
                      ? 'bg-black text-white dark:bg-white dark:text-black font-semibold'
                      : isToday(day)
                      ? 'bg-gray-100 dark:bg-gray-900 font-semibold text-black dark:text-white'
                      : isInMonth
                      ? 'text-gray-900 dark:text-gray-100 hover:bg-gray-50 dark:hover:bg-gray-900'
                      : 'text-gray-400 dark:text-gray-600'
                  }`}
                >
                  <span>{format(day, 'd')}</span>
                  {dayTasks.length > 0 && (
                    <span
                      className={`mt-0.5 w-1.5 h-1.5 rounded-full ${
                        hasHigh
                          ? 'bg-red-500'
                          : isSelected
                          ? 'bg-white dark:bg-black'
                          : 'bg-gray-400 dark:bg-gray-500'
                      }`}
                    />
                  )}
                </button>
              )
            })}
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-2" role="region" aria-label={`Tasks for ${selectedDateStr}`}>
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-medium text-gray-900 dark:text-gray-100">
              {selectedDateStr}
            </h3>
            <div className="flex items-center gap-2">
              {onSelectDay && (
                <button
                  type="button"
                  onClick={() => onSelectDay(selectedDateStr)}
                  aria-label={`Open Day view for ${selectedDateStr}`}
                  className="min-h-[36px] px-2.5 py-1.5 text-xs font-medium rounded-lg border border-gray-300 dark:border-gray-700 text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800"
                >
                  Day view
                </button>
              )}
              <button
                type="button"
                onClick={() => onAddTask(selectedDateStr)}
                className="min-h-[36px] px-3 py-1.5 text-xs font-medium rounded-lg bg-black text-white dark:bg-white dark:text-black"
              >
                + Add task
              </button>
            </div>
          </div>
          {selectedDayTasks.length === 0 ? (
            <p className="text-xs text-gray-500 dark:text-gray-400 py-4 text-center">
              No tasks scheduled for this day.
            </p>
          ) : (
            <div className="space-y-2">
              {selectedDayTasks.map(task => (
                <div
                  key={task.id}
                  className="flex items-center gap-2 p-2.5 rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-950"
                >
                  <label className="min-w-[28px] min-h-[28px] inline-flex items-center justify-center shrink-0 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={task.completed}
                      onChange={(e) => onTaskToggle(task.id, e.target.checked)}
                      aria-label={`Toggle ${task.title}`}
                      className="w-4 h-4 rounded border-gray-300 dark:border-gray-700"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => onTaskEdit(task)}
                    className="flex-1 min-w-0 text-left"
                  >
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`text-sm truncate ${
                          task.completed ? 'line-through text-gray-500 dark:text-gray-400' : 'text-gray-900 dark:text-gray-100'
                        }`}
                      >
                        {task.title}
                      </span>
                      {task.priority && (
                        <span
                          aria-label={`Priority: ${task.priority}`}
                          className={`text-[10px] font-bold font-landing-mono px-1 rounded flex-shrink-0 ${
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
                    {((task.recurrence && task.recurrence !== 'none') ||
                      (task.subtasks && task.subtasks.length > 0) ||
                      (task.tags && task.tags.length > 0)) && (
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
                        {task.recurrence && task.recurrence !== 'none' && (
                          <span
                            title={`Repeats ${task.recurrence}`}
                            className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300"
                          >
                            <span className="material-symbols-outlined text-[12px]" aria-hidden="true">loop</span>
                            <span>{task.recurrence === 'biweekly' ? 'Bi-weekly' : task.recurrence.charAt(0).toUpperCase() + task.recurrence.slice(1)}</span>
                          </span>
                        )}
                        {task.subtasks && task.subtasks.length > 0 && (
                          <span className="text-gray-600 dark:text-gray-400 font-medium tabular-nums">
                            {task.subtasks.filter(s => s.completed).length}/{task.subtasks.length}
                          </span>
                        )}
                        {task.tags && task.tags.slice(0, 3).map(tag => (
                          <span
                            key={tag.id}
                            className="px-1.5 py-0.5 rounded font-medium truncate max-w-[110px]"
                            style={{
                              backgroundColor: tag.color,
                              color: getTagContrastColor(tag.color),
                            }}
                          >
                            {tag.name}
                          </span>
                        ))}
                      </div>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingDeleteTask({ id: task.id, title: task.title, recurrence: task.recurrence })}
                    aria-label={`Delete task: ${task.title}`}
                    className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded text-gray-400 hover:text-gray-900 dark:hover:text-gray-100"
                  >
                    <span className="material-symbols-outlined text-base" aria-hidden="true">close</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {pendingDeleteTask && (
        <Suspense fallback={null}>
          <ConfirmDialog
            isOpen={true}
            title={
              pendingDeleteTask.recurrence && pendingDeleteTask.recurrence !== 'none'
                ? 'Delete Recurring Occurrence'
                : 'Delete Task'
            }
            message={
              pendingDeleteTask.recurrence && pendingDeleteTask.recurrence !== 'none'
                ? `Delete only this occurrence of "${pendingDeleteTask.title}"? Future occurrences will no longer be generated from it.`
                : `Are you sure you want to delete "${pendingDeleteTask.title}"? This action cannot be undone.`
            }
            confirmText="Delete"
            onConfirm={() => {
              onTaskDelete(pendingDeleteTask.id)
              setPendingDeleteTask(null)
            }}
            onClose={() => setPendingDeleteTask(null)}
          />
        </Suspense>
      )}

      {/* Desktop/Tablet Calendar Grid (>= md) */}
      <div className="hidden md:block flex-1 min-h-0 overflow-auto p-2 md:p-4">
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
                  onSelectDay={onSelectDay}
                  onTaskDelete={(id) => {
                    const matched = tasks.find(t => t.id === id)
                    setPendingDeleteTask({ id, title: matched?.title || 'Task', recurrence: matched?.recurrence })
                  }}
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
