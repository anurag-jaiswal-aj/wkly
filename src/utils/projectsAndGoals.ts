import type { Task } from '@/types'

export type ProjectStatus = 'not_started' | 'active' | 'completed' | 'archived'
export type GoalStatus = 'active' | 'paused' | 'completed' | 'archived'

export const PROJECT_STATUS_LABELS: Record<ProjectStatus, string> = {
  not_started: 'Not started',
  active: 'Active',
  completed: 'Completed',
  archived: 'Archived',
}

export const GOAL_STATUS_LABELS: Record<GoalStatus, string> = {
  active: 'Active',
  paused: 'Paused',
  completed: 'Completed',
  archived: 'Archived',
}

export const PROJECT_SWATCHES = [
  { id: 'ink', label: 'Ink', className: 'bg-neutral-900 dark:bg-neutral-100' },
  { id: 'slate', label: 'Graphite', className: 'bg-neutral-600 dark:bg-neutral-400' },
  { id: 'stone', label: 'Stone', className: 'bg-stone-500 dark:bg-stone-400' },
  { id: 'ash', label: 'Ash', className: 'bg-zinc-400 dark:bg-zinc-500' },
] as const

export type ProjectSwatchId = (typeof PROJECT_SWATCHES)[number]['id']

export interface Milestone {
  id: string
  title: string
  description: string | null
  targetDate: string | null
  completed: boolean
  orderIndex: number
  createdAt: string
}

export interface Project {
  id: string
  name: string
  description: string | null
  swatch: ProjectSwatchId
  startDate: string
  targetDate: string | null
  status: ProjectStatus
  goalId: string | null
  milestones: Milestone[]
  createdAt: string
  updatedAt: string
}

export interface GoalMetric {
  current: number
  target: number
  unit: string
}

export interface Goal {
  id: string
  title: string
  description: string | null
  category: string | null
  targetDate: string | null
  status: GoalStatus
  metric: GoalMetric | null
  milestones: Milestone[]
  createdAt: string
  updatedAt: string
}

export interface ProjectsGoalsState {
  schemaVersion: 1
  projects: Project[]
  goals: Goal[]
  taskProjectMap: Record<string, string>
  taskDependencies?: Record<string, string[]>
}

export const PROJECTS_GOALS_SCHEMA_VERSION = 1

export function getProjectsGoalsStorageKey(userId: string | null | undefined): string | null {
  if (!userId || !userId.trim()) return null
  return `wkly_projects_goals_${userId.trim()}`
}

export function createEmptyProjectsGoalsState(): ProjectsGoalsState {
  return {
    schemaVersion: PROJECTS_GOALS_SCHEMA_VERSION,
    projects: [],
    goals: [],
    taskProjectMap: {},
  }
}

export function generateEntityId(prefix: 'proj' | 'goal' | 'ms'): string {
  const rand = Math.random().toString(36).slice(2, 8)
  return `${prefix}_${Date.now().toString(36)}_${rand}`
}

const VALID_PROJECT_STATUSES = new Set<ProjectStatus>(['not_started', 'active', 'completed', 'archived'])
const VALID_GOAL_STATUSES = new Set<GoalStatus>(['active', 'paused', 'completed', 'archived'])
const VALID_SWATCHES = new Set<ProjectSwatchId>(PROJECT_SWATCHES.map((s) => s.id))
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

export function isValidIsoDate(value: string | null | undefined): boolean {
  if (!value || !DATE_RE.test(value)) return false
  const parsed = new Date(`${value}T00:00:00Z`)
  if (Number.isNaN(parsed.getTime())) return false
  return parsed.toISOString().slice(0, 10) === value
}

export function normalizeDate(value: string | null | undefined): string | null {
  if (!value) return null
  const trimmed = value.trim()
  return isValidIsoDate(trimmed) ? trimmed : null
}

export function normalizeGoalMetric(metric: GoalMetric | null | undefined): GoalMetric | null {
  if (!metric) return null
  const current = Number(metric.current)
  const target = Number(metric.target)
  const unit = typeof metric.unit === 'string' ? metric.unit.trim() : ''
  if (!Number.isFinite(current) || !Number.isFinite(target) || target <= 0 || current < 0 || !unit) {
    return null
  }
  return {
    current: Math.round(current * 100) / 100,
    target: Math.round(target * 100) / 100,
    unit,
  }
}

const UNSAFE_MAP_KEYS = new Set(['__proto__', 'constructor', 'prototype'])

