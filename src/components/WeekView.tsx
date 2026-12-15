import { useEffect, useRef, useState } from 'react'
import { Task } from '@/types'
import DayColumn from './DayColumn'
import {
  addDays,
  startOfWeek,
  format,
} from 'date-fns'
import {
  DndContext,
  DragStartEvent,
  DragEndEvent,
  DragCancelEvent,
  DragOverlay,
  PointerSensor,
  TouchSensor,
  KeyboardSensor,
  closestCorners,
  useSensor,
  useSensors,
} from '@dnd-kit/core'
import { sortableKeyboardCoordinates } from '@dnd-kit/sortable'
import TaskCard from './TaskCard'
import { createDndAnnouncements, resolveWeekDropTarget, sortTasks, isReorderNoop } from '@/utils/dndUtils'
import { sortTasksByPriority } from '@/utils/priorityUtils'
import { useDndFocusRestore } from '@/hooks/useDndFocusRestore'

interface WeekViewProps {
  weekStart: Date
  tasks: Task[]
  onTaskEdit: (task: Task) => void
  onTaskToggle: (id: string, completed: boolean) => void
  onTaskDelete: (id: string) => void
  onToggleSubtask?: (taskId: string, subtaskId: string) => void | Promise<void>
  onTaskReorder: (taskId: string, newDate: string, newOrderIndex: number, newTime?: string | null, overTaskId?: string) => void
  onAddTask: (date: string) => void
  onWeekChange: (date: Date) => void
  isSearching?: boolean
  sortByPriority?: boolean
}

export default function WeekView({
  weekStart,
  tasks,
  onTaskEdit,
  onTaskToggle,
  onTaskDelete,
  onToggleSubtask,
  onTaskReorder,
  onAddTask,
  isSearching,
  sortByPriority = false,
}: WeekViewProps) {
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

  const days = Array.from({ length: 7 }, (_, i) => {
    return addDays(startOfWeek(weekStart, { weekStartsOn: 1 }), i)
  })

  const getTasksForDate = (date: Date) => {
    const dateStr = format(date, 'yyyy-MM-dd')
    const dayTasks = tasks.filter((task) => task.date === dateStr)
    return sortByPriority ? sortTasksByPriority(dayTasks) : sortTasks(dayTasks)
  }

  const weekGridRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const container = weekGridRef.current
    if (!container || container.scrollWidth <= container.clientWidth) return
    const todayColumn = container.querySelector<HTMLElement>('[data-today="true"]')
    if (todayColumn) {
      todayColumn.scrollIntoView({ behavior: 'auto', inline: 'start', block: 'nearest' })
    }
  }, [weekStart])

  const handleDragStart = (event: DragStartEvent) => {
    registerDragStart(event)
    const task = tasks.find((t) => t.id === event.active.id)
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

    const dropTarget = resolveWeekDropTarget(taskId, overId, tasks)
    if (!dropTarget) {
      registerDragEnd(event, true)
      return
    }

    const currentTask = tasks.find(t => t.id === taskId)
    if (sortByPriority && currentTask && dropTarget.targetDate === currentTask.date) {
      registerDragEnd(event, true)
      return
    }

    const targetOverId = dropTarget.overTaskId || (dropTarget.targetOrderIndex >= 0 ? dropTarget.overTaskId : dropTarget.targetDate) || dropTarget.targetDate
    if (isReorderNoop(tasks, taskId, targetOverId, dropTarget.targetDate, dropTarget.targetTime)) {
      registerDragEnd(event, true)
      return
    }

    registerDragEnd(event)
    onTaskReorder(taskId, dropTarget.targetDate, dropTarget.targetOrderIndex, dropTarget.targetTime, dropTarget.overTaskId)
  }

  const handleDragCancel = (event: DragCancelEvent) => {
    registerDragCancel(event, activeTask?.id)
    setActiveTask(null)
  }

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Week Grid */}
      <div className="flex-1 min-h-0 overflow-hidden">
        <DndContext
          sensors={sensors}
          collisionDetection={closestCorners}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
          onDragCancel={handleDragCancel}
          accessibility={{ announcements: createDndAnnouncements(tasks) }}
        >
          <div
            ref={weekGridRef}
            role="region"
            aria-label="Weekly schedule"
            className="h-full xl:grid xl:grid-cols-7 xl:divide-x xl:divide-gray-200 dark:xl:divide-gray-800 flex overflow-x-auto snap-x snap-mandatory scroll-smooth"
          >
            {days.map((day) => (
              <DayColumn
                key={day.toISOString()}
                date={day}
                tasks={getTasksForDate(day)}
                onTaskEdit={onTaskEdit}
                onTaskToggle={onTaskToggle}
                onTaskDelete={onTaskDelete}
                onToggleSubtask={onToggleSubtask}
                onAddTask={onAddTask}
                showDatesOnTasks={isSearching}
              />
            ))}
          </div>

          <DragOverlay>
            {activeTask ? (
              <div className="w-64">
                <TaskCard
                  task={activeTask}
                  onEdit={() => {}}
                  onToggle={() => {}}
                  onDelete={() => {}}
                />
              </div>
            ) : null}
          </DragOverlay>
        </DndContext>
      </div>
    </div>
  )
}
