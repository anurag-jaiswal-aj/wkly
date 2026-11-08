import { format, addDays, subDays, isToday } from 'date-fns'
import { Task } from '@/types'
import { DndContext, DragEndEvent, useSensor, useSensors, PointerSensor, KeyboardSensor, DragOverlay, closestCorners } from '@dnd-kit/core'
import { sortableKeyboardCoordinates, useSortable, SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { useDroppable } from '@dnd-kit/core'
import TaskCard from './TaskCard'
import { useState, useEffect, useRef } from 'react'
import { encodeSlotId, encodeUntimedId, parseReminderHour, resolveDayDropTarget, sortTasks, createDndAnnouncements } from '@/utils/dndUtils'

interface DayViewProps {
  currentDate: Date
  tasks: Task[]
  onDateChange: (date: Date) => void
  onTaskEdit: (task: Task) => void
  onTaskToggle: (id: string, completed: boolean) => void
  onTaskDelete: (id: string) => void
  onAddTask: (date: string, time?: string) => void
  onTaskReorder: (taskId: string, newDate: string, newOrderIndex: number, newTime?: string | null, overTaskId?: string) => void
}

interface DayTimedTaskItemProps {
  task: Task
  onTaskEdit: (task: Task) => void
  onTaskToggle: (id: string, completed: boolean) => void
  onTaskDelete: (id: string) => void
}

function DayTimedTaskItem({ task, onTaskEdit, onTaskToggle, onTaskDelete }: DayTimedTaskItemProps) {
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
      className={`text-xs p-2 rounded bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 hover:shadow-md transition-shadow group/task ${
        isDragging ? 'opacity-50 shadow-lg z-20' : ''
      }`}
    >
      <div className="flex items-start gap-2">
        {/* Dedicated Accessible Drag Handle */}
        <button
          type="button"
          {...attributes}
          {...listeners}
          aria-label={`Drag task: ${task.title}`}
          data-testid="day-timed-drag-handle"
          className="mt-0.5 text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 cursor-grab active:cursor-grabbing p-0.5 -m-0.5 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white flex-shrink-0"
        >
          <span className="material-symbols-outlined text-base leading-none select-none pointer-events-none" aria-hidden="true">
            drag_indicator
          </span>
        </button>

        <label className="w-6 h-6 inline-flex items-center justify-center cursor-pointer flex-shrink-0">
          <input
            type="checkbox"
            checked={task.completed}
            onChange={(e) => {
              e.stopPropagation()
              onTaskToggle(task.id, !task.completed)
            }}
            aria-label={`Toggle ${task.title}`}
            className="w-3.5 h-3.5 rounded cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white"
          />
        </label>
        <button
          onClick={() => onTaskEdit(task)}
          className="flex-1 min-w-0 text-left outline-none rounded py-0.5 focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white cursor-pointer"
          aria-label={`Edit task: ${task.title}`}
        >
          <div className="flex items-center gap-2">
            <span className={`flex-1 min-w-0 truncate ${task.completed ? 'line-through text-gray-500' : 'font-medium'}`}>
              {task.title}
            </span>
            {task.priority === 'high' && <span className="text-red-500 text-xs flex-shrink-0" aria-hidden="true">●</span>}
            {task.priority === 'medium' && <span className="text-yellow-500 text-xs flex-shrink-0" aria-hidden="true">●</span>}
          </div>
          {task.description && (
            <p className="text-xs text-gray-500 mt-1 line-clamp-1">{task.description}</p>
          )}
        </button>
        <button
          onClick={(e) => {
            e.stopPropagation()
            onTaskDelete(task.id)
          }}
          className="opacity-0 group-hover/task:opacity-100 focus-visible:opacity-100 text-gray-400 hover:text-gray-900 dark:hover:text-gray-100 p-0.5 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white flex-shrink-0"
          aria-label={`Delete task: ${task.title}`}
          title="Delete task"
        >
          <span className="material-symbols-outlined text-base">close</span>
        </button>
      </div>
    </div>
  )
}

interface TimeSlotProps {
  hour: number
  date: Date
  tasks: Task[]
  onTaskEdit: (task: Task) => void
  onTaskToggle: (id: string, completed: boolean) => void
  onTaskDelete: (id: string) => void
  onAddTask: (date: string, time: string) => void
}

