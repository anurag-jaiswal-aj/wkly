import { format, isToday } from 'date-fns'
import { lazy, Suspense } from 'react'
const ConfirmDialog = lazy(() => import('./ConfirmDialog'))
import { Task } from '@/types'
import { getTagContrastColor } from '@/utils/tagUtils'
import { DndContext, DragStartEvent, DragEndEvent, DragCancelEvent, useSensor, useSensors, PointerSensor, TouchSensor, KeyboardSensor, DragOverlay, closestCorners } from '@dnd-kit/core'
import { sortableKeyboardCoordinates, useSortable, SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { useDroppable } from '@dnd-kit/core'
import TaskCard from './TaskCard'
import type { TaskCardContext } from './DayColumn'
import { Checkbox } from './ui'
import { useState, useEffect, useRef } from 'react'
import { formatReminderLocalHHMM } from '@/utils/reminderUtils'
import { encodeSlotId, encodeUntimedId, parseReminderHour, resolveDayDropTarget, sortTasks, createDndAnnouncements, isReorderNoop } from '@/utils/dndUtils'
import { sortTasksByPriority } from '@/utils/priorityUtils'
import { useDndFocusRestore } from '@/hooks/useDndFocusRestore'
import { WorkPreferences, getDayScheduleForDate } from '@/utils/workPreferences'
import { formatMinutesOfDay, type TimeBlock } from '@/utils/timeBlocks'

interface DayViewProps {
  currentDate: Date
  tasks: Task[]
  onDateChange: (date: Date) => void
  onTaskEdit: (task: Task) => void
  onTaskToggle: (id: string, completed: boolean) => void
  onTaskDelete: (id: string) => void
  onToggleSubtask?: (taskId: string, subtaskId: string) => void | Promise<void>
  onAddTask: (date: string, time?: string) => void
  onTaskReorder: (taskId: string, newDate: string, newOrderIndex: number, newTime?: string | null, overTaskId?: string) => void
  onFocusTask?: (taskId: string) => void
  sortByPriority?: boolean
  workPreferences?: WorkPreferences
  timeBlocks?: TimeBlock[]
  knownTasks?: Task[]
  onDeleteTimeBlock?: (blockId: string) => void
  getTaskContext?: (taskId: string) => TaskCardContext | undefined
}

interface DayTimedTaskItemProps {
  task: Task
  onTaskEdit: (task: Task) => void
  onTaskToggle: (id: string, completed: boolean) => void
  onTaskDelete: (id: string) => void
  onToggleSubtask?: (taskId: string, subtaskId: string) => void | Promise<void>
  onFocusTask?: (taskId: string) => void
}

function DayTimedTaskItem({ task, onTaskEdit, onTaskToggle, onTaskDelete, onToggleSubtask, onFocusTask }: DayTimedTaskItemProps) {
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false)
  const [subtasksExpanded, setSubtasksExpanded] = useState(false)
  const [togglingSubtaskId, setTogglingSubtaskId] = useState<string | null>(null)
  const subtasks = task.subtasks || []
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
          data-task-id={task.id}
          className="touch-none mt-0.5 text-landing-text-muted hover:text-landing-text-primary cursor-grab active:cursor-grabbing p-1.5 -m-1 min-w-[28px] min-h-[28px] inline-flex items-center justify-center rounded-landing-control focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white flex-shrink-0"
        >
          <span className="material-symbols-outlined text-base leading-none select-none pointer-events-none" aria-hidden="true">
            drag_indicator
          </span>
        </button>

        <div className="w-6 h-6 inline-flex items-center justify-center flex-shrink-0">
          <Checkbox
            size="sm"
            checked={task.completed}
            stopPropagation
            onCheckedChange={(next) => onTaskToggle(task.id, next)}
            aria-label={`Toggle ${task.title}`}
          />
        </div>
        <button
          onClick={() => onTaskEdit(task)}
          className="flex-1 min-w-0 text-left outline-none rounded py-0.5 focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white cursor-pointer"
          aria-label={`Edit task: ${task.title}`}
        >
          <div className="flex items-center gap-2">
            <span className={`flex-1 min-w-0 truncate ${task.completed ? 'line-through text-gray-500' : 'font-medium'}`}>
              {task.title}
            </span>
            {task.priority && (
              <span
                aria-label={`Priority: ${task.priority}`}
                className={`text-[10px] font-bold px-1 py-0.5 rounded flex-shrink-0 ${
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
          {task.description && (
            <p className="text-xs text-gray-500 mt-1 line-clamp-1">{task.description}</p>
          )}
          {((task.recurrence && task.recurrence !== 'none') ||
            (task.subtasks && task.subtasks.length > 0) ||
            (task.tags && task.tags.length > 0)) && (
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px]">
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
                <span
                  aria-label={`${task.subtasks.filter(s => s.completed).length} of ${task.subtasks.length} subtasks completed`}
                  className="text-gray-600 dark:text-gray-400 font-medium tabular-nums"
                >
                  {task.subtasks.filter(s => s.completed).length}/{task.subtasks.length}
                </span>
              )}
              {task.tags && task.tags.slice(0, 3).map(tag => (
                <span
                  key={tag.id}
                  className="px-1.5 py-0.5 rounded font-medium truncate max-w-[100px]"
                  style={{
                    backgroundColor: tag.color,
                    color: getTagContrastColor(tag.color),
                  }}
                >
                  {tag.name}
                </span>
              ))}
              {task.tags && task.tags.length > 3 && (
                <span className="text-gray-500 dark:text-gray-400 font-medium">
                  +{task.tags.length - 3}
                </span>
              )}
            </div>
          )}
        </button>
        {subtasks.length > 0 && onToggleSubtask && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              setSubtasksExpanded((prev) => !prev)
            }}
            className="text-landing-text-muted hover:text-landing-text-primary p-1.5 min-w-[32px] min-h-[32px] sm:min-w-0 sm:min-h-0 sm:p-1 inline-flex items-center justify-center rounded-landing-control focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white flex-shrink-0"
            aria-expanded={subtasksExpanded}
            aria-label={subtasksExpanded ? `Collapse subtasks for ${task.title}` : `Expand subtasks for ${task.title}`}
            title={subtasksExpanded ? 'Hide subtasks' : 'Show subtasks'}
          >
            <span className="material-symbols-outlined text-base" aria-hidden="true">
              {subtasksExpanded ? 'expand_less' : 'expand_more'}
            </span>
          </button>
        )}
        {onFocusTask && !task.completed && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              onFocusTask(task.id)
            }}
            className="opacity-60 sm:opacity-0 sm:group-hover/task:opacity-100 focus-visible:opacity-100 text-landing-text-muted hover:text-landing-text-primary p-1.5 min-w-[32px] min-h-[32px] sm:min-w-0 sm:min-h-0 sm:p-1 inline-flex items-center justify-center rounded-landing-control focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white flex-shrink-0"
            aria-label={`Focus on task: ${task.title}`}
            title="Start focus session"
          >
            <span className="material-symbols-outlined text-base" aria-hidden="true">timer</span>
          </button>
        )}
        <button
          onClick={(e) => {
            e.stopPropagation()
            setShowDeleteConfirm(true)
          }}
          className="opacity-60 sm:opacity-0 sm:group-hover/task:opacity-100 focus-visible:opacity-100 text-landing-text-muted hover:text-landing-text-primary p-1.5 min-w-[32px] min-h-[32px] sm:min-w-0 sm:min-h-0 sm:p-1 inline-flex items-center justify-center rounded-landing-control focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white flex-shrink-0"
          aria-label={`Delete task: ${task.title}`}
          title="Delete task"
        >
          <span className="material-symbols-outlined text-base" aria-hidden="true">close</span>
        </button>
      </div>
      {subtasksExpanded && subtasks.length > 0 && onToggleSubtask && (
        <ul
          className="mt-1.5 pt-1.5 border-t border-gray-100 dark:border-gray-800 space-y-0.5 pl-6"
          aria-label={`Subtasks for ${task.title}`}
        >
          {subtasks.map((sub) => {
            const isToggling = togglingSubtaskId === sub.id
            return (
              <li key={sub.id}>
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={sub.completed}
                  aria-label={`${sub.completed ? 'Reopen' : 'Complete'} subtask: ${sub.title}`}
                  disabled={isToggling}
                  onClick={async (e) => {
                    e.stopPropagation()
                    if (isToggling) return
                    setTogglingSubtaskId(sub.id)
                    try {
                      await onToggleSubtask(task.id, sub.id)
                    } finally {
                      setTogglingSubtaskId(null)
                    }
                  }}
                  className="w-full flex items-center gap-1.5 text-left text-[11px] py-1.5 sm:py-0.5 px-1.5 min-h-[32px] sm:min-h-0 rounded-landing-control hover:bg-landing-inset transition-colors disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white"
                >
                  <span
                    className={`w-3.5 h-3.5 rounded-sm border flex items-center justify-center flex-shrink-0 ${
                      sub.completed
                        ? 'bg-black dark:bg-white border-black dark:border-white text-white dark:text-black'
                        : 'border-gray-300 dark:border-gray-600'
                    }`}
                    aria-hidden="true"
                  >
                    {sub.completed && (
                      <svg className="w-2.5 h-2.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                      </svg>
                    )}
                  </span>
                  <span className={`truncate ${sub.completed ? 'line-through text-gray-400 dark:text-gray-500' : 'text-gray-700 dark:text-gray-300'}`}>
                    {sub.title}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
      <Suspense fallback={null}>
        <ConfirmDialog
          isOpen={showDeleteConfirm}
          onClose={() => setShowDeleteConfirm(false)}
          onConfirm={() => {
            setShowDeleteConfirm(false)
            onTaskDelete(task.id)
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
  onToggleSubtask?: (taskId: string, subtaskId: string) => void | Promise<void>
  onFocusTask?: (taskId: string) => void
  onAddTask: (date: string, time: string) => void
  sortByPriority?: boolean
  currentTime?: Date | null
  timeBlocks?: TimeBlock[]
  taskById?: Map<string, Task>
  onDeleteTimeBlock?: (blockId: string) => void
}

function TimeSlot({ hour, date, tasks, onTaskEdit, onTaskToggle, onTaskDelete, onToggleSubtask, onFocusTask, onAddTask, sortByPriority = false, currentTime = null, timeBlocks = [], taskById, onDeleteTimeBlock }: TimeSlotProps) {
  const timeStr = `${hour.toString().padStart(2, '0')}:00`
  const dateStr = format(date, 'yyyy-MM-dd')
  const slotId = encodeSlotId(dateStr, timeStr)
  
  const { setNodeRef, isOver } = useDroppable({
    id: slotId,
  })

  // Filter tasks for this hour
  const rawHourTasks = tasks.filter(task => parseReminderHour(task.reminder_time) === hour)
  const hourTasks = sortByPriority ? sortTasksByPriority(rawHourTasks) : sortTasks(rawHourTasks)
  const slotBlocks = timeBlocks.filter((b) => Math.floor(b.startMinutes / 60) === hour)

  return (
    <div
      ref={setNodeRef}
      data-hour={hour}
      className={`
        relative border-b border-gray-100 dark:border-gray-800/60 min-h-[80px] p-2
        ${isOver ? 'bg-gray-100 dark:bg-gray-800/70' : 'hover:bg-gray-50/60 dark:hover:bg-gray-950'}
        transition-colors group
      `}
    >
      {currentTime && (
        <div
          aria-hidden="true"
          className={`absolute left-2 right-2 z-10 pointer-events-none ${
            hour === 0 && currentTime.getMinutes() < 5 ? '' : '-translate-y-1/2'
          }`}
          style={{ top: `${(currentTime.getMinutes() / 60) * 100}%` }}
        >
          <div className="flex items-center">
            <div className="w-16 sm:w-20 flex-shrink-0 pr-1 text-right">
              <span className="text-[11px] font-medium text-red-600 dark:text-red-400 bg-landing-card px-1 rounded whitespace-nowrap tabular-nums">
                {format(currentTime, 'h:mm a')}
              </span>
            </div>
            <div className="h-0.5 bg-red-500 flex-1" />
          </div>
        </div>
      )}
      <div className="flex gap-3">
        <div className="w-16 sm:w-20 flex-shrink-0 pr-2 text-right tabular-nums text-[11px] font-medium text-gray-400 dark:text-gray-500 pt-1 border-r border-gray-100 dark:border-gray-800/60">
          {format(new Date().setHours(hour, 0, 0, 0), 'h:mm a')}
        </div>
        <div className="flex-1 min-w-0 space-y-1">
          {slotBlocks.map((block) => {
            const linked = taskById?.get(block.taskId)
            return (
              <div
                key={block.id}
                data-testid={`dayview-timeblock-${block.id}`}
                className="group/block flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md border border-landing-border bg-landing-inset text-xs"
              >
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  {linked && (
                    <Checkbox
                      checked={linked.completed}
                      onCheckedChange={(checked) => onTaskToggle(linked.id, Boolean(checked))}
                      aria-label={`Mark "${linked.title}" as ${linked.completed ? 'incomplete' : 'complete'}`}
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => linked && onTaskEdit(linked)}
                    className={`text-left truncate font-medium ${
                      linked?.completed ? 'line-through text-landing-text-muted' : 'text-landing-text-primary'
                    }`}
                  >
                    {linked?.title ?? 'Scheduled block'}
                  </button>
                  <span className="text-[11px] font-landing-mono text-landing-text-tertiary shrink-0 tabular-nums">
                    {formatMinutesOfDay(block.startMinutes)}–{formatMinutesOfDay(block.startMinutes + block.durationMinutes)} ({block.durationMinutes}m)
                  </span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {linked && onFocusTask && !linked.completed && (
                    <button
                      type="button"
                      onClick={() => onFocusTask(linked.id)}
                      className="text-landing-text-muted hover:text-landing-text-primary p-1 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white"
                      aria-label={`Focus on task: ${linked.title}`}
                      title="Start focus session"
                    >
                      <span className="material-symbols-outlined text-base" aria-hidden="true">timer</span>
                    </button>
                  )}
                  {onDeleteTimeBlock && (
                    <button
                      type="button"
                      onClick={() => onDeleteTimeBlock(block.id)}
                      className="text-landing-text-muted hover:text-landing-text-primary p-1 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white"
                      aria-label="Remove scheduled block"
                      title="Remove scheduled block"
                    >
                      <span className="material-symbols-outlined text-base" aria-hidden="true">close</span>
                    </button>
                  )}
                </div>
              </div>
            )
          })}
          <SortableContext items={hourTasks.map(t => t.id)} strategy={verticalListSortingStrategy}>
            {hourTasks.map(task => (
              <DayTimedTaskItem
                key={task.id}
                task={task}
                onTaskEdit={onTaskEdit}
                onTaskToggle={onTaskToggle}
                onTaskDelete={onTaskDelete}
                onToggleSubtask={onToggleSubtask}
                onFocusTask={onFocusTask}
              />
            ))}
          </SortableContext>
          <button
            onClick={() => onAddTask(dateStr, timeStr)}
            aria-label={`Add task at ${timeStr}`}
            className="opacity-60 sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100 w-full text-left text-xs text-gray-600 dark:text-gray-400 hover:text-black dark:hover:text-white transition-all p-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white rounded"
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
  onTaskEdit,
  onTaskToggle,
  onTaskDelete,
  onToggleSubtask,
  onAddTask,
  onTaskReorder,
  onFocusTask,
  sortByPriority = false,
  workPreferences,
  timeBlocks = [],
  knownTasks,
  onDeleteTimeBlock,
  getTaskContext,
}: DayViewProps) {
  const [activeTask, setActiveTask] = useState<Task | null>(null)
  const [currentTime, setCurrentTime] = useState(new Date())
  const scrollContainerRef = useRef<HTMLDivElement>(null)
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

  // Update current time every minute
  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentTime(new Date())
    }, 60000)
    return () => clearInterval(timer)
  }, [])

  const hasInitializedScrollRef = useRef(false)

  // Initialize scroll position near configured working-hour start once on mount
  useEffect(() => {
    if (hasInitializedScrollRef.current || !scrollContainerRef.current) return
    hasInitializedScrollRef.current = true
    const dateKey = format(currentDate, 'yyyy-MM-dd')
    const daySchedule = workPreferences ? getDayScheduleForDate(workPreferences, dateKey) : null
    const startMinutes = daySchedule?.startMinutes ?? 9 * 60
    const targetHour = Math.max(0, Math.min(23, Math.floor(startMinutes / 60)))
    const slotEl = scrollContainerRef.current.querySelector<HTMLElement>(`[data-hour="${targetHour}"]`)
    const scrollPosition = slotEl ? slotEl.offsetTop - 40 : targetHour * 80 - 40
    scrollContainerRef.current.scrollTop = Math.max(0, scrollPosition)
  }, [currentDate, workPreferences])

  const dateStr = format(currentDate, 'yyyy-MM-dd')
  const blocksForDate = timeBlocks
    .filter((b) => b.date === dateStr)
    .sort((a, b) => a.startMinutes - b.startMinutes)
  const blockedTaskIdsOnDate = new Set(blocksForDate.map((b) => b.taskId))
  const taskById = new Map((knownTasks ?? tasks).map((t) => [t.id, t]))

  const dayTasks = tasks.filter(t => t.date === dateStr)

  // Separate reminder-only timed tasks and untimed tasks (excluding tasks already represented by a TimeBlock)
  const timedTasks = dayTasks.filter(t => t.reminder_time && !blockedTaskIdsOnDate.has(t.id))
  const rawUntimed = dayTasks.filter(t => !t.reminder_time && !blockedTaskIdsOnDate.has(t.id))
  const untimedTasks = sortByPriority ? sortTasksByPriority(rawUntimed) : sortTasks(rawUntimed)

  const hours = Array.from({ length: 24 }, (_, i) => i)

  // Droppable for untimed area
  const { setNodeRef: setUntimedNodeRef } = useDroppable({ id: encodeUntimedId(dateStr) })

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

    const resolved = resolveDayDropTarget(taskId, overId, tasks, dateStr)
    if (!resolved) {
      registerDragEnd(event, true)
      return
    }

    const currentTask = tasks.find(t => t.id === taskId)
    if (!currentTask) {
      registerDragEnd(event, true)
      return
    }

    // Self-drop is a no-op: same date, same time, same position
    if (resolved.isSelfDrop) {
      registerDragEnd(event, true)
      return
    }

    // When sorted by priority, intra-day/intra-slot manual reordering is overridden by priority order
    const currentTaskTime = formatReminderLocalHHMM(currentTask.reminder_time)
    if (sortByPriority && resolved.targetDate === currentTask.date && resolved.targetTime === currentTaskTime) {
      registerDragEnd(event, true)
      return
    }

    const targetOverId = resolved.overTaskId || (resolved.targetOrderIndex >= 0 ? resolved.overTaskId : resolved.targetDate) || resolved.targetDate
    if (isReorderNoop(tasks, taskId, targetOverId, resolved.targetDate, resolved.targetTime)) {
      registerDragEnd(event, true)
      return
    }

    registerDragEnd(event)
    onTaskReorder(taskId, resolved.targetDate, resolved.targetOrderIndex, resolved.targetTime, resolved.overTaskId)
  }

  const handleDragCancel = (event: DragCancelEvent) => {
    registerDragCancel(event, activeTask?.id)
    setActiveTask(null)
  }

  return (
    <div className="flex flex-col h-full">
      {/* Day Content */}
      <div role="region" aria-label="Daily schedule" className="flex-1 min-h-0 overflow-hidden">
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
                    onToggleSubtask={onToggleSubtask}
                    onFocusTask={onFocusTask}
                    onAddTask={onAddTask}
                    sortByPriority={sortByPriority}
                    currentTime={isToday(currentDate) && hour === currentTime.getHours() ? currentTime : null}
                    timeBlocks={blocksForDate}
                    taskById={taskById}
                    onDeleteTimeBlock={onDeleteTimeBlock}
                  />
                ))}
              </div>
            </div>

            {/* Untimed Tasks Sidebar */}
            <div className="w-full lg:w-80 max-h-[38vh] lg:max-h-none border-t lg:border-t-0 lg:border-l border-gray-200 dark:border-gray-800 p-4 overflow-y-auto bg-gray-50/70 dark:bg-gray-950 flex flex-col">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-xs uppercase tracking-wider font-semibold text-gray-500 dark:text-gray-400">
                  Untimed Tasks
                </h3>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-medium text-gray-400 dark:text-gray-500">
                    {untimedTasks.length}
                  </span>
                  <button
                    type="button"
                    onClick={() => onAddTask(format(currentDate, 'yyyy-MM-dd'))}
                    className="text-xs font-medium px-2.5 py-1.5 sm:py-0.5 min-h-[32px] sm:min-h-0 rounded-landing-control border border-landing-border-default text-landing-text-primary hover:bg-landing-inset transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white"
                    aria-label="Add untimed task"
                  >
                    + Add
                  </button>
                </div>
              </div>
              <div ref={setUntimedNodeRef} className="space-y-2 flex-1 min-h-[100px]">
                {untimedTasks.length === 0 ? (
                  <p className="text-xs text-gray-400 dark:text-gray-600 italic py-4 text-center">
                    No untimed tasks
                  </p>
                ) : (
                  <SortableContext items={untimedTasks.map(t => t.id)} strategy={verticalListSortingStrategy}>
                    {untimedTasks.map(task => {
                      const ctx = getTaskContext?.(task.id)
                      return (
                        <TaskCard
                          key={task.id}
                          task={task}
                          onEdit={onTaskEdit}
                          onToggle={onTaskToggle}
                          onDelete={onTaskDelete}
                          onToggleSubtask={onToggleSubtask}
                          onFocusTask={onFocusTask}
                          showDate={false}
                          projectName={ctx?.projectName}
                          projectSwatch={ctx?.projectSwatch}
                          isBlocked={ctx?.isBlocked}
                          blockingCount={ctx?.blockingCount}
                          scheduledBlock={blocksForDate.find((b) => b.taskId === task.id) ?? null}
                        />
                      )
                    })}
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
