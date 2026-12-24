import { useMemo, useRef, useState, useEffect } from 'react'
import { useModalFocusTrap } from '@/hooks/useModalFocusTrap'
import type { Task } from '@/types'
import {
  computeGoalProgress,
  computeProjectHealth,
  computeProjectProgress,
  deduplicateTasks,
  deleteGoalSafe,
  deleteMilestone,
  generateEntityId,
  GOAL_STATUS_LABELS,
  normalizeGoalMetric,
  PROJECT_STATUS_LABELS,
  type Goal,
  type GoalStatus,
  type Milestone,
  type ProjectsGoalsState,
  upsertGoal,
  upsertMilestone,
} from '@/utils/projectsAndGoals'
import { Button, Card, Checkbox, IconButton } from './ui'
import { ContextualNotesSection } from './ContextualNotesSection'
import type { KnowledgeHubState } from '@/utils/knowledgeHub'

interface GoalsViewProps {
  state: ProjectsGoalsState
  onChangeState: (next: ProjectsGoalsState) => void
  allTasks: Task[]
  todayStr: string
  initialGoalId?: string | null
  onOpenProjects: () => void
  onOpenProject?: (projectId: string) => void
  onFocusTask: (taskId: string) => void
  knowledgeState?: KnowledgeHubState
  onChangeKnowledgeState?: (next: KnowledgeHubState) => void
  onOpenKnowledgeNote?: (noteId: string) => void
}

interface GoalDraft {
  id?: string
  title: string
  description: string
  category: string
  targetDate: string
  status: GoalStatus
  hasMetric: boolean
  metricCurrent: string
  metricTarget: string
  metricUnit: string
}

