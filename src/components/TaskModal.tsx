import { useState, FormEvent, useEffect, useCallback, useRef } from 'react'
import { format } from 'date-fns'
import { Task, Subtask, Tag } from '@/types'
import { motion, AnimatePresence } from 'framer-motion'
import { DEFAULT_TEMPLATES, TaskTemplate } from '@/data/templates'
import { parseNaturalLanguage } from '@/utils/naturalLanguageParser'
import { useTags } from '@/hooks/useTags'
import TagPicker from './TagPicker'
import { ContextualNotesSection } from './ContextualNotesSection'
import type { KnowledgeHubState } from '@/utils/knowledgeHub'
import { Button, Checkbox, IconButton } from './ui'
import { useModalFocusTrap } from '@/hooks/useModalFocusTrap'
import { formatReminderInstant, isValidDateString, parseTaskReminderDateTime } from '@/utils/reminderUtils'
import {
  SubtaskDraft,
  toSubtaskDrafts,
  appendSubtaskDraft,
  removeSubtaskAt,
  moveSubtask,
  renameSubtaskAt,
  toSubtasksPayload,
  getSubtaskProgress,
} from '@/utils/subtaskUtils'

interface TaskModalProps {
  isOpen: boolean
  onClose: () => void
  onSave: (task: Partial<Task>, subtasks?: Partial<Subtask>[], tags?: Tag[], projectId?: string | null) => Promise<void>
  onSaveAsTemplate?: (task: Pick<Task, 'title' | 'description' | 'priority' | 'subtasks' | 'tags'>) => void
  onDelete?: (id: string) => Promise<void>
  onFocusTask?: (id: string) => void
  task?: Task | null
  defaultDate?: string
  defaultTime?: string
  existingSubtasks?: Subtask[]
  projects?: { id: string; name: string; status: string }[]
  projectId?: string | null
  onProjectChange?: (projectId: string | null) => void
  dependencyPrereqs?: { id: string; title: string; completed: boolean }[]
  availableDependencyCandidates?: { id: string; title: string }[]
  onAddDependency?: (prerequisiteTaskId: string) => { ok: true } | { ok: false; reason: string }
  onRemoveDependency?: (prerequisiteTaskId: string) => void
  knowledgeState?: KnowledgeHubState
  onChangeKnowledgeState?: (next: KnowledgeHubState) => void
  onOpenKnowledgeNote?: (noteId: string) => void
}