function sanitizeMilestonesWithStats(raw: unknown): { milestones: Milestone[]; invalidCount: number } {
  if (!Array.isArray(raw)) {
    return { milestones: [], invalidCount: raw !== undefined ? 1 : 0 }
  }
  const result: Milestone[] = []
  const seenIds = new Set<string>()
  let invalidCount = 0
  for (let i = 0; i < raw.length; i++) {
    const item = raw[i]
    if (!item || typeof item !== 'object') {
      invalidCount++
      continue
    }
    const rec = item as Partial<Milestone>
    if (typeof rec.id !== 'string' || !rec.id.trim() || seenIds.has(rec.id)) {
      invalidCount++
      continue
    }
    if (typeof rec.title !== 'string' || !rec.title.trim()) {
      invalidCount++
      continue
    }
    seenIds.add(rec.id)
    result.push({
      id: rec.id,
      title: rec.title.trim(),
      description: typeof rec.description === 'string' && rec.description.trim() ? rec.description.trim() : null,
      targetDate: normalizeDate(rec.targetDate),
      completed: Boolean(rec.completed),
      orderIndex: typeof rec.orderIndex === 'number' && Number.isFinite(rec.orderIndex) ? rec.orderIndex : i,
      createdAt: typeof rec.createdAt === 'string' ? rec.createdAt : new Date().toISOString(),
    })
  }
  return {
    milestones: result.sort((a, b) => a.orderIndex - b.orderIndex),
    invalidCount,
  }
}

