import { useEffect, useMemo, useRef, useState } from 'react'
import { useModalFocusTrap } from '@/hooks/useModalFocusTrap'
import type { Task } from '@/types'
import type { TaskPriority } from '@/utils/priorityUtils'
import {
  addTaskDependency,
  assignTaskToProject,
  buildProjectFromTemplate,
  computeProjectHealth,
  computeProjectProgress,
  deduplicateTasks,
  DEFAULT_PROJECT_TEMPLATES,
  deleteMilestone,
  deleteProjectSafe,
  generateEntityId,
  getProjectSwatchClass,
  getTaskDependencyStatus,
  getTasksForProject,
  PROJECT_STATUS_LABELS,
  PROJECT_SWATCHES,
  removeTaskDependency,
  type Milestone,
  type Project,
  type ProjectsGoalsState,
  type ProjectStatus,
  type ProjectSwatchId,
  type ProjectTemplate,
  upsertMilestone,
  upsertProject,
} from '@/utils/projectsAndGoals'
import { Button, Card, Checkbox, IconButton } from './ui'
import { ContextualNotesSection } from './ContextualNotesSection'
import type { KnowledgeHubState } from '@/utils/knowledgeHub'

interface ProjectsViewProps {
  state: ProjectsGoalsState
  onChangeState: (next: ProjectsGoalsState) => void
  allTasks: Task[]
  todayStr: string
  onCreateTask: (title: string, date: string, priority: TaskPriority | null) => Promise<string | null>
  onToggleTask: (taskId: string, completed: boolean) => void
  onFocusTask: (taskId: string) => void
  onOpenGoal: (goalId: string) => void
  onMoveToToday?: (task: Task) => void
  onEditTask?: (task: Task) => void
  initialProjectId?: string | null
  knowledgeState?: KnowledgeHubState
  onChangeKnowledgeState?: (next: KnowledgeHubState) => void
  onOpenKnowledgeNote?: (noteId: string) => void
  onOpenQuickCapture?: (projectId: string) => void
}