function TimeSlot({ hour, date, tasks, onTaskEdit, onTaskToggle, onTaskDelete, onAddTask }: TimeSlotProps) {
  const timeStr = `${hour.toString().padStart(2, '0')}:00`
  const dateStr = format(date, 'yyyy-MM-dd')
  const slotId = encodeSlotId(dateStr, timeStr)
  
  const { setNodeRef, isOver } = useDroppable({
    id: slotId,
  })

  // Filter tasks for this hour
  const hourTasks = sortTasks(tasks.filter(task => {
    return parseReminderHour(task.reminder_time) === hour
  }))

  return (
    <div
      ref={setNodeRef}
      className={`
        border-b border-gray-200 dark:border-gray-800 min-h-[80px] p-2
        ${isOver ? 'bg-blue-50 dark:bg-blue-950' : 'hover:bg-gray-50 dark:hover:bg-gray-950'}
        transition-colors group
      `}
    >
      <div className="flex gap-2">
        <div className="w-16 flex-shrink-0 text-xs text-gray-500 pt-1">
          {format(new Date().setHours(hour, 0, 0, 0), 'h:mm a')}
        </div>
        <div className="flex-1 space-y-1">
          <SortableContext items={hourTasks.map(t => t.id)} strategy={verticalListSortingStrategy}>
            {hourTasks.map(task => (
              <DayTimedTaskItem
                key={task.id}
                task={task}
                onTaskEdit={onTaskEdit}
                onTaskToggle={onTaskToggle}
                onTaskDelete={onTaskDelete}
              />
            ))}
          </SortableContext>
          <button
            onClick={() => onAddTask(dateStr, timeStr)}
            className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100 w-full text-left text-xs text-gray-600 dark:text-gray-400 hover:text-black dark:hover:text-white transition-all p-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white rounded"
          >
            + Add task
          </button>
        </div>
      </div>
    </div>
  )
}