export function sanitizeProjectsGoalsState(raw: unknown): {
  state: ProjectsGoalsState
  invalidRecordCount: number
} {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { state: createEmptyProjectsGoalsState(), invalidRecordCount: raw !== undefined ? 1 : 0 }
  }
  const parsed = raw as Partial<ProjectsGoalsState>
  let invalidRecordCount = 0

  const projects: Project[] = []
  const seenProjectIds = new Set<string>()
  if (Array.isArray(parsed.projects)) {
    for (const item of parsed.projects) {
      if (!item || typeof item !== 'object') {
        invalidRecordCount++
        continue
      }
      const p = item as Partial<Project>
      if (
        typeof p.id !== 'string' ||
        !p.id.trim() ||
        seenProjectIds.has(p.id) ||
        typeof p.name !== 'string' ||
        !p.name.trim()
      ) {
        invalidRecordCount++
        continue
      }
      seenProjectIds.add(p.id)
      const startDate = normalizeDate(p.startDate) ?? new Date().toISOString().slice(0, 10)
      const ms = sanitizeMilestonesWithStats(p.milestones)
      invalidRecordCount += ms.invalidCount
      projects.push({
        id: p.id,
        name: p.name.trim(),
        description: typeof p.description === 'string' && p.description.trim() ? p.description.trim() : null,
        swatch: p.swatch && VALID_SWATCHES.has(p.swatch) ? p.swatch : 'ink',
        startDate,
        targetDate: normalizeDate(p.targetDate),
        status: p.status && VALID_PROJECT_STATUSES.has(p.status) ? p.status : 'active',
        goalId: typeof p.goalId === 'string' && p.goalId.trim() ? p.goalId : null,
        milestones: ms.milestones,
        createdAt: typeof p.createdAt === 'string' ? p.createdAt : new Date().toISOString(),
        updatedAt: typeof p.updatedAt === 'string' ? p.updatedAt : new Date().toISOString(),
      })
    }
  } else if (parsed.projects !== undefined) {
    invalidRecordCount++
  }

  const validProjectIds = new Set(projects.map((p) => p.id))
  const goals: Goal[] = []
  const seenGoalIds = new Set<string>()
  if (Array.isArray(parsed.goals)) {
    for (const item of parsed.goals) {
      if (!item || typeof item !== 'object') {
        invalidRecordCount++
        continue
      }
      const g = item as Partial<Goal>
      if (
        typeof g.id !== 'string' ||
        !g.id.trim() ||
        seenGoalIds.has(g.id) ||
        typeof g.title !== 'string' ||
        !g.title.trim()
      ) {
        invalidRecordCount++
        continue
      }
      seenGoalIds.add(g.id)
      const ms = sanitizeMilestonesWithStats(g.milestones)
      invalidRecordCount += ms.invalidCount
      goals.push({
        id: g.id,
        title: g.title.trim(),
        description: typeof g.description === 'string' && g.description.trim() ? g.description.trim() : null,
        category: typeof g.category === 'string' && g.category.trim() ? g.category.trim() : null,
        targetDate: normalizeDate(g.targetDate),
        status: g.status && VALID_GOAL_STATUSES.has(g.status) ? g.status : 'active',
        metric: normalizeGoalMetric(g.metric),
        milestones: ms.milestones,
        createdAt: typeof g.createdAt === 'string' ? g.createdAt : new Date().toISOString(),
        updatedAt: typeof g.updatedAt === 'string' ? g.updatedAt : new Date().toISOString(),
      })
    }
  } else if (parsed.goals !== undefined) {
    invalidRecordCount++
  }

  const validGoalIds = new Set(goals.map((g) => g.id))
  for (const p of projects) {
    if (p.goalId && !validGoalIds.has(p.goalId)) {
      p.goalId = null
      invalidRecordCount++
    }
  }

  const taskProjectMap: Record<string, string> = {}
  if (parsed.taskProjectMap && typeof parsed.taskProjectMap === 'object' && !Array.isArray(parsed.taskProjectMap)) {
    for (const [taskId, projectId] of Object.entries(parsed.taskProjectMap)) {
      if (
        taskId.length > 0 &&
        !UNSAFE_MAP_KEYS.has(taskId) &&
        typeof projectId === 'string' &&
        validProjectIds.has(projectId)
      ) {
        taskProjectMap[taskId] = projectId
      } else {
        invalidRecordCount++
      }
    }
  } else if (parsed.taskProjectMap !== undefined) {
    invalidRecordCount++
  }

  const taskDependencies: Record<string, string[]> = {}
  if (parsed.taskDependencies && typeof parsed.taskDependencies === 'object' && !Array.isArray(parsed.taskDependencies)) {
    for (const [taskId, rawDeps] of Object.entries(parsed.taskDependencies)) {
      if (
        typeof taskId !== 'string' ||
        !taskId.trim() ||
        UNSAFE_MAP_KEYS.has(taskId) ||
        !Array.isArray(rawDeps)
      ) {
        invalidRecordCount++
        continue
      }
      const cleanDeps: string[] = []
      const seenDeps = new Set<string>()
      for (const dep of rawDeps) {
        if (
          typeof dep === 'string' &&
          dep.trim() &&
          dep !== taskId &&
          !UNSAFE_MAP_KEYS.has(dep) &&
          !seenDeps.has(dep)
        ) {
          seenDeps.add(dep)
          cleanDeps.push(dep)
        } else {
          invalidRecordCount++
        }
      }
      if (cleanDeps.length > 0) {
        taskDependencies[taskId] = cleanDeps
      }
    }
  } else if (parsed.taskDependencies !== undefined) {
    invalidRecordCount++
  }

  return {
    state: {
      schemaVersion: PROJECTS_GOALS_SCHEMA_VERSION,
      projects,
      goals,
      taskProjectMap,
      ...(Object.keys(taskDependencies).length > 0 ? { taskDependencies } : {}),
    },
    invalidRecordCount,
  }
}

export function loadProjectsGoalsState(
  storage: Pick<Storage, 'getItem'> | null,
  storageKey: string | null
): ProjectsGoalsState {
  if (!storage || !storageKey) return createEmptyProjectsGoalsState()
  try {
    const raw = storage.getItem(storageKey)
    if (!raw) return createEmptyProjectsGoalsState()
    return sanitizeProjectsGoalsState(JSON.parse(raw)).state
  } catch {
    return createEmptyProjectsGoalsState()
  }
}

export function saveProjectsGoalsState(
  storage: Pick<Storage, 'setItem'> | null,
  storageKey: string | null,
  state: ProjectsGoalsState
): void {
  if (!storage || !storageKey) return
  try {
    storage.setItem(storageKey, JSON.stringify(state))
  } catch {
    // Ignore storage quota or private-mode errors safely
  }
}

export function upsertProject(state: ProjectsGoalsState, project: Project): ProjectsGoalsState {
  const existingIdx = state.projects.findIndex((p) => p.id === project.id)
  const sanitized: Project = {
    ...project,
    name: project.name.trim(),
    description: project.description?.trim() || null,
    targetDate: normalizeDate(project.targetDate),
    goalId: project.goalId && state.goals.some((g) => g.id === project.goalId) ? project.goalId : null,
    updatedAt: new Date().toISOString(),
  }
  const projects =
    existingIdx >= 0
      ? state.projects.map((p, idx) => (idx === existingIdx ? sanitized : p))
      : [...state.projects, sanitized]
  return { ...state, projects }
}