export default function TaskModal({
  isOpen,
  onClose,
  onSave,
  onSaveAsTemplate,
  onDelete,
  onFocusTask,
  task,
  defaultDate,
  defaultTime,
  existingSubtasks = [],
  projects = [],
  projectId = null,
  onProjectChange,
  dependencyPrereqs = [],
  availableDependencyCandidates = [],
  onAddDependency,
  onRemoveDependency,
  knowledgeState,
  onChangeKnowledgeState,
  onOpenKnowledgeNote,
}: TaskModalProps) {
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [date, setDate] = useState('')
  const [reminderTime, setReminderTime] = useState('')
  const [isDateUserEdited, setIsDateUserEdited] = useState(false)
  const [priority, setPriority] = useState<'low' | 'medium' | 'high' | null | undefined>(undefined)
  const [completed, setCompleted] = useState(false)
  const [recurrence, setRecurrence] = useState<'none' | 'daily' | 'weekly' | 'biweekly' | 'monthly'>('none')
  const [subtasks, setSubtasks] = useState<SubtaskDraft[]>([])
  const [newSubtaskTitle, setNewSubtaskTitle] = useState('')
  const [editingSubtaskKey, setEditingSubtaskKey] = useState<string | null>(null)
  const [editingSubtaskTitle, setEditingSubtaskTitle] = useState('')
  const [dependencyError, setDependencyError] = useState<string | null>(null)
  const subtaskEditInputRef = useRef<HTMLInputElement>(null)
  const titleInputRef = useRef<HTMLInputElement>(null)
  const modalRef = useRef<HTMLDivElement>(null)
  const [showTemplates, setShowTemplates] = useState(false)
  const [saving, setSaving] = useState(false)
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [titleError, setTitleError] = useState<string | null>(null)
  const [dateError, setDateError] = useState<string | null>(null)
  const [selectedTags, setSelectedTags] = useState<Tag[]>([])
  const [confirmingDiscard, setConfirmingDiscard] = useState(false)
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(projectId)
  const [baselineSnapshot, setBaselineSnapshot] = useState<string | null>(null)
  const initialSubtasksJsonRef = useRef<string>('[]')
  const initialTagIdsJsonRef = useRef<string>('[]')
  const tagsModifiedRef = useRef<boolean>(false)
  const openTaskIdRef = useRef<string | null>(null)
  const openTaskVersionRef = useRef<number | undefined>(undefined)
  const wasOpenRef = useRef<boolean>(false)
  
  const { tags, createTag, updateTag, deleteTag, getTaskTags } = useTags()

  const buildSnapshot = useCallback((vals: {
    title: string
    description: string
    date: string
    reminderTime: string
    priority: Task['priority'] | undefined
    completed: boolean
    recurrence: string
    subtasks: SubtaskDraft[]
    selectedTags: Tag[]
    selectedProjectId?: string | null
  }) => JSON.stringify({
    title: vals.title.trim(),
    description: vals.description,
    date: vals.date,
    reminderTime: vals.reminderTime,
    priority: vals.priority ?? null,
    completed: vals.completed,
    recurrence: vals.recurrence || 'none',
    subtasks: vals.subtasks.map((s) => ({ id: s.id ?? null, title: s.title, completed: Boolean(s.completed) })),
    tagIds: vals.selectedTags.map((t) => t.id).sort(),
    selectedProjectId: vals.selectedProjectId ?? null,
  }), [])

  useEffect(() => {
    let active = true
    if (!isOpen) {
      wasOpenRef.current = false
      openTaskIdRef.current = null
      openTaskVersionRef.current = undefined
      setBaselineSnapshot(null)
      return
    }

    // Do not clobber active unsaved edits when external realtime/polling updates task.version
    if (
      wasOpenRef.current &&
      task?.id &&
      openTaskIdRef.current === task.id &&
      openTaskVersionRef.current !== task.version
    ) {
      openTaskVersionRef.current = task.version
      if (isDirty()) {
        return
      }
    }

    wasOpenRef.current = true
    openTaskIdRef.current = task?.id ?? null
    openTaskVersionRef.current = task?.version
    tagsModifiedRef.current = false

    const loadData = async () => {
      if (task) {
        const parsedReminder = task.reminder_time
          ? parseTaskReminderDateTime(task.date, task.reminder_time)
          : null
        const resolvedReminder = parsedReminder ? format(parsedReminder, 'HH:mm') : ''
        const initialSubtasks = toSubtaskDrafts(existingSubtasks)
        const initialTags = task.tags || []

        setTitle(task.title)
        setDescription(task.description || '')
        setDate(task.date)
        setReminderTime(resolvedReminder)
        setIsDateUserEdited(true)
        setPriority(task.priority)
        setCompleted(Boolean(task.completed))
        setRecurrence(task.recurrence || 'none')
        setSubtasks(initialSubtasks)
        setSelectedTags(initialTags)

        initialSubtasksJsonRef.current = JSON.stringify(
          initialSubtasks.map((s) => ({ id: s.id ?? null, title: s.title, completed: Boolean(s.completed) }))
        )
        initialTagIdsJsonRef.current = JSON.stringify(initialTags.map((t) => t.id).sort())
        // Initialize snapshot synchronously before async getTaskTags so early cancel/typing checks work accurately
        setBaselineSnapshot(buildSnapshot({
          title: task.title,
          description: task.description || '',
          date: task.date,
          reminderTime: resolvedReminder,
          priority: task.priority,
          completed: Boolean(task.completed),
          recurrence: task.recurrence || 'none',
          subtasks: initialSubtasks,
          selectedTags: initialTags,
          selectedProjectId: projectId,
        }))

        // Skip redundant network tag fetch when offline; rely on hydrated task.tags
        if (typeof navigator === 'undefined' || navigator.onLine) {
          try {
            const { data: taskTags, error: tagError } = await getTaskTags(task.id)
            if (active && !tagError && taskTags && !tagsModifiedRef.current) {
              setSelectedTags(taskTags)
              initialTagIdsJsonRef.current = JSON.stringify(taskTags.map((t) => t.id).sort())
              setBaselineSnapshot(buildSnapshot({
                title: task.title,
                description: task.description || '',
                date: task.date,
                reminderTime: resolvedReminder,
                priority: task.priority,
                completed: Boolean(task.completed),
                recurrence: task.recurrence || 'none',
                subtasks: initialSubtasks,
                selectedTags: taskTags,
                selectedProjectId: projectId,
              }))
            }
          } catch {
            // Keep initialTags fallback
          }
        }
      } else if (defaultDate) {
        setTitle('')
        setDescription('')
        setDate(defaultDate)
        setReminderTime(defaultTime || '')
        setIsDateUserEdited(false)
      setSelectedProjectId(projectId)
        setPriority(undefined)
        setCompleted(false)
        setRecurrence('none')
        setSubtasks([])
        setSelectedTags([])
        initialSubtasksJsonRef.current = '[]'
        initialTagIdsJsonRef.current = '[]'
        setBaselineSnapshot(buildSnapshot({
          title: '',
          description: '',
          date: defaultDate,
          reminderTime: defaultTime || '',
          priority: undefined,
          completed: false,
          recurrence: 'none',
          subtasks: [],
          selectedTags: [],
          selectedProjectId: projectId,
        }))
      } else {
        const todayStr = format(new Date(), 'yyyy-MM-dd')
        setTitle('')
        setDescription('')
        setDate(todayStr)
        setReminderTime(defaultTime || '')
        setIsDateUserEdited(false)
      setSelectedProjectId(projectId)
        setPriority(undefined)
        setCompleted(false)
        setRecurrence('none')
        setSubtasks([])
        setSelectedTags([])
        initialSubtasksJsonRef.current = '[]'
        initialTagIdsJsonRef.current = '[]'
        setBaselineSnapshot(buildSnapshot({
          title: '',
          description: '',
          date: todayStr,
          reminderTime: defaultTime || '',
          priority: undefined,
          completed: false,
          recurrence: 'none',
          subtasks: [],
          selectedTags: [],
          selectedProjectId: projectId,
        }))
      }
      if (active) {
        setNewSubtaskTitle('')
        setEditingSubtaskKey(null)
        setEditingSubtaskTitle('')
        setTitleError(null)
        setDateError(null)
        setSaveError(null)
        setConfirmingDelete(false)
        setConfirmingDiscard(false)
        setDeleting(false)
      }
    }

    void loadData()
    return () => {
      active = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [task?.id, task?.version, defaultDate, defaultTime, isOpen])

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (saving) return
    if (!title.trim()) {
      setTitleError('Task title is required')
      return
    }
    setTitleError(null)
    if (!isValidDateString(date)) {
      setDateError('Please enter a valid date')
      return
    }
    setDateError(null)

    setSaving(true)
    setSaveError(null)
    try {
      const appendedDraft = appendSubtaskDraft(subtasks, newSubtaskTitle, task?.id)
      const finalSubtasks = appendedDraft ?? subtasks
      const currentSubtasksJson = JSON.stringify(
        finalSubtasks.map((s) => ({ id: s.id ?? null, title: s.title, completed: Boolean(s.completed) }))
      )
      const currentTagIdsJson = JSON.stringify(selectedTags.map((t) => t.id).sort())
      const subtasksArg =
        !task || currentSubtasksJson !== initialSubtasksJsonRef.current
          ? toSubtasksPayload(finalSubtasks)
          : undefined
      const tagsArg =
        !task || currentTagIdsJson !== initialTagIdsJsonRef.current
          ? selectedTags
          : undefined

      await onSave({
        ...(task && { id: task.id, version: task.version }),
        title: title.trim(),
        description: description.trim() || null,
        date,
        reminder_time: reminderTime ? formatReminderInstant(date, reminderTime) : null,
        reminder_enabled: Boolean(reminderTime),
        completed,
        order_index: task?.order_index || 0,
        priority: priority ?? null,
        recurrence: recurrence === 'none' ? null : recurrence,
        recurrence_parent_id: task?.recurrence_parent_id || null,
      }, subtasksArg, tagsArg, selectedProjectId)

      if (appendedDraft) {
        setSubtasks(appendedDraft)
        setNewSubtaskTitle('')
      }
      forceClose()
    } catch (err: unknown) {
      const msg = err && typeof err === 'object' && 'code' in err && (err as { code?: string }).code === 'PT409'
        ? 'This task was updated elsewhere. Refresh to load the latest version before saving.'
        : 'Failed to save task. Your changes have been preserved.'
      setSaveError(msg)
    } finally {
      setSaving(false)
    }
  }

  const forceClose = useCallback(() => {
    if (saving) return // Prevent closing while saving
    setBaselineSnapshot(null)
    setShowTemplates(false)
    setConfirmingDelete(false)
    setIsDateUserEdited(false)
    setDate('')
    setReminderTime('')
    setPriority(undefined)
    setRecurrence('none')
    setSaveError(null)
    setTitleError(null)
    setDateError(null)
    setConfirmingDiscard(false)
    setTitle('')
    setDescription('')
    setCompleted(false)
    setSubtasks([])
    setSelectedTags([])
    setNewSubtaskTitle('')
    setEditingSubtaskKey(null)
    setEditingSubtaskTitle('')
    onClose()
  }, [saving, onClose])

  const isDirty = useCallback(() => {
    if (baselineSnapshot === null) return false
    if (newSubtaskTitle.trim().length > 0 || editingSubtaskKey !== null) return true
    const current = buildSnapshot({
      title,
      description,
      date,
      reminderTime,
      priority,
      completed,
      recurrence,
      subtasks,
      selectedTags,
      selectedProjectId,
    })
    return current !== baselineSnapshot
  }, [
    baselineSnapshot,
    newSubtaskTitle,
    editingSubtaskKey,
    buildSnapshot,
    title,
    description,
    date,
    reminderTime,
    completed,
    priority,
    recurrence,
    subtasks,
    selectedTags,
    selectedProjectId,
  ])

  const handleClose = useCallback(() => {
    if (saving || deleting) return
    if (isDirty()) {
      setConfirmingDelete(false)
      setConfirmingDiscard(true)
      return
    }
    forceClose()
  }, [saving, deleting, isDirty, forceClose])

  const addSubtask = () => {
    const next = appendSubtaskDraft(subtasks, newSubtaskTitle, task?.id)
    if (!next) return
    setSubtasks(next)
    setNewSubtaskTitle('')
  }

  const handleSubtaskKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      addSubtask()
    }
  }

  const applyTemplate = (template: TaskTemplate) => {
    setTitle(template.title)
    setDescription(template.description || '')
    setPriority(template.priority)
    if (template.subtasks) {
      setSubtasks(
        toSubtaskDrafts(
          template.subtasks.map((stTitle, index) => ({
            title: stTitle,
            completed: false,
            order_index: index,
          }))
        )
      )
    }
    setShowTemplates(false)
  }

  const removeSubtask = (index: number) => {
    const target = subtasks[index]
    if (target && target.clientKey === editingSubtaskKey) {
      setEditingSubtaskKey(null)
      setEditingSubtaskTitle('')
    }
    setSubtasks(removeSubtaskAt(subtasks, index))
  }

  const toggleSubtask = (index: number) => {
    setSubtasks(subtasks.map((st, i) => 
      i === index ? { ...st, completed: !st.completed } : st
    ))
  }

  const handleMoveSubtask = (index: number, direction: 'up' | 'down') => {
    setSubtasks((prev) => moveSubtask(prev, index, direction))
  }

  const startEditingSubtask = (subtask: SubtaskDraft) => {
    setEditingSubtaskKey(subtask.clientKey)
    setEditingSubtaskTitle(subtask.title ?? '')
    requestAnimationFrame(() => {
      subtaskEditInputRef.current?.focus()
      subtaskEditInputRef.current?.select()
    })
  }

  const commitSubtaskEdit = (index: number) => {
    if (editingSubtaskKey === null) return
    const { items } = renameSubtaskAt(subtasks, index, editingSubtaskTitle)
    setSubtasks(items)
    setEditingSubtaskKey(null)
    setEditingSubtaskTitle('')
  }

  const cancelSubtaskEdit = useCallback(() => {
    const cancelledKey = editingSubtaskKey
    setEditingSubtaskKey(null)
    setEditingSubtaskTitle('')
    if (cancelledKey) {
      requestAnimationFrame(() => {
        modalRef.current
          ?.querySelector<HTMLElement>(`[data-subtask-edit="${cancelledKey}"]`)
          ?.focus()
      })
    }
  }, [editingSubtaskKey])

  const handleEscapeOrClose = useCallback(() => {
    if (saving || deleting) return
    if (confirmingDiscard) {
      setConfirmingDiscard(false)
      return
    }
    if (editingSubtaskKey !== null) {
      cancelSubtaskEdit()
      return
    }
    handleClose()
  }, [saving, deleting, confirmingDiscard, editingSubtaskKey, cancelSubtaskEdit, handleClose])

  useModalFocusTrap(isOpen, modalRef, handleEscapeOrClose, titleInputRef)

  return (
    <AnimatePresence>
      {isOpen && (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={handleClose}
          className="absolute inset-0 bg-black/50 backdrop-blur-sm"
        />

        <motion.div
          ref={modalRef}
          initial={{ opacity: 0, scale: 0.95, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 20 }}
          transition={{ type: 'spring', duration: 0.3 }}
          className="relative w-full max-w-md bg-landing-card border border-landing-border-strong rounded-landing-window shadow-landing-elevated p-4 sm:p-6 pb-8 z-10 max-h-[90vh] overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="task-modal-title"
        >
          <div className="flex items-center justify-between gap-3 mb-5">
            <div className="flex items-center gap-3">
              <h2 id="task-modal-title" className="text-lg font-semibold tracking-tight text-landing-text-primary">
                {task ? 'Edit Task' : 'New Task'}
              </h2>
              {task && (
                <button
                  type="button"
                  onClick={() => setCompleted((prev) => !prev)}
                  aria-pressed={completed}
                  aria-label={completed ? 'Mark task as incomplete' : 'Mark task as complete'}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white ${
                    completed
                      ? 'bg-gray-900 dark:bg-gray-100 text-white dark:text-black border-gray-900 dark:border-gray-100'
                      : 'bg-white dark:bg-gray-950 text-gray-700 dark:text-gray-300 border-gray-300 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-800'
                  }`}
                >
                  <span className="material-symbols-outlined text-sm" aria-hidden="true">
                    {completed ? 'check_circle' : 'radio_button_unchecked'}
                  </span>
                  {completed ? 'Completed' : 'Mark Complete'}
                </button>
              )}
            </div>
            <div className="flex items-center gap-1">
              {!task && (
                <IconButton
                  size="sm"
                  onClick={() => setShowTemplates(!showTemplates)}
                  aria-label="Choose from task templates"
                  aria-expanded={showTemplates}
                  title="Use template"
                >
                  <span className="material-symbols-outlined text-lg" aria-hidden="true">auto_awesome</span>
                </IconButton>
              )}
              {onSaveAsTemplate && title.trim().length > 0 && (
                <IconButton
                  size="sm"
                  disabled={saving || deleting}
                  onClick={() =>
                    onSaveAsTemplate({
                      title: title.trim(),
                      description: description.trim() || null,
                      priority: priority ?? 'medium',
                      subtasks: subtasks.map((s, idx) => ({
                        id: s.id ?? `tpl-sub-${idx}`,
                        task_id: task?.id ?? '',
                        title: s.title ?? '',
                        completed: false,
                        order_index: idx,
                      })),
                      tags: selectedTags,
                    })
                  }
                  aria-label="Create template from task"
                  title="Create template from task"
                >
                  <span className="material-symbols-outlined text-lg" aria-hidden="true">bookmark_add</span>
                </IconButton>
              )}
              <IconButton
                size="sm"
                onClick={handleClose}
                aria-label="Close dialog"
              >
                <span className="material-symbols-outlined text-lg" aria-hidden="true">close</span>
              </IconButton>
            </div>
          </div>

          {/* Templates Section */}
          {showTemplates && !task && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="mb-6 p-4 bg-gray-50 dark:bg-gray-900 rounded-lg border border-gray-200 dark:border-gray-800"
            >
              <h3 className="text-sm font-medium mb-3">Quick Templates</h3>
              <div className="grid grid-cols-2 gap-2">
                {DEFAULT_TEMPLATES.map((template) => (
                  <button
                    key={template.id}
                    type="button"
                    onClick={() => applyTemplate(template)}
                    className="text-left p-3 rounded bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 
                             hover:border-gray-400 dark:hover:border-gray-600 transition-all text-sm"
                  >
                    <div className="font-medium mb-1">{template.name}</div>
                    {template.subtasks && (
                      <div className="text-xs text-gray-500">
                        {template.subtasks.length} items
                      </div>
                    )}
                  </button>
                ))}
              </div>
            </motion.div>
          )}

          <form onSubmit={handleSubmit} noValidate className="space-y-4" aria-label={task ? 'Edit task form' : 'Create task form'}>
            <div>
              <label htmlFor="title" className="block text-sm font-medium mb-2">
                Title
              </label>
              <input
                id="title"
                type="text"
                value={title}
                onChange={(e) => {
                  const value = e.target.value
                  setTitle(value)
                  if (saveError) setSaveError(null)
                  if (titleError && value.trim()) {
                    setTitleError(null)
                    setConfirmingDelete(false)
                    setDeleting(false)
                  }
                  
                  // Auto-parse natural language if creating new task
                  if (!task && value.length > 5) {
                    const parsed = parseNaturalLanguage(value)
                    if (parsed.hasExplicitDate && parsed.date !== date && !isDateUserEdited) {
                      setDate(parsed.date)
                    }
                    if (parsed.time && !reminderTime) {
                      setReminderTime(parsed.time)
                    }
                    if (parsed.priority && !priority) {
                      setPriority(parsed.priority)
                    }
                  }
                }}
                ref={titleInputRef}
                className={`input-base ${titleError ? 'border-red-500 dark:border-red-500' : ''}`}
                placeholder="e.g., 'Team meeting Friday at 2pm high priority'"
                aria-invalid={Boolean(titleError)}
                aria-describedby={titleError ? 'title-error' : undefined}
                required
              />
              {titleError && (
                <p id="title-error" role="alert" className="text-xs text-red-600 dark:text-red-400 mt-1">
                  {titleError}
                </p>
              )}
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-1.5">
                Tip: Include dates, times, or priorities in your title
              </p>
            </div>

            <div>
              <label htmlFor="description" className="block text-sm font-medium mb-2">
                Description <span className="text-gray-400 font-normal">(optional)</span>
              </label>
              <textarea
                id="description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="input-base resize-none"
                rows={3}
                placeholder="Add more details..."
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="date" className="block text-sm font-medium mb-2">
                  Date
                </label>
                <input
                  id="date"
                  type="date"
                  value={date}
                  onChange={(e) => {
                    setDate(e.target.value)
                    setIsDateUserEdited(true)
                    if (dateError && isValidDateString(e.target.value)) {
                      setDateError(null)
                    }
                  }}
                  aria-invalid={Boolean(dateError)}
                  aria-describedby={dateError ? 'date-error' : undefined}
                  className={`input-base ${dateError ? 'border-red-500 dark:border-red-500' : ''}`}
                  required
                />
                {dateError && (
                  <p id="date-error" className="text-xs text-red-600 dark:text-red-400 mt-1" role="alert">
                    {dateError}
                  </p>
                )}
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <label htmlFor="reminder-time" className="block text-sm font-medium">
                    Time <span className="text-gray-400 font-normal">(optional)</span>
                  </label>
                  {reminderTime && (
                    <button
                      type="button"
                      onClick={() => setReminderTime('')}
                      aria-label="Clear reminder time"
                      className="text-xs px-2 py-1 min-h-[28px] sm:min-h-0 -my-1 rounded-landing-control text-landing-text-secondary hover:text-landing-text-primary hover:bg-landing-inset transition-colors"
                    >
                      Clear
                    </button>
                  )}
                </div>
                <input
                  id="reminder-time"
                  type="time"
                  value={reminderTime}
                  onChange={(e) => setReminderTime(e.target.value)}
                  className="input-base"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4">

              <div>
                <span id="task-priority-label" className="block text-sm font-medium mb-2">
                  Priority <span className="text-gray-400 font-normal">(optional)</span>
                </span>
              <div className="flex gap-2" role="group" aria-labelledby="task-priority-label">
                <button
                  type="button"
                  aria-pressed={priority === 'low'}
                  onClick={() => setPriority(priority === 'low' ? undefined : 'low')}
                  className={`flex-1 py-2 px-3 text-sm rounded border transition-all ${
                    priority === 'low'
                      ? 'bg-gray-300 dark:bg-gray-700 border-gray-400 dark:border-gray-600'
                      : 'border-gray-300 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-900'
                  }`}
                >
                  ! Low
                </button>
                <button
                  type="button"
                  aria-pressed={priority === 'medium'}
                  onClick={() => setPriority(priority === 'medium' ? undefined : 'medium')}
                  className={`flex-1 py-2 px-3 text-sm rounded border transition-all ${
                    priority === 'medium'
                      ? 'bg-gray-600 dark:bg-gray-400 text-white dark:text-black border-gray-700 dark:border-gray-300'
                      : 'border-gray-300 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-900'
                  }`}
                >
                  !! Medium
                </button>
                <button
                  type="button"
                  aria-pressed={priority === 'high'}
                  onClick={() => setPriority(priority === 'high' ? undefined : 'high')}
                  className={`flex-1 py-2 px-3 text-sm rounded border transition-all ${
                    priority === 'high'
                      ? 'bg-gray-900 dark:bg-gray-100 text-white dark:text-black border-black dark:border-gray-200'
                      : 'border-gray-300 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-900'
                  }`}
                >
                  !!! High
                </button>
              </div>
              </div>
            </div>

            <div>
              <label htmlFor="task-recurrence" className="block text-sm font-medium mb-2">
                Repeat <span className="text-gray-400 font-normal">(optional)</span>
              </label>
              <select
                id="task-recurrence"
                value={recurrence}
                onChange={(e) => setRecurrence(e.target.value as 'none' | 'daily' | 'weekly' | 'biweekly' | 'monthly')}
                className="input-base"
              >
                <option value="none">Does not repeat</option>
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
                <option value="biweekly">Bi-weekly</option>
                <option value="monthly">Monthly</option>
              </select>
              {recurrence !== 'none' && (
                <p className="text-xs text-gray-500 mt-1">
                  <span className="material-symbols-outlined text-xs align-middle">loop</span> Task will auto-create when completed
                </p>
              )}
            </div>

            {/* Optional Project Association (existing tasks only; preserves task record & ID) */}
            {onProjectChange && projects.length > 0 && (
              <div>
                <label htmlFor="task-project-select" className="block text-sm font-medium mb-1.5">
                  Project <span className="text-gray-400 font-normal">(optional)</span>
                </label>
                <select
                  id="task-project-select"
                  value={(task ? projectId : selectedProjectId) ?? ''}
                  onChange={(e) => {
                    const nextId = e.target.value || null
                    setSelectedProjectId(nextId)
                    onProjectChange(nextId)
                  }}
                  aria-label="Assign task to project"
                  className="w-full px-3 py-2 text-sm rounded-landing-control bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-800 text-landing-text-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white"
                >
                  <option value="">No project</option>
                  {projects
                    .filter((p) => p.status !== 'archived' || p.id === ((task ? projectId : selectedProjectId) ?? null))
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                        {p.status === 'archived'
                          ? ' (Archived)'
                          : p.status === 'completed'
                            ? ' (Completed)'
                            : ''}
                      </option>
                    ))}
                </select>
              </div>
            )}

            {/* Task Dependencies (existing tasks only; reuses ProjectsGoalsState) */}
            {task && onAddDependency && onRemoveDependency && (dependencyPrereqs.length > 0 || availableDependencyCandidates.length > 0) && (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="task-dependency-select" className="block text-sm font-medium">
                    Dependencies <span className="text-gray-400 font-normal">(optional)</span>
                  </label>
                  {dependencyPrereqs.some((p) => !p.completed) && (
                    <span className="text-[10px] font-landing-mono uppercase px-1.5 py-0.5 rounded border border-landing-border-strong bg-landing-inset text-landing-text-primary">
                      Blocked
                    </span>
                  )}
                </div>
                {dependencyPrereqs.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {dependencyPrereqs.map((prereq) => (
                      <span
                        key={prereq.id}
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs border border-landing-border-subtle bg-landing-inset ${
                          prereq.completed ? 'line-through text-landing-text-tertiary' : 'text-landing-text-secondary'
                        }`}
                      >
                        <span>Depends on: {prereq.title}</span>
                        <button
                          type="button"
                          aria-label={`Remove dependency ${prereq.title}`}
                          onClick={() => {
                            setDependencyError(null)
                            onRemoveDependency(prereq.id)
                          }}
                          className="hover:text-landing-text-primary"
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                )}
                {availableDependencyCandidates.length > 0 && (
                  <select
                    id="task-dependency-select"
                    aria-label="Add prerequisite task"
                    value=""
                    onChange={(e) => {
                      const pid = e.target.value
                      if (!pid) return
                      const res = onAddDependency(pid)
                      if (!res.ok) {
                        setDependencyError(res.reason)
                        return
                      }
                      setDependencyError(null)
                    }}
                    className="w-full px-3 py-2 text-sm rounded-landing-control bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-800 text-landing-text-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white"
                  >
                    <option value="">+ Add prerequisite task...</option>
                    {availableDependencyCandidates.map((cand) => (
                      <option key={cand.id} value={cand.id}>
                        {cand.title}
                      </option>
                    ))}
                  </select>
                )}
                {dependencyError && (
                  <p role="alert" className="text-xs text-rose-700 dark:text-rose-300">
                    {dependencyError}
                  </p>
                )}
              </div>
            )}

            {/* Contextual Notes */}
            {task?.id && knowledgeState && onChangeKnowledgeState && (
              <ContextualNotesSection
                entityType="task"
                entityId={task.id}
                knowledgeState={knowledgeState}
                onChangeKnowledgeState={onChangeKnowledgeState}
                onOpenNote={(noteId) => {
                  onOpenKnowledgeNote?.(noteId)
                }}
              />
            )}

            {/* Tags */}
            <TagPicker
              selectedTags={selectedTags}
              availableTags={tags}
              onTagAdd={(tag) => {
                tagsModifiedRef.current = true
                setSelectedTags(prev => prev.some(t => t.id === tag.id) ? prev : [...prev, tag])
              }}
              onTagRemove={(tagId) => {
                tagsModifiedRef.current = true
                setSelectedTags(prev => prev.filter(t => t.id !== tagId))
              }}
              onTagCreate={async (name, color) => {
                const result = await createTag(name, color)
                if (result.data) {
                  tagsModifiedRef.current = true
                  setSelectedTags(prev => [...prev, result.data!])
                }
                return result
              }}
              onTagUpdate={async (id, updates) => {
                const result = await updateTag(id, updates)
                if (result.data) {
                  setSelectedTags(prev => prev.map(t => (t.id === id ? result.data! : t)))
                }
                return result
              }}
              onTagDelete={async (id) => {
                const result = await deleteTag(id)
                if (!result.error) {
                  tagsModifiedRef.current = true
                  setSelectedTags(prev => prev.filter(t => t.id !== id))
                }
                return result
              }}
            />

            <div>
              <label className="block text-sm font-medium mb-2">
                Checklist <span className="text-gray-400 font-normal">(optional)</span>
              </label>
              
              {/* Existing subtasks */}
              {subtasks.length > 0 && (
                <div className="space-y-2 mb-3">
                  <AnimatePresence initial={false}>
                    {subtasks.map((subtask, index) => {
                      const isEditingItem = editingSubtaskKey === subtask.clientKey
                      const subtaskTitle = subtask.title ?? ''
                      return (
                        <motion.div
                          key={subtask.clientKey}
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: 'auto' }}
                          exit={{ opacity: 0, height: 0 }}
                          className="flex items-center gap-2 p-2 rounded bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-800"
                        >
                          <Checkbox
                            size="sm"
                            indicator="dot"
                            checked={Boolean(subtask.completed)}
                            onCheckedChange={() => toggleSubtask(index)}
                            aria-label={`Toggle checklist item: ${subtaskTitle}`}
                          />

                          {isEditingItem ? (
                            <input
                              ref={subtaskEditInputRef}
                              type="text"
                              value={editingSubtaskTitle}
                              onChange={(e) => setEditingSubtaskTitle(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault()
                                  commitSubtaskEdit(index)
                                } else if (e.key === 'Escape') {
                                  e.preventDefault()
                                  e.stopPropagation()
                                  cancelSubtaskEdit()
                                }
                              }}
                              onBlur={() => commitSubtaskEdit(index)}
                              aria-label="Edit checklist item title"
                              className="flex-1 min-w-0 px-2 py-1 text-sm bg-white dark:bg-black border border-gray-300 dark:border-gray-700 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white"
                            />
                          ) : (
                            <button
                              type="button"
                              data-subtask-edit={subtask.clientKey}
                              onClick={() => startEditingSubtask(subtask)}
                              aria-label={`Edit checklist item: ${subtaskTitle}`}
                              className={`flex-1 min-w-0 text-left text-sm truncate rounded px-1 py-0.5 hover:bg-gray-200/60 dark:hover:bg-gray-800/60 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white ${subtask.completed ? 'line-through text-gray-500' : ''}`}
                              title="Click to rename checklist item"
                            >
                              {subtaskTitle}
                            </button>
                          )}

                          <div className="flex items-center gap-0.5 flex-shrink-0">
                            <button
                              type="button"
                              onClick={() => handleMoveSubtask(index, 'up')}
                              disabled={index === 0}
                              aria-label={`Move checklist item up: ${subtaskTitle}`}
                              className="text-gray-400 hover:text-gray-900 dark:hover:text-gray-100 disabled:opacity-30 disabled:cursor-not-allowed p-1 rounded hover:bg-gray-200 dark:hover:bg-gray-800 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white"
                            >
                              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                <path d="M12 19V5M5 12l7-7 7 7" />
                              </svg>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleMoveSubtask(index, 'down')}
                              disabled={index === subtasks.length - 1}
                              aria-label={`Move checklist item down: ${subtaskTitle}`}
                              className="text-gray-400 hover:text-gray-900 dark:hover:text-gray-100 disabled:opacity-30 disabled:cursor-not-allowed p-1 rounded hover:bg-gray-200 dark:hover:bg-gray-800 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white"
                            >
                              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                <path d="M12 5v14M19 12l-7 7-7-7" />
                              </svg>
                            </button>
                            <button
                              type="button"
                              onClick={() => removeSubtask(index)}
                              aria-label={`Remove checklist item: ${subtaskTitle}`}
                              className="text-gray-400 hover:text-gray-900 dark:hover:text-gray-100 p-1 rounded hover:bg-gray-200 dark:hover:bg-gray-800 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white"
                            >
                              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                <path d="M18 6L6 18M6 6l12 12" />
                              </svg>
                            </button>
                          </div>
                        </motion.div>
                      )
                    })}
                  </AnimatePresence>
                </div>
              )}

              {/* Add new subtask */}
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newSubtaskTitle}
                  onChange={(e) => setNewSubtaskTitle(e.target.value)}
                  onKeyDown={handleSubtaskKeyDown}
                  aria-label="New checklist item"
                  className="input-base flex-1"
                  placeholder="Add a checklist item... (Press Enter)"
                />
                <button
                  type="button"
                  onClick={addSubtask}
                  disabled={!newSubtaskTitle.trim()}
                  className="px-4 py-2 rounded bg-gray-100 dark:bg-gray-900 hover:bg-gray-200 dark:hover:bg-gray-800 
                           disabled:opacity-50 disabled:cursor-not-allowed transition-all text-sm font-medium"
                >
                  Add
                </button>
              </div>
              {subtasks.length > 0 && (() => {
                const progress = getSubtaskProgress(subtasks.map((st) => ({ completed: Boolean(st.completed) })))
                return (
                  <p className="text-xs text-gray-500 mt-2">
                    {progress.completed}/{progress.total} items completed ({progress.percentage}%)
                  </p>
                )
              })()}
            </div>

            {saveError && (
              <div
                role="alert"
                className="p-3 rounded-lg bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-sm text-red-700 dark:text-red-300"
              >
                {saveError}
              </div>
            )}

            {confirmingDiscard ? (
              <div
                role="alert"
                className="sticky bottom-0 z-10 -mx-4 sm:-mx-6 px-4 sm:px-6 -mb-4 sm:-mb-6 pb-4 sm:pb-6 bg-amber-50 dark:bg-amber-950 flex flex-wrap items-center justify-between gap-3 pt-4 mt-4 border-t border-landing-border-subtle"
              >
                <span className="text-xs font-medium text-landing-text-primary">
                  Discard unsaved changes?
                </span>
                <div className="flex items-center gap-2 ml-auto">
                  <Button
                    variant="secondary"
                    size="xs"
                    onClick={() => setConfirmingDiscard(false)}
                  >
                    Keep Editing
                  </Button>
                  <Button
                    variant="danger"
                    size="xs"
                    onClick={forceClose}
                  >
                    Discard
                  </Button>
                </div>
              </div>
            ) : (
            <div className="sticky bottom-0 z-10 -mx-4 sm:-mx-6 px-4 sm:px-6 -mb-4 sm:-mb-6 pb-4 sm:pb-6 bg-landing-card flex flex-wrap items-center gap-3 pt-4 mt-4 border-t border-landing-border-subtle">
              {task && onDelete && (
                confirmingDelete ? (
                  <div className="flex flex-col gap-1.5 mr-auto">
                    {task.recurrence && task.recurrence !== 'none' && (
                      <p role="alert" className="text-[11px] text-amber-700 dark:text-amber-300">
                        Deletes only this occurrence and stops future generation.
                      </p>
                    )}
                    <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={deleting || saving}
                      onClick={async () => {
                        if (deleting) return
                        setDeleting(true)
                        try {
                          await onDelete(task.id)
                          forceClose()
                        } catch {
                          setSaveError('Failed to delete task.')
                        } finally {
                          setDeleting(false)
                        }
                      }}
                      className="px-3 py-2 text-xs font-medium rounded bg-red-600 text-white hover:bg-red-700 disabled:opacity-50"
                    >
                      {deleting ? 'Deleting...' : 'Confirm Delete'}
                    </button>
                    <button
                      type="button"
                      disabled={deleting}
                      onClick={() => setConfirmingDelete(false)}
                      className="px-2.5 py-2 text-xs text-gray-600 dark:text-gray-400 hover:text-black dark:hover:text-white"
                    >
                      Cancel
                    </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => setConfirmingDelete(true)}
                    aria-label="Delete task"
                    className="px-3 py-2 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 rounded transition-colors mr-auto"
                  >
                    Delete
                  </button>
                )
              )}
              {task && !task.completed && onFocusTask && !confirmingDelete && (
                <button
                  type="button"
                  disabled={saving || deleting}
                  onClick={() => {
                    if (isDirty()) {
                      setConfirmingDelete(false)
                      setConfirmingDiscard(true)
                      return
                    }
                    onFocusTask(task.id)
                  }}
                  aria-label="Focus on this task"
                  className="px-3 py-2 text-xs font-medium text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-neutral-800 rounded transition-colors"
                >
                  Focus
                </button>
              )}
              <Button
                variant="secondary"
                size="md"
                onClick={handleClose}
                className="flex-1"
                disabled={saving || deleting}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="primary"
                size="md"
                className="flex-1"
                isLoading={saving}
                disabled={deleting}
              >
                {saving ? 'Saving...' : (task ? 'Save' : 'Create')}
              </Button>
            </div>
            )}
          </form>
        </motion.div>
      </div>
      )}
    </AnimatePresence>
  )
}