export default function DayView({
  currentDate,
  tasks,
  onDateChange,
  onTaskEdit,
  onTaskToggle,
  onTaskDelete,
  onAddTask,
  onTaskReorder
}: DayViewProps) {
  const [activeTask, setActiveTask] = useState<Task | null>(null)
  const [currentTime, setCurrentTime] = useState(new Date())
  const scrollContainerRef = useRef<HTMLDivElement>(null)
  const pendingTransitionTaskIdRef = useRef<string | null>(null)
  const prevTasksRef = useRef<Task[]>(tasks)

  // Focus restoration across DayView component transitions (timed <-> untimed)
  useEffect(() => {
    if (pendingTransitionTaskIdRef.current) {
      const targetTaskId = pendingTransitionTaskIdRef.current
      pendingTransitionTaskIdRef.current = null

      const prevTask = prevTasksRef.current.find(t => t.id === targetTaskId)
      const currentTask = tasks.find(t => t.id === targetTaskId)

      const wasTimed = Boolean(prevTask?.reminder_time)
      const isNowTimed = Boolean(currentTask?.reminder_time)

      if (currentTask && wasTimed !== isNowTimed) {
        const targetTestId = isNowTimed ? 'day-timed-drag-handle' : 'drag-handle'
        const escapedTitle = currentTask.title.replace(/["\\]/g, '\\$&')
        const specificSelector = `button[data-testid="${targetTestId}"][aria-label="Drag task: ${escapedTitle}"]`
        const generalSelector = `button[aria-label="Drag task: ${escapedTitle}"]`

        let dragHandle: HTMLButtonElement | null = null
        try {
          dragHandle = document.querySelector<HTMLButtonElement>(specificSelector) ||
                       document.querySelector<HTMLButtonElement>(generalSelector)
        } catch {
          // Fallback if selector parsing fails on unexpected characters
        }

        if (!dragHandle) {
          const buttons = document.querySelectorAll<HTMLButtonElement>('button[aria-label]')
          for (let i = 0; i < buttons.length; i++) {
            if (buttons[i].getAttribute('aria-label') === `Drag task: ${currentTask.title}`) {
              dragHandle = buttons[i]
              break
            }
          }
        }

        if (dragHandle) {
          dragHandle.focus()
        }
      }
    }
    prevTasksRef.current = tasks
  }, [tasks])

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 8,
      },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  )

  // Update current time every minute
  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentTime(new Date())
    }, 60000)
    return () => clearInterval(timer)
  }, [])

  // Scroll to current hour on mount
  useEffect(() => {
    if (scrollContainerRef.current && isToday(currentDate)) {
      const currentHour = new Date().getHours()
      const scrollPosition = currentHour * 80 - 200 // 80px per hour, offset by 200px
      scrollContainerRef.current.scrollTop = Math.max(0, scrollPosition)
    }
  }, [currentDate])

  const dateStr = format(currentDate, 'yyyy-MM-dd')
  const dayTasks = tasks.filter(t => t.date === dateStr)

  // Separate timed and untimed tasks
  const timedTasks = dayTasks.filter(t => t.reminder_time)
  const untimedTasks = sortTasks(dayTasks.filter(t => !t.reminder_time))

  const hours = Array.from({ length: 24 }, (_, i) => i)

  // Droppable for untimed area
  const { setNodeRef: setUntimedNodeRef } = useDroppable({ id: encodeUntimedId(dateStr) })

  const goToPreviousDay = () => {
    onDateChange(subDays(currentDate, 1))
  }

  const goToNextDay = () => {
    onDateChange(addDays(currentDate, 1))
  }

  const goToToday = () => {
    onDateChange(new Date())
  }

  const handleDragStart = (event: DragEndEvent) => {
    const task = tasks.find(t => t.id === event.active.id)
    setActiveTask(task || null)
  }

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event
    setActiveTask(null)

    if (!over || active.id === over.id) return

    const taskId = active.id as string
    const overId = over.id as string

    const resolved = resolveDayDropTarget(taskId, overId, tasks, dateStr)
    if (!resolved) return

    const currentTask = tasks.find(t => t.id === taskId)
    if (!currentTask) return

    // Self-drop is a no-op: same date, same time, same position
    if (resolved.isSelfDrop) return

    const currentHour = parseReminderHour(currentTask.reminder_time)
    const targetHour = resolved.targetTime ? parseInt(resolved.targetTime.split(':')[0], 10) : null
    if (
      currentTask.date === resolved.targetDate &&
      currentHour === targetHour &&
      currentTask.order_index === resolved.targetOrderIndex &&
      (!resolved.overTaskId || resolved.overTaskId === taskId)
    ) {
      return
    }

    const wasTimed = Boolean(currentTask.reminder_time)
    const isNowTimed = Boolean(resolved.targetTime)
    if (wasTimed !== isNowTimed) {
      pendingTransitionTaskIdRef.current = taskId
    }

    onTaskReorder(taskId, resolved.targetDate, resolved.targetOrderIndex, resolved.targetTime, resolved.overTaskId)
  }

  const handleDragCancel = () => {
    setActiveTask(null)
  }

  const getCurrentTimePosition = () => {
    if (!isToday(currentDate)) return null
    const hours = currentTime.getHours()
    const minutes = currentTime.getMinutes()
    const position = (hours * 80) + (minutes / 60 * 80)
    return position
  }

  const timeIndicatorPosition = getCurrentTimePosition()

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="border-b border-gray-200 dark:border-gray-800 p-3 md:p-4 flex flex-col sm:flex-row items-center justify-between gap-3 flex-shrink-0">
        <div className="flex items-center gap-2 md:gap-4">
          <button
            onClick={goToPreviousDay}
            className="text-gray-500 hover:text-black dark:hover:text-white p-1"
            aria-label="Previous day"
          >
            <span className="material-symbols-outlined text-xl md:text-2xl">chevron_left</span>
          </button>
          <h2 className="text-base md:text-lg font-light whitespace-nowrap min-w-[200px] text-center">
            {format(currentDate, 'EEEE, MMMM d, yyyy')}
          </h2>
          <button
            onClick={goToNextDay}
            className="text-gray-500 hover:text-black dark:hover:text-white p-1"
            aria-label="Next day"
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

      {/* Day Content */}
      <div className="flex-1 min-h-0 overflow-hidden">
        <DndContext
          sensors={sensors}
          collisionDetection={closestCorners}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
          onDragCancel={handleDragCancel}
          accessibility={{ announcements: createDndAnnouncements(tasks) }}
        >
          <div className="h-full flex flex-col lg:flex-row">
            {/* Hourly Schedule */}
            <div className="flex-1 overflow-auto relative" ref={scrollContainerRef}>
              {/* Current time indicator */}
              {timeIndicatorPosition !== null && (
                <div
                  className="absolute left-0 right-0 z-10 pointer-events-none"
                  style={{ top: `${timeIndicatorPosition}px` }}
                >
                  <div className="flex items-center">
                    <div className="w-16 flex-shrink-0 pr-2 text-right">
                      <span className="text-xs font-medium text-red-500">
                        {format(currentTime, 'h:mm a')}
                      </span>
                    </div>
                    <div className="h-0.5 bg-red-500 flex-1"></div>
                  </div>
                </div>
              )}

              <div className="min-h-full">
                {hours.map(hour => (
                  <TimeSlot
                    key={hour}
                    hour={hour}
                    date={currentDate}
                    tasks={timedTasks}
                    onTaskEdit={onTaskEdit}
                    onTaskToggle={onTaskToggle}
                    onTaskDelete={onTaskDelete}
                    onAddTask={onAddTask}
                  />
                ))}
              </div>
            </div>

            {/* Untimed Tasks Sidebar */}
            <div className="w-full lg:w-80 border-t lg:border-t-0 lg:border-l border-gray-200 dark:border-gray-800 p-4 overflow-y-auto bg-gray-50 dark:bg-gray-950 flex flex-col">
              <h3 className="text-sm font-medium text-gray-600 dark:text-gray-400 mb-3">
                Untimed Tasks
              </h3>
              <div ref={setUntimedNodeRef} className="space-y-2 flex-1 min-h-[100px]">
                {untimedTasks.length === 0 ? (
                  <p className="text-xs text-gray-400 dark:text-gray-600 italic py-4 text-center">
                    No untimed tasks
                  </p>
                ) : (
                  <SortableContext items={untimedTasks.map(t => t.id)} strategy={verticalListSortingStrategy}>
                    {untimedTasks.map(task => (
                      <TaskCard
                        key={task.id}
                        task={task}
                        onEdit={onTaskEdit}
                        onToggle={onTaskToggle}
                        onDelete={onTaskDelete}
                        showDate={false}
                      />
                    ))}
                  </SortableContext>
                )}
              </div>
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