/**
 * Safe deletion: removes the project and unassigns all associated tasks from `taskProjectMap`
 * WITHOUT deleting any task records.
 */
export function deleteProjectSafe(state: ProjectsGoalsState, projectId: string): ProjectsGoalsState {
  const nextMap: Record<string, string> = {}
  for (const [taskId, mappedProjId] of Object.entries(state.taskProjectMap)) {
    if (mappedProjId !== projectId) {
      nextMap[taskId] = mappedProjId
    }
  }
  return {
    ...state,
    projects: state.projects.filter((p) => p.id !== projectId),
    taskProjectMap: nextMap,
  }
}

export function assignTaskToProject(
  state: ProjectsGoalsState,
  taskId: string,
  projectId: string | null
): ProjectsGoalsState {
  const nextMap = { ...state.taskProjectMap }
  if (!projectId) {
    delete nextMap[taskId]
    return { ...state, taskProjectMap: nextMap }
  }
  if (!state.projects.some((p) => p.id === projectId)) {
    return state
  }
  nextMap[taskId] = projectId
  return { ...state, taskProjectMap: nextMap }
}

export function upsertGoal(state: ProjectsGoalsState, goal: Goal): ProjectsGoalsState {
  const existingIdx = state.goals.findIndex((g) => g.id === goal.id)
  const sanitized: Goal = {
    ...goal,
    title: goal.title.trim(),
    description: goal.description?.trim() || null,
    category: goal.category?.trim() || null,
    targetDate: normalizeDate(goal.targetDate),
    metric: normalizeGoalMetric(goal.metric),
    updatedAt: new Date().toISOString(),
  }
  const goals =
    existingIdx >= 0
      ? state.goals.map((g, idx) => (idx === existingIdx ? sanitized : g))
      : [...state.goals, sanitized]
  return { ...state, goals }
}

/**
 * Safe deletion: removes the goal and clears `goalId` on any associated projects.
 */
export function deleteGoalSafe(state: ProjectsGoalsState, goalId: string): ProjectsGoalsState {
  return {
    ...state,
    goals: state.goals.filter((g) => g.id !== goalId),
    projects: state.projects.map((p) => (p.goalId === goalId ? { ...p, goalId: null } : p)),
  }
}

export function upsertMilestone(milestones: Milestone[], milestone: Milestone): Milestone[] {
  const idx = milestones.findIndex((m) => m.id === milestone.id)
  const next =
    idx >= 0
      ? milestones.map((m, i) => (i === idx ? milestone : m))
      : [...milestones, milestone]
  return next.sort((a, b) => a.orderIndex - b.orderIndex)
}

export function deleteMilestone(milestones: Milestone[], milestoneId: string): Milestone[] {
  return milestones
    .filter((m) => m.id !== milestoneId)
    .map((m, idx) => ({ ...m, orderIndex: idx }))
}

export interface ProjectProgress {
  totalTasks: number
  completedTasks: number
  remainingTasks: number
  overdueTasks: number
  completionPercent: number
  milestonesTotal: number
  milestonesCompleted: number
}

export function deduplicateTasks(tasks: Task[]): Task[] {
  const seen = new Set<string>()
  const out: Task[] = []
  for (const t of tasks) {
    if (seen.has(t.id)) continue
    seen.add(t.id)
    out.push(t)
  }
  return out
}

export function getTasksForProject(
  projectId: string,
  allTasks: Task[],
  taskProjectMap: Record<string, string>
): Task[] {
  return deduplicateTasks(allTasks).filter((t) => taskProjectMap[t.id] === projectId)
}

export function computeProjectProgress(
  project: Project,
  allTasks: Task[],
  taskProjectMap: Record<string, string>,
  todayStr: string
): ProjectProgress {
  const linked = getTasksForProject(project.id, allTasks, taskProjectMap)
  const completedTasks = linked.filter((t) => t.completed).length
  const totalTasks = linked.length
  const remainingTasks = totalTasks - completedTasks
  const overdueTasks = linked.filter((t) => !t.completed && Boolean(t.date) && t.date < todayStr).length
  const completionPercent = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0
  const milestonesTotal = project.milestones.length
  const milestonesCompleted = project.milestones.filter((m) => m.completed).length
  return {
    totalTasks,
    completedTasks,
    remainingTasks,
    overdueTasks,
    completionPercent,
    milestonesTotal,
    milestonesCompleted,
  }
}