export default function ProjectsView({
  state,
  onChangeState,
  allTasks,
  todayStr,
  onCreateTask,
  onToggleTask,
  onFocusTask,
  onOpenGoal,
  onMoveToToday,
  onEditTask,
  initialProjectId = null,
  knowledgeState,
  onChangeKnowledgeState,
  onOpenKnowledgeNote,
  onOpenQuickCapture,
}: ProjectsViewProps) {
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(initialProjectId)
  useEffect(() => {
    if (initialProjectId) setSelectedProjectId(initialProjectId)
  }, [initialProjectId])
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | ProjectStatus>('all')
  const [editing, setEditing] = useState<Partial<Project> | null>(null)
  const [depError, setDepError] = useState<string | null>(null)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [showTemplates, setShowTemplates] = useState(false)
  const [selectedTemplate, setSelectedTemplate] = useState<ProjectTemplate>(DEFAULT_PROJECT_TEMPLATES[0])
  const [tplName, setTplName] = useState(DEFAULT_PROJECT_TEMPLATES[0].name)
  const [tplStartDate, setTplStartDate] = useState(todayStr)
  const [tplGoalId, setTplGoalId] = useState('')
  const [creatingFromTemplate, setCreatingFromTemplate] = useState(false)
  const instantiatingRef = useRef(false)

  // Workspace inline forms
  const [newTaskTitle, setNewTaskTitle] = useState('')
  const [newTaskDate, setNewTaskDate] = useState(todayStr)
  const [newTaskPriority, setNewTaskPriority] = useState<TaskPriority | null>('medium')
  const [creatingTask, setCreatingTask] = useState(false)
  const [newMilestoneTitle, setNewMilestoneTitle] = useState('')
  const [newMilestoneDate, setNewMilestoneDate] = useState('')
  const [editingMilestoneId, setEditingMilestoneId] = useState<string | null>(null)
  const [editingMilestoneTitle, setEditingMilestoneTitle] = useState('')
  const [editingMilestoneDate, setEditingMilestoneDate] = useState('')
  const [linkTaskId, setLinkTaskId] = useState('')

  const dedupedTasks = useMemo(() => deduplicateTasks(allTasks), [allTasks])

  const filteredProjects = useMemo(() => {
    const q = search.trim().toLowerCase()
    return state.projects.filter((p) => {
      if (statusFilter !== 'all' && p.status !== statusFilter) return false
      if (q && !p.name.toLowerCase().includes(q) && !(p.description ?? '').toLowerCase().includes(q)) {
        return false
      }
      return true
    })
  }, [state.projects, search, statusFilter])

  const activeProject = state.projects.find((p) => p.id === selectedProjectId) ?? null

  const openNewProject = () => {
    setEditing({
      name: '',
      description: '',
      swatch: 'ink',
      startDate: todayStr,
      targetDate: '',
      status: 'active',
      goalId: null,
    })
  }

  const openTemplatesModal = () => {
    const first = DEFAULT_PROJECT_TEMPLATES[0]
    setSelectedTemplate(first)
    setTplName(first.name)
    setTplStartDate(todayStr)
    setTplGoalId('')
    setShowTemplates(true)
  }

  const handleInstantiateTemplate = async (e: React.FormEvent) => {
    e.preventDefault()
    if (instantiatingRef.current || creatingFromTemplate) return
    instantiatingRef.current = true
    setCreatingFromTemplate(true)
    try {
      const plan = buildProjectFromTemplate(selectedTemplate, {
        startDate: tplStartDate || todayStr,
        name: tplName.trim() || selectedTemplate.name,
        goalId: tplGoalId || null,
      })
      let nextState = upsertProject(state, plan.project)
      for (const taskDef of plan.tasks) {
        const createdId = await onCreateTask(taskDef.title, taskDef.date, taskDef.priority)
        if (createdId) {
          nextState = assignTaskToProject(nextState, createdId, plan.project.id)
        }
      }
      onChangeState(nextState)
      setShowTemplates(false)
      setSelectedProjectId(plan.project.id)
    } finally {
      setCreatingFromTemplate(false)
      instantiatingRef.current = false
    }
  }

  const handleSaveProject = (e: React.FormEvent) => {
    e.preventDefault()
    if (!editing || !editing.name?.trim()) return
    const now = new Date().toISOString()
    const isNew = !editing.id
    const existing = editing.id ? state.projects.find((p) => p.id === editing.id) : undefined
    const project: Project = {
      id: editing.id ?? generateEntityId('proj'),
      name: editing.name.trim(),
      description: editing.description?.trim() || null,
      swatch: (editing.swatch as ProjectSwatchId) ?? 'ink',
      startDate: editing.startDate || todayStr,
      targetDate: editing.targetDate || null,
      status: (editing.status as ProjectStatus) ?? 'active',
      goalId: editing.goalId || null,
      milestones: existing?.milestones ?? [],
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    }
    const next = upsertProject(state, project)
    onChangeState(next)
    setEditing(null)
    if (isNew) setSelectedProjectId(project.id)
  }

  const projectEditorRef = useRef<HTMLDivElement | null>(null)
  useModalFocusTrap(Boolean(editing), projectEditorRef, () => setEditing(null))

  const handleCreateProjectTask = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!activeProject || !newTaskTitle.trim() || creatingTask) return
    setCreatingTask(true)
    try {
      const createdId = await onCreateTask(newTaskTitle.trim(), newTaskDate || todayStr, newTaskPriority)
      if (createdId) {
        onChangeState(assignTaskToProject(state, createdId, activeProject.id))
      }
      setNewTaskTitle('')
    } finally {
      setCreatingTask(false)
    }
  }

  const handleAddMilestone = (e: React.FormEvent) => {
    e.preventDefault()
    if (!activeProject || !newMilestoneTitle.trim()) return
    const ms: Milestone = {
      id: generateEntityId('ms'),
      title: newMilestoneTitle.trim(),
      description: null,
      targetDate: newMilestoneDate || null,
      completed: false,
      orderIndex: activeProject.milestones.length,
      createdAt: new Date().toISOString(),
    }
    const updatedProject: Project = {
      ...activeProject,
      milestones: upsertMilestone(activeProject.milestones, ms),
    }
    onChangeState(upsertProject(state, updatedProject))
    setNewMilestoneTitle('')
    setNewMilestoneDate('')
  }

  const handleToggleMilestone = (ms: Milestone) => {
    if (!activeProject) return
    const updatedProject: Project = {
      ...activeProject,
      milestones: upsertMilestone(activeProject.milestones, { ...ms, completed: !ms.completed }),
    }
    onChangeState(upsertProject(state, updatedProject))
  }

  const handleDeleteMilestone = (msId: string) => {
    if (!activeProject) return
    const updatedProject: Project = {
      ...activeProject,
      milestones: deleteMilestone(activeProject.milestones, msId),
    }
    onChangeState(upsertProject(state, updatedProject))
  }

  const handleSaveMilestoneEdit = (ms: Milestone) => {
    if (!activeProject || !editingMilestoneTitle.trim()) return
    onChangeState(upsertProject(state, {
      ...activeProject,
      milestones: upsertMilestone(activeProject.milestones, {
        ...ms,
        title: editingMilestoneTitle.trim(),
        targetDate: editingMilestoneDate || null,
      }),
    }))
    setEditingMilestoneId(null)
  }

  // Dedicated Project Workspace View
  if (activeProject) {
    const progress = computeProjectProgress(activeProject, dedupedTasks, state.taskProjectMap, todayStr)
    const linkedTasks = getTasksForProject(activeProject.id, dedupedTasks, state.taskProjectMap)
    const remainingTasks = linkedTasks.filter((t) => !t.completed)
    const completedTasks = linkedTasks.filter((t) => t.completed)
    const unlinkedTasks = dedupedTasks.filter((t) => !state.taskProjectMap[t.id] && !t.completed)
    const associatedGoal = activeProject.goalId
      ? state.goals.find((g) => g.id === activeProject.goalId) ?? null
      : null

    return (
      <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-6 lg:px-8">
        <div className="max-w-4xl mx-auto space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
            <div className="min-w-0 flex-1">
              <button
                type="button"
                onClick={() => setSelectedProjectId(null)}
                className="inline-flex items-center gap-1 text-xs font-medium text-landing-text-secondary hover:text-landing-text-primary mb-2"
              >
                <span className="material-symbols-outlined text-base" aria-hidden="true">arrow_back</span>
                All Projects
              </button>
              <div className="flex items-center gap-2.5">
                <span className={`w-3 h-3 rounded-full shrink-0 ${getProjectSwatchClass(activeProject.swatch)}`} />
                <h1 className="text-xl font-semibold tracking-tight text-landing-text-primary truncate">
                  {activeProject.name}
                </h1>
                <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-landing-inset border border-landing-border-subtle text-landing-text-secondary shrink-0">
                  {PROJECT_STATUS_LABELS[activeProject.status]}
                </span>
              </div>
              {activeProject.description && (
                <p className="text-sm text-landing-text-secondary mt-1.5">{activeProject.description}</p>
              )}
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-landing-mono text-landing-text-tertiary mt-2 tabular-nums">
                <span>Start: {activeProject.startDate}</span>
                {activeProject.targetDate && <span>Target: {activeProject.targetDate}</span>}
                {associatedGoal && (
                  <button
                    type="button"
                    onClick={() => onOpenGoal(associatedGoal.id)}
                    className="font-landing-sans text-landing-text-primary underline underline-offset-2 hover:opacity-80"
                  >
                    Goal: {associatedGoal.title}
                  </button>
                )}
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Button size="xs" variant="secondary" onClick={() => setEditing(activeProject)}>
                Edit
              </Button>
              <Button
                size="xs"
                variant="secondary"
                onClick={() =>
                  onChangeState(
                    upsertProject(state, {
                      ...activeProject,
                      status: activeProject.status === 'archived' ? 'active' : 'archived',
                    })
                  )
                }
              >
                {activeProject.status === 'archived' ? 'Restore' : 'Archive'}
              </Button>
              <Button
                size="xs"
                variant="danger"
                onClick={() => setConfirmDeleteId(activeProject.id)}
              >
                Delete
              </Button>
            </div>
          </div>

          {/* Factual Progress Summary */}
          {(() => {
            const health = computeProjectHealth(activeProject, dedupedTasks, state, todayStr)
            return (
              <Card className="p-4 sm:p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-landing-text-primary">Project Progress</span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-landing-mono uppercase border border-landing-border-subtle bg-landing-inset text-landing-text-primary">
                      {health.label}
                    </span>
                  </div>
                  <span className="font-landing-mono tabular-nums text-landing-text-secondary">
                    {progress.completedTasks}/{progress.totalTasks} tasks ({progress.completionPercent}%)
                  </span>
                </div>
                {health.reasons.length > 0 && (
                  <p className="text-[11px] text-landing-text-secondary">
                    {health.reasons.join(' · ')}
                  </p>
                )}
            <div className="h-2 rounded-full bg-landing-inset overflow-hidden">
              <div
                className="h-full bg-black dark:bg-white transition-all"
                style={{ width: `${progress.completionPercent}%` }}
              />
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1 text-xs">
              <div>
                <div className="text-landing-text-tertiary">Remaining</div>
                <div className="text-base font-semibold tabular-nums">{progress.remainingTasks}</div>
              </div>
              <div>
                <div className="text-landing-text-tertiary">Completed</div>
                <div className="text-base font-semibold tabular-nums">{progress.completedTasks}</div>
              </div>
              <div>
                <div className="text-landing-text-tertiary">Overdue</div>
                <div className="text-base font-semibold tabular-nums">{progress.overdueTasks}</div>
              </div>
              <div>
                <div className="text-landing-text-tertiary">Milestones</div>
                <div className="text-base font-semibold tabular-nums">
                  {progress.milestonesCompleted}/{progress.milestonesTotal}
                </div>
              </div>
            </div>
          </Card>
            )
          })()}

          {/* Milestones */}
          <Card className="p-4 sm:p-5 space-y-3">
            <h2 className="text-sm font-semibold text-landing-text-primary">Milestones</h2>
            <form onSubmit={handleAddMilestone} className="flex flex-wrap sm:flex-nowrap gap-2">
              <input
                type="text"
                value={newMilestoneTitle}
                onChange={(e) => setNewMilestoneTitle(e.target.value)}
                placeholder="Add a milestone..."
                aria-label="New milestone title"
                className="flex-1 min-w-[160px] px-3 py-1.5 text-sm rounded-landing-control bg-landing-inset border border-landing-border-subtle text-landing-text-primary"
              />
              <input
                type="date"
                value={newMilestoneDate}
                onChange={(e) => setNewMilestoneDate(e.target.value)}
                aria-label="Milestone target date"
                className="px-2.5 py-1.5 text-sm rounded-landing-control bg-landing-inset border border-landing-border-subtle text-landing-text-primary"
              />
              <Button type="submit" size="sm" variant="secondary">
                Add
              </Button>
            </form>
            {activeProject.milestones.length === 0 ? (
              <p className="text-xs text-landing-text-secondary">
                No milestones yet. Break this project into achievable checkpoints.
              </p>
            ) : (
              <ul className="relative space-y-2 pl-4 before:content-[''] before:absolute before:left-[7px] before:top-2 before:bottom-2 before:w-px before:bg-landing-border-subtle">
                {[...activeProject.milestones]
                  .sort((a, b) => {
                    if (a.targetDate && b.targetDate && a.targetDate !== b.targetDate) {
                      return a.targetDate.localeCompare(b.targetDate)
                    }
                    if (a.targetDate && !b.targetDate) return -1
                    if (!a.targetDate && b.targetDate) return 1
                    return a.orderIndex - b.orderIndex
                  })
                  .map((ms) => {
                    const isOverdue = !ms.completed && Boolean(ms.targetDate) && (ms.targetDate as string) < todayStr
                    const statusLabel = ms.completed ? 'Done' : isOverdue ? 'Overdue' : ms.targetDate ? 'Upcoming' : 'No date'
                    return (
                  <li key={ms.id} className="relative flex flex-wrap sm:flex-nowrap items-center gap-2.5 py-1.5">
                    <span
                      aria-hidden="true"
                      className={`-left-4 absolute w-2.5 h-2.5 rounded-full border ${
                        ms.completed
                          ? 'bg-black border-black dark:bg-white dark:border-white'
                          : isOverdue
                            ? 'bg-rose-600 border-rose-600 dark:bg-rose-400 dark:border-rose-400'
                            : 'bg-white border-landing-border-strong dark:bg-zinc-950'
                      }`}
                    />
                    <Checkbox
                      checked={ms.completed}
                      onCheckedChange={() => handleToggleMilestone(ms)}
                      aria-label={`Mark milestone "${ms.title}" as ${ms.completed ? 'incomplete' : 'complete'}`}
                    />
                    <span
                      className={`flex-1 min-w-[120px] text-sm ${
                        ms.completed ? 'line-through text-landing-text-tertiary' : 'text-landing-text-primary'
                      }`}
                    >
                      {editingMilestoneId === ms.id ? (
                        <span className="flex flex-wrap items-center gap-1.5">
                          <input
                            type="text"
                            value={editingMilestoneTitle}
                            onChange={(e) => setEditingMilestoneTitle(e.target.value)}
                            aria-label="Edit milestone title"
                            className="px-2 py-1 text-xs rounded border border-landing-border-subtle bg-landing-inset text-landing-text-primary"
                          />
                          <input
                            type="date"
                            value={editingMilestoneDate}
                            onChange={(e) => setEditingMilestoneDate(e.target.value)}
                            aria-label="Edit milestone target date"
                            className="px-2 py-1 text-xs rounded border border-landing-border-subtle bg-landing-inset text-landing-text-primary"
                          />
                          <Button size="xs" variant="primary" onClick={() => handleSaveMilestoneEdit(ms)}>
                            Save
                          </Button>
                          <Button size="xs" variant="ghost" onClick={() => setEditingMilestoneId(null)}>
                            Cancel
                          </Button>
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingMilestoneId(ms.id)
                            setEditingMilestoneTitle(ms.title)
                            setEditingMilestoneDate(ms.targetDate ?? '')
                          }}
                          className="min-h-[24px] py-0.5 text-left hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white rounded"
                          title="Edit milestone"
                        >
                          {ms.title}
                        </button>
                      )}
                    </span>
                    <span
                      className={`text-[10px] font-landing-mono uppercase px-1.5 py-0.5 rounded border ${
                        isOverdue
                          ? 'border-rose-300 text-rose-700 dark:border-rose-800 dark:text-rose-300'
                          : 'border-landing-border-subtle text-landing-text-tertiary'
                      }`}
                    >
                      {statusLabel}
                    </span>
                    {ms.targetDate && (
                      <span className="text-xs font-landing-mono text-landing-text-tertiary tabular-nums">
                        {ms.targetDate}
                      </span>
                    )}
                    <IconButton
                      size="sm"
                      aria-label={`Delete milestone ${ms.title}`}
                      onClick={() => handleDeleteMilestone(ms.id)}
                    >
                      <span className="material-symbols-outlined text-base" aria-hidden="true">delete</span>
                    </IconButton>
                  </li>
                    )
                  })}
              </ul>
            )}
          </Card>

          {/* Tasks */}
          <Card className="p-4 sm:p-5 space-y-4">
            <h2 className="text-sm font-semibold text-landing-text-primary">Project Tasks</h2>
            <form onSubmit={handleCreateProjectTask} className="flex flex-wrap gap-2">
              <input
                type="text"
                value={newTaskTitle}
                onChange={(e) => setNewTaskTitle(e.target.value)}
                placeholder="Create a task in this project..."
                aria-label="New project task title"
                className="flex-1 min-w-[180px] px-3 py-1.5 text-sm rounded-landing-control bg-landing-inset border border-landing-border-subtle text-landing-text-primary"
              />
              <input
                type="date"
                value={newTaskDate}
                onChange={(e) => setNewTaskDate(e.target.value)}
                aria-label="New project task date"
                className="px-2.5 py-1.5 text-sm rounded-landing-control bg-landing-inset border border-landing-border-subtle text-landing-text-primary"
              />
              <select
                value={newTaskPriority ?? ''}
                onChange={(e) => setNewTaskPriority((e.target.value || null) as TaskPriority | null)}
                aria-label="New project task priority"
                className="px-2.5 py-1.5 text-sm rounded-landing-control bg-landing-inset border border-landing-border-subtle text-landing-text-primary"
              >
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
                <option value="">No priority</option>
              </select>
              <Button type="submit" size="sm" disabled={creatingTask}>
                {creatingTask ? 'Adding...' : 'Add Task'}
              </Button>
            </form>

            {unlinkedTasks.length > 0 && (
              <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 pt-1">
                <select
                  value={linkTaskId}
                  onChange={(e) => setLinkTaskId(e.target.value)}
                  aria-label="Link existing task to project"
                  className="flex-1 min-w-[180px] px-2.5 py-1.5 text-xs rounded-landing-control bg-landing-inset border border-landing-border-subtle text-landing-text-primary"
                >
                  <option value="">Assign an existing task...</option>
                  {unlinkedTasks.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title} ({t.date})
                    </option>
                  ))}
                </select>
                <Button
                  size="xs"
                  variant="secondary"
                  disabled={!linkTaskId}
                  onClick={() => {
                    if (!linkTaskId) return
                    onChangeState(assignTaskToProject(state, linkTaskId, activeProject.id))
                    setLinkTaskId('')
                  }}
                >
                  Link Task
                </Button>
              </div>
            )}

            {knowledgeState && onChangeKnowledgeState && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-landing-text-primary">Project Tasks</h2>
                  {onOpenQuickCapture && (
                    <button
                      type="button"
                      onClick={() => onOpenQuickCapture(activeProject.id)}
                      data-testid="project-quick-capture-btn"
                      className="rounded-md border border-zinc-200 px-2.5 py-1 text-xs font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
                    >
                      + Quick Capture Note
                    </button>
                  )}
                </div>
              </div>
            )}

            {(() => {
              const projectTaskMap = new Map(remainingTasks.concat(completedTasks).map((x) => [x.id, x]))
              const nextActionable = remainingTasks.find(
                (t) => !getTaskDependencyStatus(state, t.id, projectTaskMap).isBlocked
              )
              if (!nextActionable) return null
              return (
                <div
                  data-testid="project-next-action"
                  className="p-3 rounded-lg border border-landing-border-subtle bg-landing-inset/60 flex flex-wrap items-center justify-between gap-2"
                >
                  <div className="min-w-0 flex-1">
                    <span className="text-[10px] font-landing-mono uppercase tracking-wider text-landing-text-tertiary">
                      Next Action
                    </span>
                    <p className="text-sm font-medium text-landing-text-primary truncate">
                      {nextActionable.title}
                    </p>
                    <p className="text-xs text-landing-text-tertiary">
                      {nextActionable.date}
                      {nextActionable.priority ? ` · ${nextActionable.priority}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <Button
                      size="xs"
                      variant="secondary"
                      onClick={() => onToggleTask(nextActionable.id, true)}
                    >
                      Done
                    </Button>
                    <Button
                      size="xs"
                      variant="primary"
                      onClick={() => onFocusTask(nextActionable.id)}
                    >
                      Start Focus
                    </Button>
                  </div>
                </div>
              )
            })()}

            {remainingTasks.length === 0 && completedTasks.length === 0 ? (
              <p className="text-xs text-landing-text-secondary">
                No tasks linked yet. Create a task above or assign an existing task.
              </p>
            ) : (
              <div className="space-y-4">
                {remainingTasks.length > 0 && (() => {
                  const tasksById = new Map<string, Task>()
                  for (const task of dedupedTasks) tasksById.set(task.id, task)
                  return (
                  <div className="space-y-2">
                    {depError && (
                      <p role="alert" className="text-xs text-rose-700 dark:text-rose-300">
                        {depError}
                      </p>
                    )}
                    <ul className="divide-y divide-landing-border-subtle">
                      {remainingTasks.map((t) => {
                        const depStatus = getTaskDependencyStatus(state, t.id, tasksById)
                        const candidatePrereqs = [...remainingTasks, ...completedTasks].filter(
                          (cand) => cand.id !== t.id && !depStatus.prerequisiteIds.includes(cand.id)
                        )
                        return (
                          <li key={t.id} className="py-2 space-y-1.5">
                            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5">
                              <Checkbox
                                checked={t.completed}
                                onCheckedChange={() => onToggleTask(t.id, true)}
                                aria-label={`Mark "${t.title}" as complete`}
                              />
                              <button
                                type="button"
                                onClick={() => onEditTask?.(t)}
                                className="flex-1 min-w-0 text-left text-sm text-landing-text-primary hover:underline truncate"
                              >
                                {t.title}
                              </button>
                              {depStatus.isBlocked && (
                                <span className="shrink-0 text-[10px] font-landing-mono uppercase px-1.5 py-0.5 rounded border border-landing-border-strong bg-landing-inset text-landing-text-primary">
                                  Blocked ({depStatus.blockingIds.length})
                                </span>
                              )}
                              <span className="text-xs font-landing-mono text-landing-text-tertiary tabular-nums">
                                {t.date}
                              </span>
                              <div className="flex items-center gap-1 shrink-0">
                                {onMoveToToday && t.date !== todayStr && (
                                  <Button size="xs" variant="secondary" onClick={() => onMoveToToday(t)}>
                                    Today
                                  </Button>
                                )}
                                {!depStatus.isBlocked && !t.completed && (
                                  <Button size="xs" variant="ghost" onClick={() => onFocusTask(t.id)}>
                                    Focus
                                  </Button>
                                )}
                                <Button
                                  size="xs"
                                  variant="ghost"
                                  onClick={() => onChangeState(assignTaskToProject(state, t.id, null))}
                                  title="Remove from project (keeps task)"
                                >
                                  Unlink
                                </Button>
                              </div>
                            </div>
                            {(depStatus.prerequisiteIds.length > 0 || candidatePrereqs.length > 0) && (
                              <div className="pl-7 flex flex-wrap items-center gap-1.5 text-[11px]">
                                {depStatus.prerequisiteIds.map((pid) => {
                                  const prereq = tasksById.get(pid)
                                  if (!prereq) return null
                                  return (
                                    <span
                                      key={pid}
                                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-landing-border-subtle bg-landing-inset ${prereq.completed ? 'line-through text-landing-text-tertiary' : 'text-landing-text-secondary'}`}
                                    >
                                      <span>Depends on: {prereq.title}</span>
                                      <button
                                        type="button"
                                        aria-label={`Remove dependency ${prereq.title}`}
                                        onClick={() => {
                                          setDepError(null)
                                          onChangeState(removeTaskDependency(state, t.id, pid))
                                        }}
                                        className="hover:text-landing-text-primary"
                                      >
                                        ×
                                      </button>
                                    </span>
                                  )
                                })}
                                {candidatePrereqs.length > 0 && (
                                  <select
                                    aria-label={`Add dependency for ${t.title}`}
                                    value=""
                                    onChange={(e) => {
                                      const pid = e.target.value
                                      if (!pid) return
                                      const res = addTaskDependency(state, t.id, pid)
                                      if (!res.ok) {
                                        setDepError(res.reason)
                                        return
                                      }
                                      setDepError(null)
                                      onChangeState(res.state)
                                    }}
                                    className="px-2 py-0.5 rounded border border-landing-border-subtle bg-white dark:bg-zinc-950 text-landing-text-secondary"
                                  >
                                    <option value="">+ Depends on...</option>
                                    {candidatePrereqs.map((cand) => (
                                      <option key={cand.id} value={cand.id}>{cand.title}</option>
                                    ))}
                                  </select>
                                )}
                              </div>
                            )}
                          </li>
                        )
                      })}
                    </ul>
                  </div>
                  )
                })()}
                {completedTasks.length > 0 && (
                  <div>
                    <h3 className="text-xs font-medium text-landing-text-tertiary mb-1">
                      Completed ({completedTasks.length})
                    </h3>
                    <ul className="divide-y divide-landing-border-subtle">
                      {completedTasks.map((t) => (
                        <li key={t.id} className="flex items-center gap-2.5 py-1.5">
                          <Checkbox
                            checked={t.completed}
                            onCheckedChange={() => onToggleTask(t.id, false)}
                            aria-label={`Mark "${t.title}" as incomplete`}
                          />
                          <span className="flex-1 min-w-0 text-sm line-through text-landing-text-tertiary truncate">
                            {t.title}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </Card>

          {knowledgeState && onChangeKnowledgeState && (
            <Card className="p-4">
              <ContextualNotesSection
                entityType="project"
                entityId={activeProject.id}
                knowledgeState={knowledgeState}
                onChangeKnowledgeState={onChangeKnowledgeState}
                onOpenNote={(noteId) => {
                  onOpenKnowledgeNote?.(noteId)
                }}
              />
            </Card>
          )}
        </div>

        {/* Create / Edit Project Modal */}
        {editing && (
          <div
            ref={projectEditorRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="project-editor-title"
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto"
          >
            <Card className="w-full max-w-lg p-5 space-y-4">
              <h2 id="project-editor-title" className="text-base font-semibold text-landing-text-primary">
                {editing.id ? 'Edit Project' : 'New Project'}
              </h2>
              <form onSubmit={handleSaveProject} className="space-y-3">
                <div>
                  <label htmlFor="project-edit-name" className="block text-xs font-medium text-landing-text-secondary mb-1">
                    Project name
                  </label>
                  <input
                    id="project-edit-name"
                    type="text"
                    required
                    value={editing.name ?? ''}
                    onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                    className="w-full px-3 py-1.5 text-sm rounded-landing-control bg-landing-inset border border-landing-border-subtle text-landing-text-primary"
                  />
                </div>
                <div>
                  <label htmlFor="project-edit-description" className="block text-xs font-medium text-landing-text-secondary mb-1">
                    Description
                  </label>
                  <textarea
                    id="project-edit-description"
                    rows={2}
                    value={editing.description ?? ''}
                    onChange={(e) => setEditing({ ...editing, description: e.target.value })}
                    className="w-full px-3 py-1.5 text-sm rounded-landing-control bg-landing-inset border border-landing-border-subtle text-landing-text-primary"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="project-edit-start-date" className="block text-xs font-medium text-landing-text-secondary mb-1">
                      Start date
                    </label>
                    <input
                      id="project-edit-start-date"
                      type="date"
                      value={editing.startDate ?? todayStr}
                      onChange={(e) => setEditing({ ...editing, startDate: e.target.value })}
                      className="w-full px-2.5 py-1.5 text-sm rounded-landing-control bg-landing-inset border border-landing-border-subtle text-landing-text-primary"
                    />
                  </div>
                  <div>
                    <label htmlFor="project-edit-target-date" className="block text-xs font-medium text-landing-text-secondary mb-1">
                      Target date (optional)
                    </label>
                    <input
                      id="project-edit-target-date"
                      type="date"
                      value={editing.targetDate ?? ''}
                      onChange={(e) => setEditing({ ...editing, targetDate: e.target.value })}
                      className="w-full px-2.5 py-1.5 text-sm rounded-landing-control bg-landing-inset border border-landing-border-subtle text-landing-text-primary"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="project-edit-status" className="block text-xs font-medium text-landing-text-secondary mb-1">
                      Status
                    </label>
                    <select
                      id="project-edit-status"
                      value={editing.status ?? 'active'}
                      onChange={(e) => setEditing({ ...editing, status: e.target.value as ProjectStatus })}
                      className="w-full px-2.5 py-1.5 text-sm rounded-landing-control bg-landing-inset border border-landing-border-subtle text-landing-text-primary"
                    >
                      {(Object.keys(PROJECT_STATUS_LABELS) as ProjectStatus[]).map((s) => (
                        <option key={s} value={s}>{PROJECT_STATUS_LABELS[s]}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="project-edit-goal" className="block text-xs font-medium text-landing-text-secondary mb-1">
                      Associated goal
                    </label>
                    <select
                      id="project-edit-goal"
                      value={editing.goalId ?? ''}
                      onChange={(e) => setEditing({ ...editing, goalId: e.target.value || null })}
                      className="w-full px-2.5 py-1.5 text-sm rounded-landing-control bg-landing-inset border border-landing-border-subtle text-landing-text-primary"
                    >
                      <option value="">None</option>
                      {state.goals.map((g) => (
                        <option key={g.id} value={g.id}>{g.title}</option>
                      ))}
                    </select>
                  </div>
                </div>
                <div>
                  <span className="block text-xs font-medium text-landing-text-secondary mb-1">
                    Identifier
                  </span>
                  <div className="flex items-center gap-2">
                    {PROJECT_SWATCHES.map((sw) => (
                      <button
                        key={sw.id}
                        type="button"
                        aria-label={sw.label}
                        aria-pressed={(editing.swatch ?? 'ink') === sw.id}
                        onClick={() => setEditing({ ...editing, swatch: sw.id })}
                        className={`w-6 h-6 rounded-full border-2 ${
                          (editing.swatch ?? 'ink') === sw.id ? 'border-black dark:border-white scale-110' : 'border-transparent'
                        } ${sw.className}`}
                      />
                    ))}
                  </div>
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <Button type="button" size="sm" variant="secondary" onClick={() => setEditing(null)}>
                    Cancel
                  </Button>
                  <Button type="submit" size="sm">
                    {editing.id ? 'Save Changes' : 'Create Project'}
                  </Button>
                </div>
              </form>
            </Card>
          </div>
        )}

        {/* Confirm Safe Delete Dialog */}
        {confirmDeleteId && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-project-title"
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          >
            <Card className="w-full max-w-md p-5 space-y-4">
              <h2 id="delete-project-title" className="text-base font-semibold text-landing-text-primary">
                Delete project?
              </h2>
              <p className="text-sm text-landing-text-secondary">
                Deleting this project removes its milestones and unlinks all associated tasks. Your tasks will remain safe in your Planner.
              </p>
              <div className="flex justify-end gap-2">
                <Button size="sm" variant="secondary" onClick={() => setConfirmDeleteId(null)}>
                  Cancel
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  onClick={() => {
                    onChangeState(deleteProjectSafe(state, confirmDeleteId))
                    setConfirmDeleteId(null)
                    setSelectedProjectId(null)
                  }}
                >
                  Delete Project
                </Button>
              </div>
            </Card>
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-6 lg:px-8">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-landing-text-primary">Projects</h1>
            <p className="text-xs text-landing-text-secondary mt-0.5">
              Organize related tasks around larger outcomes and milestones.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="secondary" onClick={openTemplatesModal}>
              From Template
            </Button>
            <Button size="sm" onClick={openNewProject}>
              + New Project
            </Button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search projects..."
            aria-label="Search projects"
            className="flex-1 min-w-[200px] px-3 py-1.5 text-sm rounded-landing-control bg-landing-card border border-landing-border-subtle text-landing-text-primary"
          />
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | ProjectStatus)}
            aria-label="Filter projects by status"
            className="px-2.5 py-1.5 text-sm rounded-landing-control bg-landing-card border border-landing-border-subtle text-landing-text-primary"
          >
            <option value="all">All statuses</option>
            {(Object.keys(PROJECT_STATUS_LABELS) as ProjectStatus[]).map((s) => (
              <option key={s} value={s}>{PROJECT_STATUS_LABELS[s]}</option>
            ))}
          </select>
        </div>

        {filteredProjects.length === 0 ? (
          <Card className="p-8 text-center space-y-3">
            <p className="text-sm font-medium text-landing-text-primary">
              {state.projects.length === 0 ? 'No projects yet' : 'No matching projects'}
            </p>
            <p className="text-xs text-landing-text-secondary">
              {state.projects.length === 0
                ? 'Create a project to group tasks, add milestones, and track completion from real work.'
                : 'Try adjusting your search or status filter.'}
            </p>
            {state.projects.length === 0 && (
              <div className="flex flex-wrap items-center justify-center gap-2">
                <Button size="sm" onClick={openNewProject}>
                  Create your first project
                </Button>
                <Button size="sm" variant="secondary" onClick={openTemplatesModal}>
                  From Template
                </Button>
              </div>
            )}
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredProjects.map((project) => {
              const progress = computeProjectProgress(project, dedupedTasks, state.taskProjectMap, todayStr)
              const goal = project.goalId ? state.goals.find((g) => g.id === project.goalId) : null
              return (
                <Card
                  key={project.id}
                  className="p-4 sm:p-5 flex flex-col gap-3 hover:border-landing-border-strong transition-colors"
                >
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedProjectId(project.id)}
                      className="min-w-0 text-left flex-1 group"
                    >
                      <div className="flex items-center gap-2">
                        <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${getProjectSwatchClass(project.swatch)}`} />
                        <h2 className="text-sm font-semibold text-landing-text-primary truncate group-hover:underline">
                          {project.name}
                        </h2>
                      </div>
                      {project.description && (
                        <p className="text-xs text-landing-text-secondary mt-1 line-clamp-2">
                          {project.description}
                        </p>
                      )}
                    </button>
                    <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-landing-inset border border-landing-border-subtle text-landing-text-secondary shrink-0">
                      {PROJECT_STATUS_LABELS[project.status]}
                    </span>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex justify-between text-xs font-landing-mono tabular-nums text-landing-text-secondary">
                      <span>{progress.completedTasks}/{progress.totalTasks} tasks</span>
                      <span>{progress.completionPercent}%</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-landing-inset overflow-hidden">
                      <div
                        className="h-full bg-black dark:bg-white transition-all"
                        style={{ width: `${progress.completionPercent}%` }}
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-landing-text-tertiary pt-1 border-t border-landing-border-subtle">
                    <span className="tabular-nums">
                      Milestones {progress.milestonesCompleted}/{progress.milestonesTotal}
                      {project.targetDate ? ` · Due ${project.targetDate}` : ''}
                    </span>
                    {goal && <span className="truncate max-w-[160px]">Goal: {goal.title}</span>}
                  </div>
                </Card>
              )
            })}
          </div>
        )}

        {/* Create Project From Template Modal */}
        {showTemplates && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="project-templates-title"
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto"
          >
            <Card className="w-full max-w-2xl p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 id="project-templates-title" className="text-base font-semibold text-landing-text-primary">
                  Create Project from Template
                </h2>
                <IconButton size="sm" aria-label="Close project templates" onClick={() => setShowTemplates(false)}>
                  <span className="material-symbols-outlined text-lg" aria-hidden="true">close</span>
                </IconButton>
              </div>
              <div className="flex flex-wrap gap-2">
                {DEFAULT_PROJECT_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    aria-pressed={selectedTemplate.id === tpl.id}
                    onClick={() => {
                      setSelectedTemplate(tpl)
                      setTplName(tpl.name)
                    }}
                    className={`px-3 py-1.5 rounded-landing-control text-xs font-medium border transition-colors ${
                      selectedTemplate.id === tpl.id
                        ? 'bg-black text-white dark:bg-white dark:text-black border-black dark:border-white'
                        : 'bg-landing-inset text-landing-text-primary border-landing-border-subtle'
                    }`}
                  >
                    {tpl.name}
                  </button>
                ))}
              </div>
              <p className="text-xs text-landing-text-secondary">{selectedTemplate.description}</p>
              <form onSubmit={handleInstantiateTemplate} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-1">
                    <label htmlFor="project-tpl-name" className="block text-xs font-medium text-landing-text-secondary mb-1">
                      Project name
                    </label>
                    <input
                      id="project-tpl-name"
                      type="text"
                      required
                      value={tplName}
                      onChange={(e) => setTplName(e.target.value)}
                      className="w-full px-3 py-1.5 text-sm rounded-landing-control bg-landing-inset border border-landing-border-subtle text-landing-text-primary"
                    />
                  </div>
                  <div>
                    <label htmlFor="project-tpl-start-date" className="block text-xs font-medium text-landing-text-secondary mb-1">
                      Start date
                    </label>
                    <input
                      id="project-tpl-start-date"
                      type="date"
                      value={tplStartDate}
                      onChange={(e) => setTplStartDate(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-sm rounded-landing-control bg-landing-inset border border-landing-border-subtle text-landing-text-primary"
                    />
                  </div>
                  <div>
                    <label htmlFor="project-tpl-goal" className="block text-xs font-medium text-landing-text-secondary mb-1">
                      Goal (optional)
                    </label>
                    <select
                      id="project-tpl-goal"
                      value={tplGoalId}
                      onChange={(e) => setTplGoalId(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-sm rounded-landing-control bg-landing-inset border border-landing-border-subtle text-landing-text-primary"
                    >
                      <option value="">None</option>
                      {state.goals.map((g) => (
                        <option key={g.id} value={g.id}>{g.title}</option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="rounded-landing-control border border-landing-border-subtle p-3 space-y-1.5">
                    <div className="font-semibold text-landing-text-primary">
                      Milestones ({selectedTemplate.milestones.length})
                    </div>
                    <ul className="space-y-1 text-landing-text-secondary">
                      {selectedTemplate.milestones.map((m) => (
                        <li key={m.title} className="flex justify-between gap-2">
                          <span className="truncate">{m.title}</span>
                          <span className="font-landing-mono shrink-0">+{m.relativeDayOffset}d</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div className="rounded-landing-control border border-landing-border-subtle p-3 space-y-1.5">
                    <div className="font-semibold text-landing-text-primary">
                      Tasks ({selectedTemplate.tasks.length})
                    </div>
                    <ul className="space-y-1 text-landing-text-secondary">
                      {selectedTemplate.tasks.map((t) => (
                        <li key={t.title} className="flex justify-between gap-2">
                          <span className="truncate">{t.title}</span>
                          <span className="font-landing-mono shrink-0">+{t.relativeDayOffset}d</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
                <div className="flex justify-end gap-2">
                  <Button type="button" size="sm" variant="secondary" onClick={() => setShowTemplates(false)}>
                    Cancel
                  </Button>
                  <Button type="submit" size="sm" disabled={creatingFromTemplate}>
                    {creatingFromTemplate ? 'Creating...' : 'Create Project & Tasks'}
                  </Button>
                </div>
              </form>
            </Card>
          </div>
        )}

        {/* Create / Edit Project Modal */}
        {editing && (
          <div
            ref={projectEditorRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="project-editor-title"
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto"
          >
            <Card className="w-full max-w-lg p-5 space-y-4">
              <h2 id="project-editor-title" className="text-base font-semibold text-landing-text-primary">
                {editing.id ? 'Edit Project' : 'New Project'}
              </h2>
              <form onSubmit={handleSaveProject} className="space-y-3">
                <div>
                  <label htmlFor="project-edit-name" className="block text-xs font-medium text-landing-text-secondary mb-1">
                    Project name
                  </label>
                  <input
                    id="project-edit-name"
                    type="text"
                    required
                    value={editing.name ?? ''}
                    onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                    className="w-full px-3 py-1.5 text-sm rounded-landing-control bg-landing-inset border border-landing-border-subtle text-landing-text-primary"
                  />
                </div>
                <div>
                  <label htmlFor="project-edit-description" className="block text-xs font-medium text-landing-text-secondary mb-1">
                    Description
                  </label>
                  <textarea
                    id="project-edit-description"
                    rows={2}
                    value={editing.description ?? ''}
                    onChange={(e) => setEditing({ ...editing, description: e.target.value })}
                    className="w-full px-3 py-1.5 text-sm rounded-landing-control bg-landing-inset border border-landing-border-subtle text-landing-text-primary"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="project-edit-start-date" className="block text-xs font-medium text-landing-text-secondary mb-1">
                      Start date
                    </label>
                    <input
                      id="project-edit-start-date"
                      type="date"
                      value={editing.startDate ?? todayStr}
                      onChange={(e) => setEditing({ ...editing, startDate: e.target.value })}
                      className="w-full px-2.5 py-1.5 text-sm rounded-landing-control bg-landing-inset border border-landing-border-subtle text-landing-text-primary"
                    />
                  </div>
                  <div>
                    <label htmlFor="project-edit-target-date" className="block text-xs font-medium text-landing-text-secondary mb-1">
                      Target date (optional)
                    </label>
                    <input
                      id="project-edit-target-date"
                      type="date"
                      value={editing.targetDate ?? ''}
                      onChange={(e) => setEditing({ ...editing, targetDate: e.target.value })}
                      className="w-full px-2.5 py-1.5 text-sm rounded-landing-control bg-landing-inset border border-landing-border-subtle text-landing-text-primary"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="project-edit-status" className="block text-xs font-medium text-landing-text-secondary mb-1">
                      Status
                    </label>
                    <select
                      id="project-edit-status"
                      value={editing.status ?? 'active'}
                      onChange={(e) => setEditing({ ...editing, status: e.target.value as ProjectStatus })}
                      className="w-full px-2.5 py-1.5 text-sm rounded-landing-control bg-landing-inset border border-landing-border-subtle text-landing-text-primary"
                    >
                      {(Object.keys(PROJECT_STATUS_LABELS) as ProjectStatus[]).map((s) => (
                        <option key={s} value={s}>{PROJECT_STATUS_LABELS[s]}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="project-edit-goal" className="block text-xs font-medium text-landing-text-secondary mb-1">
                      Associated goal
                    </label>
                    <select
                      id="project-edit-goal"
                      value={editing.goalId ?? ''}
                      onChange={(e) => setEditing({ ...editing, goalId: e.target.value || null })}
                      className="w-full px-2.5 py-1.5 text-sm rounded-landing-control bg-landing-inset border border-landing-border-subtle text-landing-text-primary"
                    >
                      <option value="">None</option>
                      {state.goals.map((g) => (
                        <option key={g.id} value={g.id}>{g.title}</option>
                      ))}
                    </select>
                  </div>
                </div>
                <div>
                  <span className="block text-xs font-medium text-landing-text-secondary mb-1">
                    Identifier
                  </span>
                  <div className="flex items-center gap-2">
                    {PROJECT_SWATCHES.map((sw) => (
                      <button
                        key={sw.id}
                        type="button"
                        aria-label={sw.label}
                        aria-pressed={(editing.swatch ?? 'ink') === sw.id}
                        onClick={() => setEditing({ ...editing, swatch: sw.id })}
                        className={`w-6 h-6 rounded-full border-2 ${
                          (editing.swatch ?? 'ink') === sw.id ? 'border-black dark:border-white scale-110' : 'border-transparent'
                        } ${sw.className}`}
                      />
                    ))}
                  </div>
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <Button type="button" size="sm" variant="secondary" onClick={() => setEditing(null)}>
                    Cancel
                  </Button>
                  <Button type="submit" size="sm">
                    {editing.id ? 'Save Changes' : 'Create Project'}
                  </Button>
                </div>
              </form>
            </Card>
          </div>
        )}
      </div>
    </div>
  )
}