export default function GoalsView({
  state,
  onChangeState,
  allTasks,
  todayStr,
  initialGoalId = null,
  onOpenProjects,
  onOpenProject,
  onFocusTask,
  knowledgeState,
  onChangeKnowledgeState,
  onOpenKnowledgeNote,
}: GoalsViewProps) {
  const [selectedGoalId, setSelectedGoalId] = useState<string | null>(initialGoalId)
  useEffect(() => {
    if (initialGoalId) {
      setSelectedGoalId(initialGoalId)
    }
  }, [initialGoalId])
  const [statusFilter, setStatusFilter] = useState<'all' | GoalStatus>('all')
  const [draft, setDraft] = useState<GoalDraft | null>(null)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [newMilestoneTitle, setNewMilestoneTitle] = useState('')
  const [newMilestoneDate, setNewMilestoneDate] = useState('')

  const dedupedTasks = useMemo(() => deduplicateTasks(allTasks), [allTasks])

  const filteredGoals = useMemo(
    () => state.goals.filter((g) => (statusFilter === 'all' ? true : g.status === statusFilter)),
    [state.goals, statusFilter]
  )

  const activeGoal = state.goals.find((g) => g.id === selectedGoalId) ?? null

  const openNewGoal = () => {
    setDraft({
      title: '',
      description: '',
      category: '',
      targetDate: '',
      status: 'active',
      hasMetric: false,
      metricCurrent: '0',
      metricTarget: '',
      metricUnit: '',
    })
  }

  const openEditGoal = (g: Goal) => {
    setDraft({
      id: g.id,
      title: g.title,
      description: g.description ?? '',
      category: g.category ?? '',
      targetDate: g.targetDate ?? '',
      status: g.status,
      hasMetric: Boolean(g.metric),
      metricCurrent: g.metric ? String(g.metric.current) : '0',
      metricTarget: g.metric ? String(g.metric.target) : '',
      metricUnit: g.metric ? g.metric.unit : '',
    })
  }

  const handleSaveGoal = (e: React.FormEvent) => {
    e.preventDefault()
    if (!draft || !draft.title.trim()) return
    const now = new Date().toISOString()
    const existing = draft.id ? state.goals.find((g) => g.id === draft.id) : undefined
    const metric = draft.hasMetric
      ? normalizeGoalMetric({
          current: Number(draft.metricCurrent || 0),
          target: Number(draft.metricTarget || 0),
          unit: draft.metricUnit,
        })
      : null
    const goal: Goal = {
      id: draft.id ?? generateEntityId('goal'),
      title: draft.title.trim(),
      description: draft.description.trim() || null,
      category: draft.category.trim() || null,
      targetDate: draft.targetDate || null,
      status: draft.status,
      metric,
      milestones: existing?.milestones ?? [],
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    }
    onChangeState(upsertGoal(state, goal))
    setDraft(null)
    if (!draft.id) setSelectedGoalId(goal.id)
  }

  const goalEditorRef = useRef<HTMLDivElement | null>(null)
  const goalEditTriggerRef = useRef<HTMLButtonElement | null>(null)
  const wasDraftOpenRef = useRef(false)
  useModalFocusTrap(Boolean(draft), goalEditorRef, () => setDraft(null))

  useEffect(() => {
    if (wasDraftOpenRef.current && !draft) {
      goalEditTriggerRef.current?.focus()
    }
    wasDraftOpenRef.current = Boolean(draft)
  }, [draft])

  const adjustMetric = (goal: Goal, delta: number) => {
    if (!goal.metric) return
    const nextCurrent = Math.max(0, Math.round((goal.metric.current + delta) * 100) / 100)
    onChangeState(upsertGoal(state, { ...goal, metric: { ...goal.metric, current: nextCurrent } }))
  }

  const handleAddMilestone = (e: React.FormEvent) => {
    e.preventDefault()
    if (!activeGoal || !newMilestoneTitle.trim()) return
    const ms: Milestone = {
      id: generateEntityId('ms'),
      title: newMilestoneTitle.trim(),
      description: null,
      targetDate: newMilestoneDate || null,
      completed: false,
      orderIndex: activeGoal.milestones.length,
      createdAt: new Date().toISOString(),
    }
    onChangeState(upsertGoal(state, { ...activeGoal, milestones: upsertMilestone(activeGoal.milestones, ms) }))
    setNewMilestoneTitle('')
    setNewMilestoneDate('')
  }

  if (activeGoal && !draft) {
    const summary = computeGoalProgress(activeGoal, state, dedupedTasks)
    const linkedProjects = state.projects.filter((p) => p.goalId === activeGoal.id)
    const linkedProjectIds = new Set(linkedProjects.map((p) => p.id))
    const nextTasks = dedupedTasks
      .filter((t) => !t.completed && state.taskProjectMap[t.id] && linkedProjectIds.has(state.taskProjectMap[t.id]))
      .slice(0, 8)

    return (
      <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-6 lg:px-8">
        <div className="max-w-4xl mx-auto space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <button
                type="button"
                onClick={() => setSelectedGoalId(null)}
                className="inline-flex items-center gap-1 text-xs font-medium text-landing-text-secondary hover:text-landing-text-primary mb-2"
              >
                <span className="material-symbols-outlined text-base" aria-hidden="true">arrow_back</span>
                All Goals
              </button>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl font-semibold tracking-tight text-landing-text-primary">
                  {activeGoal.title}
                </h1>
                <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-landing-inset border border-landing-border-subtle text-landing-text-secondary">
                  {GOAL_STATUS_LABELS[activeGoal.status]}
                </span>
              </div>
              {activeGoal.description && (
                <p className="text-sm text-landing-text-secondary mt-1.5">{activeGoal.description}</p>
              )}
              <div className="flex flex-wrap items-center gap-4 text-xs font-landing-mono text-landing-text-tertiary mt-2 tabular-nums">
                {activeGoal.category && <span className="font-landing-sans">Category: {activeGoal.category}</span>}
                {activeGoal.targetDate && <span>Target: {activeGoal.targetDate}</span>}
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Button ref={goalEditTriggerRef} size="xs" variant="secondary" onClick={() => openEditGoal(activeGoal)}>
                Edit
              </Button>
              <Button
                size="xs"
                variant="secondary"
                onClick={() =>
                  onChangeState(
                    upsertGoal(state, {
                      ...activeGoal,
                      status: activeGoal.status === 'completed' ? 'active' : 'completed',
                    })
                  )
                }
              >
                {activeGoal.status === 'completed' ? 'Reopen' : 'Mark Completed'}
              </Button>
              <Button size="xs" variant="danger" onClick={() => setConfirmDeleteId(activeGoal.id)}>
                Delete
              </Button>
            </div>
          </div>

          {/* Progress */}
          <Card className="p-4 sm:p-5 space-y-3">
            <h2 className="text-sm font-semibold text-landing-text-primary">Progress</h2>
            {activeGoal.metric ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-landing-mono tabular-nums text-landing-text-primary">
                    {activeGoal.metric.current} / {activeGoal.metric.target} {activeGoal.metric.unit}
                    {summary.metricPercent !== null ? ` (${summary.metricPercent}%)` : ''}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <Button size="xs" variant="secondary" onClick={() => adjustMetric(activeGoal, -1)}>
                      −1
                    </Button>
                    <Button size="xs" onClick={() => adjustMetric(activeGoal, 1)}>
                      +1
                    </Button>
                  </div>
                </div>
                <div className="h-2 rounded-full bg-landing-inset overflow-hidden">
                  <div
                    className="h-full bg-black dark:bg-white transition-all"
                    style={{ width: `${summary.metricPercent ?? 0}%` }}
                  />
                </div>
              </div>
            ) : (
              <p className="text-xs text-landing-text-secondary">
                No numeric metric configured. Progress is tracked via associated projects and milestones below.
              </p>
            )}
            <div className="grid grid-cols-3 gap-3 pt-2 text-xs border-t border-landing-border-subtle">
              <div>
                <div className="text-landing-text-tertiary">Projects</div>
                <div className="text-base font-semibold tabular-nums">
                  {summary.completedProjectCount}/{summary.linkedProjectCount}
                </div>
              </div>
              <div>
                <div className="text-landing-text-tertiary">Milestones</div>
                <div className="text-base font-semibold tabular-nums">
                  {summary.completedMilestones}/{summary.totalMilestones}
                </div>
              </div>
              <div>
                <div className="text-landing-text-tertiary">Linked Tasks Done</div>
                <div className="text-base font-semibold tabular-nums">
                  {summary.linkedTasksCompleted}/{summary.linkedTasksTotal}
                </div>
              </div>
            </div>
          </Card>

          {/* Contributing Projects */}
          <Card className="p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-landing-text-primary">Contributing Projects</h2>
              <Button size="xs" variant="secondary" onClick={onOpenProjects}>
                Open Projects
              </Button>
            </div>
            {linkedProjects.length === 0 ? (
              <p className="text-xs text-landing-text-secondary">
                No projects linked to this goal yet. Link a project from the Projects view to track its contribution here.
              </p>
            ) : (
              <div className="divide-y divide-landing-border-subtle">
                {linkedProjects.map((project) => {
                  const pProgress = computeProjectProgress(project, dedupedTasks, state.taskProjectMap, todayStr)
                  const pHealth = computeProjectHealth(project, dedupedTasks, state, todayStr)
                  return (
                    <div key={project.id} className="py-2.5 first:pt-0 last:pb-0 flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => (onOpenProject ? onOpenProject(project.id) : onOpenProjects())}
                            className="text-sm font-medium text-landing-text-primary hover:underline truncate text-left"
                          >
                            {project.name}
                          </button>
                          <span className="text-[11px] px-2 py-0.5 rounded-full bg-landing-inset border border-landing-border-subtle text-landing-text-secondary">
                            {PROJECT_STATUS_LABELS[project.status]}
                          </span>
                          <span className="text-[11px] px-2 py-0.5 rounded-full bg-landing-inset border border-landing-border-subtle text-landing-text-secondary">
                            {pHealth.label}
                          </span>
                        </div>
                        {pHealth.reasons.length > 0 && (
                          <p className="text-xs text-landing-text-tertiary mt-0.5">{pHealth.reasons[0]}</p>
                        )}
                      </div>
                      <div className="text-xs font-landing-mono tabular-nums text-landing-text-secondary shrink-0">
                        {pProgress.completedTasks}/{pProgress.totalTasks} tasks · {pProgress.milestonesCompleted}/{pProgress.milestonesTotal} milestones
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </Card>

          {/* Milestones */}
          <Card className="p-4 sm:p-5 space-y-3">
            <h2 className="text-sm font-semibold text-landing-text-primary">Goal Milestones</h2>
            <form onSubmit={handleAddMilestone} className="flex flex-wrap sm:flex-nowrap gap-2">
              <input
                type="text"
                value={newMilestoneTitle}
                onChange={(e) => setNewMilestoneTitle(e.target.value)}
                placeholder="Add a milestone..."
                aria-label="New goal milestone title"
                className="flex-1 min-w-[160px] px-3 py-1.5 text-sm rounded-landing-control bg-landing-inset border border-landing-border-subtle text-landing-text-primary"
              />
              <input
                type="date"
                value={newMilestoneDate}
                onChange={(e) => setNewMilestoneDate(e.target.value)}
                aria-label="Goal milestone target date"
                className="px-2.5 py-1.5 text-sm rounded-landing-control bg-landing-inset border border-landing-border-subtle text-landing-text-primary"
              />
              <Button type="submit" size="sm" variant="secondary">
                Add
              </Button>
            </form>
            {knowledgeState && onChangeKnowledgeState && (
              <div className="mb-4">
                <ContextualNotesSection
                  entityType="goal"
                  entityId={activeGoal.id}
                  knowledgeState={knowledgeState}
                  onChangeKnowledgeState={onChangeKnowledgeState}
                  onOpenNote={(noteId) => onOpenKnowledgeNote?.(noteId)}
                />
              </div>
            )}
            {activeGoal.milestones.length === 0 ? (
              <p className="text-xs text-landing-text-secondary">No milestones added yet.</p>
            ) : (
              <ul className="divide-y divide-landing-border-subtle">
                {activeGoal.milestones.map((ms) => (
                  <li key={ms.id} className="flex items-center gap-3 py-2">
                    <Checkbox
                      checked={ms.completed}
                      onCheckedChange={() =>
                        onChangeState(
                          upsertGoal(state, {
                            ...activeGoal,
                            milestones: upsertMilestone(activeGoal.milestones, { ...ms, completed: !ms.completed }),
                          })
                        )
                      }
                      aria-label={`Mark milestone "${ms.title}" as ${ms.completed ? 'incomplete' : 'complete'}`}
                    />
                    <span className={`flex-1 text-sm ${ms.completed ? 'line-through text-landing-text-tertiary' : 'text-landing-text-primary'}`}>
                      {ms.title}
                    </span>
                    {ms.targetDate && (
                      <span className="text-xs font-landing-mono text-landing-text-tertiary tabular-nums">
                        {ms.targetDate}
                      </span>
                    )}
                    <IconButton
                      size="sm"
                      aria-label={`Delete milestone ${ms.title}`}
                      onClick={() =>
                        onChangeState(
                          upsertGoal(state, {
                            ...activeGoal,
                            milestones: deleteMilestone(activeGoal.milestones, ms.id),
                          })
                        )
                      }
                    >
                      <span className="material-symbols-outlined text-base" aria-hidden="true">delete</span>
                    </IconButton>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {/* Linked Projects & Next Actionable Tasks */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Card className="p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-landing-text-primary">Associated Projects</h2>
                <Button size="xs" variant="ghost" onClick={onOpenProjects}>
                  Open Projects
                </Button>
              </div>
              {linkedProjects.length === 0 ? (
                <p className="text-xs text-landing-text-secondary">
                  Link a project to this goal from the Projects view.
                </p>
              ) : (
                <ul className="space-y-1.5 text-sm">
                  {linkedProjects.map((p) => (
                    <li key={p.id} className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => (onOpenProject ? onOpenProject(p.id) : onOpenProjects())}
                        className="truncate text-left hover:underline text-landing-text-primary"
                      >
                        {p.name}
                      </button>
                      <span className="text-xs text-landing-text-tertiary">{p.status}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <Card className="p-4 space-y-2.5">
              <h2 className="text-sm font-semibold text-landing-text-primary">Next Actionable Tasks</h2>
              {nextTasks.length === 0 ? (
                <p className="text-xs text-landing-text-secondary">
                  No open tasks in linked projects right now.
                </p>
              ) : (
                <ul className="space-y-1.5">
                  {nextTasks.map((t) => (
                    <li key={t.id} className="flex items-center justify-between gap-2 text-xs">
                      <span className={`truncate ${t.date < todayStr ? 'font-medium' : ''}`}>
                        {t.title}
                      </span>
                      <Button size="xs" variant="ghost" onClick={() => onFocusTask(t.id)}>
                        Focus
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        </div>

        {confirmDeleteId && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-goal-title"
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          >
            <Card className="w-full max-w-md p-5 space-y-4">
              <h2 id="delete-goal-title" className="text-base font-semibold text-landing-text-primary">
                Delete goal?
              </h2>
              <p className="text-sm text-landing-text-secondary">
                Deleting this goal will unlink any associated projects without deleting those projects or tasks.
              </p>
              <div className="flex justify-end gap-2">
                <Button size="sm" variant="secondary" onClick={() => setConfirmDeleteId(null)}>
                  Cancel
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  onClick={() => {
                    onChangeState(deleteGoalSafe(state, confirmDeleteId))
                    setConfirmDeleteId(null)
                    setSelectedGoalId(null)
                  }}
                >
                  Delete Goal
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
            <h1 className="text-xl font-semibold tracking-tight text-landing-text-primary">Goals</h1>
            <p className="text-xs text-landing-text-secondary mt-0.5">
              Define outcomes with measurable targets and connect them to projects.
            </p>
          </div>
          <Button size="sm" onClick={openNewGoal}>
            + New Goal
          </Button>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | GoalStatus)}
            aria-label="Filter goals by status"
            className="px-2.5 py-1.5 text-sm rounded-landing-control bg-landing-card border border-landing-border-subtle text-landing-text-primary"
          >
            <option value="all">All statuses</option>
            {(Object.keys(GOAL_STATUS_LABELS) as GoalStatus[]).map((s) => (
              <option key={s} value={s}>{GOAL_STATUS_LABELS[s]}</option>
            ))}
          </select>
        </div>

        {filteredGoals.length === 0 ? (
          <Card className="p-8 text-center space-y-3">
            <p className="text-sm font-medium text-landing-text-primary">
              {state.goals.length === 0 ? 'No goals yet' : 'No matching goals'}
            </p>
            <p className="text-xs text-landing-text-secondary">
              Create a goal to connect your projects and track real numeric targets like books read or problems solved.
            </p>
            {state.goals.length === 0 && (
              <Button size="sm" onClick={openNewGoal}>
                Create your first goal
              </Button>
            )}
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredGoals.map((goal) => {
              const summary = computeGoalProgress(goal, state, dedupedTasks)
              return (
                <Card key={goal.id} className="p-4 sm:p-5 flex flex-col gap-3">
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedGoalId(goal.id)}
                      className="min-w-0 text-left flex-1 group"
                    >
                      <h2 className="text-sm font-semibold text-landing-text-primary truncate group-hover:underline">
                        {goal.title}
                      </h2>
                      {goal.category && (
                        <span className="text-[11px] text-landing-text-tertiary">{goal.category}</span>
                      )}
                    </button>
                    <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-landing-inset border border-landing-border-subtle text-landing-text-secondary shrink-0">
                      {GOAL_STATUS_LABELS[goal.status]}
                    </span>
                  </div>

                  {goal.metric && (
                    <div className="space-y-1.5">
                      <div className="flex justify-between text-xs font-landing-mono tabular-nums text-landing-text-secondary">
                        <span>{goal.metric.current} / {goal.metric.target} {goal.metric.unit}</span>
                        <span>{summary.metricPercent}%</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-landing-inset overflow-hidden">
                        <div
                          className="h-full bg-black dark:bg-white transition-all"
                          style={{ width: `${summary.metricPercent ?? 0}%` }}
                        />
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-landing-text-tertiary pt-1 border-t border-landing-border-subtle">
                    <span className="tabular-nums">
                      {summary.linkedProjectCount} {summary.linkedProjectCount === 1 ? 'project' : 'projects'} · Milestones {summary.completedMilestones}/{summary.totalMilestones}
                    </span>
                    {goal.targetDate && <span className="font-landing-mono tabular-nums">Due {goal.targetDate}</span>}
                  </div>
                </Card>
              )
            })}
          </div>
        )}

        {/* Create / Edit Goal Modal */}
        {draft && (
          <div
            ref={goalEditorRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="goal-editor-title"
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto"
          >
            <Card className="w-full max-w-lg p-5 space-y-4">
              <h2 id="goal-editor-title" className="text-base font-semibold text-landing-text-primary">
                {draft.id ? 'Edit Goal' : 'New Goal'}
              </h2>
              <form onSubmit={handleSaveGoal} className="space-y-3">
                <div>
                  <label htmlFor="goal-edit-title" className="block text-xs font-medium text-landing-text-secondary mb-1">
                    Goal title
                  </label>
                  <input
                    id="goal-edit-title"
                    type="text"
                    required
                    value={draft.title}
                    onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                    className="w-full px-3 py-1.5 text-sm rounded-landing-control bg-landing-inset border border-landing-border-subtle text-landing-text-primary"
                  />
                </div>
                <div>
                  <label htmlFor="goal-edit-description" className="block text-xs font-medium text-landing-text-secondary mb-1">
                    Description
                  </label>
                  <textarea
                    id="goal-edit-description"
                    rows={2}
                    value={draft.description}
                    onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                    className="w-full px-3 py-1.5 text-sm rounded-landing-control bg-landing-inset border border-landing-border-subtle text-landing-text-primary"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="goal-edit-category" className="block text-xs font-medium text-landing-text-secondary mb-1">
                      Category (optional)
                    </label>
                    <input
                      id="goal-edit-category"
                      type="text"
                      value={draft.category}
                      onChange={(e) => setDraft({ ...draft, category: e.target.value })}
                      placeholder="Career, Learning..."
                      className="w-full px-3 py-1.5 text-sm rounded-landing-control bg-landing-inset border border-landing-border-subtle text-landing-text-primary"
                    />
                  </div>
                  <div>
                    <label htmlFor="goal-edit-target-date" className="block text-xs font-medium text-landing-text-secondary mb-1">
                      Target date (optional)
                    </label>
                    <input
                      id="goal-edit-target-date"
                      type="date"
                      value={draft.targetDate}
                      onChange={(e) => setDraft({ ...draft, targetDate: e.target.value })}
                      className="w-full px-2.5 py-1.5 text-sm rounded-landing-control bg-landing-inset border border-landing-border-subtle text-landing-text-primary"
                    />
                  </div>
                </div>
                <div>
                  <label htmlFor="goal-edit-status" className="block text-xs font-medium text-landing-text-secondary mb-1">
                    Status
                  </label>
                  <select
                    id="goal-edit-status"
                    value={draft.status}
                    onChange={(e) => setDraft({ ...draft, status: e.target.value as GoalStatus })}
                    className="w-full px-2.5 py-1.5 text-sm rounded-landing-control bg-landing-inset border border-landing-border-subtle text-landing-text-primary"
                  >
                    {(Object.keys(GOAL_STATUS_LABELS) as GoalStatus[]).map((s) => (
                      <option key={s} value={s}>{GOAL_STATUS_LABELS[s]}</option>
                    ))}
                  </select>
                </div>
                <label className="flex items-center gap-2 text-xs text-landing-text-primary pt-1">
                  <Checkbox
                    checked={draft.hasMetric}
                    onCheckedChange={(checked) => setDraft({ ...draft, hasMetric: checked })}
                  />
                  Track a measurable numeric target
                </label>
                {draft.hasMetric && (
                  <div className="grid grid-cols-3 gap-2">
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={draft.metricCurrent}
                      onChange={(e) => setDraft({ ...draft, metricCurrent: e.target.value })}
                      placeholder="Current"
                      aria-label="Current metric value"
                      className="px-2.5 py-1.5 text-sm rounded-landing-control bg-landing-inset border border-landing-border-subtle text-landing-text-primary"
                    />
                    <input
                      type="number"
                      min="0.01"
                      step="any"
                      required
                      value={draft.metricTarget}
                      onChange={(e) => setDraft({ ...draft, metricTarget: e.target.value })}
                      placeholder="Target"
                      aria-label="Target metric value"
                      className="px-2.5 py-1.5 text-sm rounded-landing-control bg-landing-inset border border-landing-border-subtle text-landing-text-primary"
                    />
                    <input
                      type="text"
                      required
                      value={draft.metricUnit}
                      onChange={(e) => setDraft({ ...draft, metricUnit: e.target.value })}
                      placeholder="Unit (e.g. books)"
                      aria-label="Metric unit"
                      className="px-2.5 py-1.5 text-sm rounded-landing-control bg-landing-inset border border-landing-border-subtle text-landing-text-primary"
                    />
                  </div>
                )}
                <div className="flex justify-end gap-2 pt-2">
                  <Button type="button" size="sm" variant="secondary" onClick={() => setDraft(null)}>
                    Cancel
                  </Button>
                  <Button type="submit" size="sm">
                    {draft.id ? 'Save Changes' : 'Create Goal'}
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