export interface GoalProgressSummary {
  linkedProjectCount: number
  completedProjectCount: number
  totalMilestones: number
  completedMilestones: number
  metricPercent: number | null
  linkedTasksTotal: number
  linkedTasksCompleted: number
}

export function computeGoalProgress(
  goal: Goal,
  state: ProjectsGoalsState,
  allTasks: Task[]
): GoalProgressSummary {
  const linkedProjects = state.projects.filter((p) => p.goalId === goal.id)
  const completedProjectCount = linkedProjects.filter((p) => p.status === 'completed').length
  const deduped = deduplicateTasks(allTasks)
  const linkedProjectIds = new Set(linkedProjects.map((p) => p.id))
  const linkedTasks = deduped.filter((t) => {
    const pid = state.taskProjectMap[t.id]
    return pid ? linkedProjectIds.has(pid) : false
  })
  const metricPercent = goal.metric
    ? Math.min(100, Math.round((goal.metric.current / goal.metric.target) * 100))
    : null
  return {
    linkedProjectCount: linkedProjects.length,
    completedProjectCount,
    totalMilestones: goal.milestones.length,
    completedMilestones: goal.milestones.filter((m) => m.completed).length,
    metricPercent,
    linkedTasksTotal: linkedTasks.length,
    linkedTasksCompleted: linkedTasks.filter((t) => t.completed).length,
  }
}

export function getProjectSwatchClass(swatch: ProjectSwatchId): string {
  return PROJECT_SWATCHES.find((s) => s.id === swatch)?.className ?? PROJECT_SWATCHES[0].className
}

// ─────────────────────────────────────────────────────────────────────────────
// M153 — Reusable Project Templates (relative dates, never stale)
// ─────────────────────────────────────────────────────────────────────────────

export interface ProjectTemplateMilestone {
  title: string
  description: string | null
  relativeDayOffset: number
}

export interface ProjectTemplateTask {
  title: string
  description: string | null
  priority: 'low' | 'medium' | 'high' | null
  relativeDayOffset: number
}

export interface ProjectTemplate {
  id: string
  name: string
  description: string
  swatch: ProjectSwatchId
  durationDays: number
  milestones: ProjectTemplateMilestone[]
  tasks: ProjectTemplateTask[]
}

export const DEFAULT_PROJECT_TEMPLATES: ProjectTemplate[] = [
  {
    id: 'tpl_proj_launch',
    name: 'Product Launch',
    description: 'Plan, build, verify, and ship a release from kickoff to announcement.',
    swatch: 'ink',
    durationDays: 21,
    milestones: [
      { title: 'Scope locked', description: 'Finalize requirements and success criteria.', relativeDayOffset: 3 },
      { title: 'Beta ready', description: 'Core functionality complete for internal testing.', relativeDayOffset: 14 },
      { title: 'Launch day', description: 'Release shipped and verified.', relativeDayOffset: 21 },
    ],
    tasks: [
      { title: 'Define launch scope and owners', description: null, priority: 'high', relativeDayOffset: 1 },
      { title: 'Build core deliverable', description: null, priority: 'high', relativeDayOffset: 7 },
      { title: 'Run QA and regression checks', description: null, priority: 'high', relativeDayOffset: 15 },
      { title: 'Prepare release notes and announcement', description: null, priority: 'medium', relativeDayOffset: 18 },
      { title: 'Post-launch monitoring check', description: null, priority: 'low', relativeDayOffset: 21 },
    ],
  },
  {
    id: 'tpl_proj_study',
    name: 'Study Sprint',
    description: 'Structured two-week preparation plan for an exam or technical topic.',
    swatch: 'slate',
    durationDays: 14,
    milestones: [
      { title: 'Syllabus mapped', description: 'All core topics prioritized.', relativeDayOffset: 2 },
      { title: 'First pass complete', description: 'Notes and summaries finished.', relativeDayOffset: 9 },
      { title: 'Mock review complete', description: 'Practice tests reviewed.', relativeDayOffset: 13 },
    ],
    tasks: [
      { title: 'Audit topics and identify weak areas', description: null, priority: 'high', relativeDayOffset: 1 },
      { title: 'Summarize core concepts', description: null, priority: 'medium', relativeDayOffset: 5 },
      { title: 'Complete timed practice problems', description: null, priority: 'high', relativeDayOffset: 10 },
      { title: 'Review mistakes and final notes', description: null, priority: 'medium', relativeDayOffset: 13 },
    ],
  },
  {
    id: 'tpl_proj_portfolio',
    name: 'Portfolio Project',
    description: 'Take a personal build from concept through documentation and deployment.',
    swatch: 'stone',
    durationDays: 28,
    milestones: [
      { title: 'Architecture sketched', description: 'Core user flow and stack chosen.', relativeDayOffset: 4 },
      { title: 'MVP working', description: 'Primary workflow runs end-to-end.', relativeDayOffset: 18 },
      { title: 'Published & documented', description: 'Live demo and README complete.', relativeDayOffset: 28 },
    ],
    tasks: [
      { title: 'Write problem statement and MVP scope', description: null, priority: 'medium', relativeDayOffset: 2 },
      { title: 'Implement core feature flow', description: null, priority: 'high', relativeDayOffset: 12 },
      { title: 'Polish responsive UI and accessibility', description: null, priority: 'medium', relativeDayOffset: 22 },
      { title: 'Write README and capture screenshots', description: null, priority: 'low', relativeDayOffset: 26 },
    ],
  },
]

export function addDaysIso(baseIso: string, days: number): string {
  const safeBase = normalizeDate(baseIso) ?? new Date().toISOString().slice(0, 10)
  const d = new Date(`${safeBase}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + Math.round(days))
  return d.toISOString().slice(0, 10)
}

export interface ProjectTemplateInstantiationPlan {
  project: Project
  tasks: {
    title: string
    description: string | null
    priority: 'low' | 'medium' | 'high' | null
    date: string
  }[]
}

export function buildProjectFromTemplate(
  template: ProjectTemplate,
  options: {
    startDate: string
    name?: string
    targetDate?: string | null
    goalId?: string | null
  }
): ProjectTemplateInstantiationPlan {
  const now = new Date().toISOString()
  const safeStart = normalizeDate(options.startDate) ?? now.slice(0, 10)
  const computedTarget =
    options.targetDate !== undefined
      ? normalizeDate(options.targetDate)
      : addDaysIso(safeStart, template.durationDays)

  const milestones: Milestone[] = template.milestones.map((m, idx) => ({
    id: generateEntityId('ms'),
    title: m.title.trim(),
    description: m.description?.trim() || null,
    targetDate: addDaysIso(safeStart, m.relativeDayOffset),
    completed: false,
    orderIndex: idx,
    createdAt: now,
  }))

  const project: Project = {
    id: generateEntityId('proj'),
    name: (options.name?.trim() || template.name).trim(),
    description: template.description.trim() || null,
    swatch: template.swatch,
    startDate: safeStart,
    targetDate: computedTarget,
    status: 'active',
    goalId: options.goalId ?? null,
    milestones,
    createdAt: now,
    updatedAt: now,
  }

  const tasks = template.tasks.map((t) => ({
    title: t.title.trim(),
    description: t.description?.trim() || null,
    priority: t.priority,
    date: addDaysIso(safeStart, t.relativeDayOffset),
  }))

  return { project, tasks }
}

// ─────────────────────────────────────────────────────────────────────────────
// M153 — Factual Home & Insights Helpers
// ─────────────────────────────────────────────────────────────────────────────

export interface UpcomingMilestoneItem {
  projectId: string
  projectName: string
  milestone: Milestone
}

export function getUpcomingMilestones(
  state: ProjectsGoalsState,
  todayStr: string,
  withinDays = 14
): UpcomingMilestoneItem[] {
  const horizon = addDaysIso(todayStr, withinDays)
  const items: UpcomingMilestoneItem[] = []
  for (const project of state.projects) {
    if (project.status === 'archived') continue
    for (const ms of project.milestones) {
      if (ms.completed || !ms.targetDate) continue
      if (ms.targetDate <= horizon) {
        items.push({ projectId: project.id, projectName: project.name, milestone: ms })
      }
    }
  }
  return items.sort((a, b) => (a.milestone.targetDate ?? '').localeCompare(b.milestone.targetDate ?? ''))
}

export function getProjectsApproachingTarget(
  state: ProjectsGoalsState,
  todayStr: string,
  withinDays = 14
): Project[] {
  const horizon = addDaysIso(todayStr, withinDays)
  return state.projects
    .filter((p) => p.status === 'active' && p.targetDate && p.targetDate <= horizon)
    .sort((a, b) => (a.targetDate ?? '').localeCompare(b.targetDate ?? ''))
}

function createsDependencyCycle(
  depsMap: Record<string, string[]>,
  taskId: string,
  prerequisiteTaskId: string
): boolean {
  const visited = new Set<string>()
  const stack = [prerequisiteTaskId]
  while (stack.length > 0) {
    const current = stack.pop()!
    if (current === taskId) return true
    if (visited.has(current)) continue
    visited.add(current)
    for (const nextDep of depsMap[current] ?? []) {
      stack.push(nextDep)
    }
  }
  return false
}

export function addTaskDependency(
  state: ProjectsGoalsState,
  taskId: string,
  prerequisiteTaskId: string
): { ok: true; state: ProjectsGoalsState } | { ok: false; reason: string } {
  const cleanTask = taskId.trim()
  const cleanPrereq = prerequisiteTaskId.trim()
  if (!cleanTask || !cleanPrereq) {
    return { ok: false, reason: 'Both task and prerequisite must be specified.' }
  }
  if (cleanTask === cleanPrereq) {
    return { ok: false, reason: 'A task cannot depend on itself.' }
  }
  const currentMap = state.taskDependencies ?? {}
  const existing = currentMap[cleanTask] ?? []
  if (existing.includes(cleanPrereq)) {
    return { ok: true, state }
  }
  if (createsDependencyCycle(currentMap, cleanTask, cleanPrereq)) {
    return { ok: false, reason: 'Circular dependency detected: this would create a dependency cycle.' }
  }
  return {
    ok: true,
    state: {
      ...state,
      taskDependencies: {
        ...currentMap,
        [cleanTask]: [...existing, cleanPrereq],
      },
    },
  }
}

export function removeTaskDependency(
  state: ProjectsGoalsState,
  taskId: string,
  prerequisiteTaskId: string
): ProjectsGoalsState {
  const currentMap = state.taskDependencies ?? {}
  const existing = currentMap[taskId]
  if (!existing) return state
  const filtered = existing.filter((id) => id !== prerequisiteTaskId)
  const nextMap = { ...currentMap }
  if (filtered.length === 0) {
    delete nextMap[taskId]
  } else {
    nextMap[taskId] = filtered
  }
  return {
    ...state,
    taskDependencies: Object.keys(nextMap).length > 0 ? nextMap : undefined,
  }
}

export interface TaskDependencyStatus {
  prerequisiteIds: string[]
  blockingIds: string[]
  isBlocked: boolean
}

export function getTaskDependencyStatus(
  state: ProjectsGoalsState,
  taskId: string,
  tasksById: Map<string, Task>
): TaskDependencyStatus {
  const rawPrereqs = state.taskDependencies?.[taskId] ?? []
  const prerequisiteIds: string[] = []
  const blockingIds: string[] = []

  for (const prereqId of rawPrereqs) {
    const prereq = tasksById.get(prereqId)
    if (!prereq) continue // Deleted or missing prerequisite no longer blocks
    prerequisiteIds.push(prereqId)
    if (!prereq.completed) {
      blockingIds.push(prereqId)
    }
  }

  return {
    prerequisiteIds,
    blockingIds,
    isBlocked: blockingIds.length > 0,
  }
}

export function getBlockedTaskIds(
  state: ProjectsGoalsState,
  tasks: Task[]
): Set<string> {
  const tasksById = new Map<string, Task>()
  for (const t of tasks) tasksById.set(t.id, t)
  const blocked = new Set<string>()
  const deps = state.taskDependencies ?? {}
  for (const taskId of Object.keys(deps)) {
    const task = tasksById.get(taskId)
    if (!task || task.completed) continue
    if (getTaskDependencyStatus(state, taskId, tasksById).isBlocked) {
      blocked.add(taskId)
    }
  }
  return blocked
}

export type ProjectHealthStatus = 'on_track' | 'at_risk' | 'blocked' | 'idle' | 'completed'

export interface ProjectHealthReport {
  status: ProjectHealthStatus
  label: string
  reasons: string[]
  overdueMilestones: number
  overdueTasks: number
  blockedTasks: number
}

export function computeProjectHealth(
  project: Project,
  tasks: Task[],
  state: ProjectsGoalsState,
  todayStr: string
): ProjectHealthReport {
  if (project.status === 'completed' || project.status === 'archived') {
    return {
      status: 'completed',
      label: project.status === 'archived' ? 'Archived' : 'Completed',
      reasons: [],
      overdueMilestones: 0,
      overdueTasks: 0,
      blockedTasks: 0,
    }
  }

  const projectTasks = getTasksForProject(project.id, tasks, state.taskProjectMap)
  const openTasks = projectTasks.filter((t) => !t.completed)
  const overdueTasks = openTasks.filter((t) => Boolean(t.date) && t.date < todayStr).length
  const overdueMilestones = project.milestones.filter(
    (m) => !m.completed && Boolean(m.targetDate) && (m.targetDate as string) < todayStr
  ).length
  const pendingMilestones = project.milestones.filter((m) => !m.completed).length

  const tasksById = new Map<string, Task>()
  for (const t of tasks) tasksById.set(t.id, t)
  const blockedTasks = openTasks.filter((t) => getTaskDependencyStatus(state, t.id, tasksById).isBlocked).length

  const reasons: string[] = []
  if (blockedTasks > 0) reasons.push(`${blockedTasks} blocked ${blockedTasks === 1 ? 'task' : 'tasks'}`)
  if (overdueMilestones > 0) reasons.push(`${overdueMilestones} overdue ${overdueMilestones === 1 ? 'milestone' : 'milestones'}`)
  if (overdueTasks > 0) reasons.push(`${overdueTasks} overdue ${overdueTasks === 1 ? 'task' : 'tasks'}`)

  if (openTasks.length === 0 && pendingMilestones === 0) {
    return {
      status: 'idle',
      label: 'Idle',
      reasons: ['No active tasks or pending milestones'],
      overdueMilestones,
      overdueTasks,
      blockedTasks,
    }
  }

  if (blockedTasks > 0) {
    return { status: 'blocked', label: 'Blocked', reasons, overdueMilestones, overdueTasks, blockedTasks }
  }
  if (overdueMilestones > 0 || overdueTasks > 0) {
    return { status: 'at_risk', label: 'At Risk', reasons, overdueMilestones, overdueTasks, blockedTasks }
  }
  return { status: 'on_track', label: 'On Track', reasons: [], overdueMilestones, overdueTasks, blockedTasks }
}

/**
 * Remaps temporary offline task IDs to server-assigned task IDs across
 * `taskProjectMap` and `taskDependencies` while preserving invariants.
 */
export function remapProjectsGoalsTaskIds(
  state: ProjectsGoalsState,
  remap: Record<string, string>
): ProjectsGoalsState {
  const entries = Object.entries(remap).filter(
    ([oldId, newId]) =>
      Boolean(oldId) &&
      Boolean(newId) &&
      oldId !== newId &&
      !UNSAFE_MAP_KEYS.has(oldId) &&
      !UNSAFE_MAP_KEYS.has(newId)
  )
  if (entries.length === 0) return state

  const remapMap = new Map(entries)
  let changed = false

  const nextTaskProjectMap: Record<string, string> = {}
  for (const [taskId, projectId] of Object.entries(state.taskProjectMap)) {
    const mappedId = remapMap.get(taskId)
    if (mappedId) {
      changed = true
      if (!nextTaskProjectMap[mappedId]) {
        nextTaskProjectMap[mappedId] = projectId
      }
    } else if (!nextTaskProjectMap[taskId]) {
      nextTaskProjectMap[taskId] = projectId
    }
  }

  let nextTaskDependencies: Record<string, string[]> | undefined
  if (state.taskDependencies) {
    const rebuilt: Record<string, string[]> = {}
    for (const [taskId, prereqIds] of Object.entries(state.taskDependencies)) {
      const mappedTaskId = remapMap.get(taskId) ?? taskId
      if (mappedTaskId !== taskId) changed = true
      const existing = rebuilt[mappedTaskId] ?? []
      const seen = new Set(existing)
      for (const depId of prereqIds) {
        const mappedDepId = remapMap.get(depId) ?? depId
        if (mappedDepId !== depId) changed = true
        if (!mappedDepId || mappedDepId === mappedTaskId || UNSAFE_MAP_KEYS.has(mappedDepId)) continue
        if (!seen.has(mappedDepId)) {
          seen.add(mappedDepId)
          existing.push(mappedDepId)
        }
      }
      if (existing.length > 0) {
        rebuilt[mappedTaskId] = existing
      }
    }
    nextTaskDependencies = Object.keys(rebuilt).length > 0 ? rebuilt : undefined
  }

  if (!changed) return state
  return {
    ...state,
    taskProjectMap: nextTaskProjectMap,
    taskDependencies: nextTaskDependencies,
  }
}
